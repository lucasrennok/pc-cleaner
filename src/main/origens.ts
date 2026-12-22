import { isIP } from 'node:net';
import type { IdentidadeOrigem, OrigemBloqueada } from '../compartilhado/tipos.ts';
import { ipPublico } from './rede.ts';

// Quem bateu no firewall. Primeiro o que o registro do Windows conta, depois o que dá para descobrir do endereço.

/** O que cada porta costuma ser. As sensíveis são as que um invasor procura. */
const SERVICOS: Record<number, [nome: string, sensivel?: true]> = {
	21: ['FTP', true],
	22: ['SSH', true],
	23: ['Telnet', true],
	135: ['Serviços do Windows (RPC)', true],
	139: ['Arquivos compartilhados', true],
	445: ['Arquivos compartilhados', true],
	1433: ['Banco SQL Server', true],
	3306: ['Banco MySQL', true],
	3389: ['Área de trabalho remota', true],
	5432: ['Banco PostgreSQL', true],
	5555: ['Depuração do Android', true],
	5900: ['Controle remoto VNC', true],
	5985: ['Controle remoto do Windows', true],
	6379: ['Banco Redis', true],
	80: ['Site'],
	443: ['Site seguro'],
	8080: ['Site'],
};
/** Conversa normal entre aparelhos da mesma rede. */
const ANUNCIOS: Record<number, string> = {
	67: 'Distribuição de endereços (DHCP)',
	68: 'Distribuição de endereços (DHCP)',
	137: 'Nome de PC na rede (NetBIOS)',
	138: 'Nome de PC na rede (NetBIOS)',
	1900: 'Procura por aparelhos (SSDP)',
	3702: 'Procura por impressoras e aparelhos (WSD)',
	5353: 'Procura por aparelhos (mDNS)',
	5355: 'Procura por nomes na rede (LLMNR)',
	17500: 'Dropbox procurando outros PCs',
	27036: 'Steam procurando outros PCs',
	57621: 'Spotify procurando aparelhos',
};
const PROTOCOLOS: Record<string, string> = { '1': 'ICMP', '2': 'IGMP', '6': 'TCP', '17': 'UDP', '58': 'ICMPv6' };
const PARA_TODOS = /^(22[4-9]|23\d)\.|\.255$|^ff/i;
export const VARREDURA = 15;

type Tipo = { texto: string; tentativa: boolean; sensivel: boolean };

function classificar(protocolo: string, destino: string, portaOrigem: number, porta: number, sinais: string): Tipo {
	const normal = (texto: string): Tipo => ({ texto, tentativa: false, sensivel: false });
	if (protocolo === 'IGMP') return normal('Controle de grupos da rede (IGMP)');
	if (protocolo.startsWith('ICMP')) return normal('Teste ou aviso de rede, como o ping');
	if (protocolo === 'UDP') {
		if (portaOrigem === 53) return normal('Resposta de DNS que chegou atrasada');
		const anuncio = ANUNCIOS[porta] ?? ANUNCIOS[portaOrigem];
		if (anuncio) return normal(anuncio);
		if (portaOrigem === 443) return normal('Resto de uma conexão com um site');
	}
	if (PARA_TODOS.test(destino)) return normal('Aviso mandado para todos na rede');
	// Só o pacote com S e sem A começa uma conexão. Os outros são de uma conversa que o PC já tinha fechado.
	if (protocolo === 'TCP' && /^[A-Z]+$/.test(sinais) && (!sinais.includes('S') || sinais.includes('A')))
		return normal('Resto de uma conexão já fechada');
	const [nome, sensivel = false] = SERVICOS[porta] ?? [];
	return { texto: nome ? `Tentou entrar: ${nome}` : 'Tentou conectar', tentativa: true, sensivel };
}

const aoContrario = (ip: string) => ip.split('.').reverse().join('.');
const local = (ip: string) => !ipPublico(ip);

/** Lê o log do firewall do Windows e soma as tentativas barradas por origem. O limite vale para cada grupo. */
export function lerBloqueios(log: string, limite = 30): OrigemBloqueada[] {
	interface Soma {
		tentativas: number;
		primeira: number;
		ultima: number;
		portas: Set<number>;
		tipos: Map<string, Tipo & { vezes: number }>;
		alvos: Map<string, { protocolo: string; porta: number | null; vezes: number }>;
	}
	const origens = new Map<string, Soma>();
	for (const linha of log.split(/\r?\n/)) {
		// data hora ação protocolo origem destino porta-origem porta-destino tamanho sinais ... sentido
		const [data, hora, acao, proto = '', ip = '', destino = '', po, pd, , sinais = ''] = linha.split(' ');
		if (acao !== 'DROP' || !isIP(ip) || !/\bRECEIVE\b/.test(linha)) continue;
		const quando = new Date(`${data}T${hora}`).getTime() || 0;
		const protocolo = PROTOCOLOS[proto] ?? proto;
		const porta = Number(pd) || 0;
		const o: Soma = origens.get(ip) ?? {
			tentativas: 0,
			primeira: quando,
			ultima: quando,
			portas: new Set(),
			tipos: new Map(),
			alvos: new Map(),
		};
		const t = classificar(protocolo, destino, Number(po) || 0, porta, sinais);
		o.tentativas++;
		o.primeira = Math.min(o.primeira, quando);
		o.ultima = Math.max(o.ultima, quando);
		if (t.tentativa && porta) o.portas.add(porta);
		const tipo = o.tipos.get(t.texto) ?? { ...t, vezes: 0 };
		tipo.vezes++;
		o.tipos.set(t.texto, tipo);
		const alvo = o.alvos.get(`${protocolo}/${porta}`) ?? { protocolo, porta: porta || null, vezes: 0 };
		alvo.vezes++;
		o.alvos.set(`${protocolo}/${porta}`, alvo);
		origens.set(ip, o);
	}
	const muitos = <T extends { vezes: number }>(m: Map<string, T>, n: number) =>
		[...m.values()].sort((a, b) => b.vezes - a.vezes).slice(0, n);
	const todas = [...origens]
		.map(([ip, o]): OrigemBloqueada => {
			// Alguns pacotes chegam com o endereço ao contrário. 1.0.168.192 parece da internet, mas é 192.168.0.1.
			const certo = isIP(ip) === 4 && !local(ip) ? aoContrario(ip) : '';
			const invertido = certo && local(certo) && origens.has(certo) ? certo : null;
			const varredura = o.portas.size >= VARREDURA;
			const tipos = muitos(o.tipos, 3);
			return {
				ip,
				tentativas: o.tentativas,
				portas: o.portas.size,
				primeira: o.primeira || null,
				ultima: o.ultima || null,
				local: invertido !== null || local(ip),
				invertido,
				parece: varredura ? `Varredura de ${o.portas.size} portas` : (tipos.find((t) => t.sensivel) ?? tipos[0]!).texto,
				nivel: varredura ? 'perigo' : [...o.tipos.values()].some((t) => t.sensivel) ? 'atencao' : 'normal',
				tipos: tipos.map(({ texto, vezes }) => ({ texto, vezes })),
				alvos: muitos(o.alvos, 5),
			};
		})
		.sort((a, b) => b.tentativas - a.tentativas);
	return [...todas.filter((o) => o.local).slice(0, limite), ...todas.filter((o) => !o.local).slice(0, limite)];
}

// ---------- Quem é ----------

export interface AparelhosBrutos {
	roteador: string;
	vizinhos: { ip: string; mac: string }[];
	nomes: { ip: string; nome: string }[];
	respondem: string[];
	/** O que os aparelhos contam de si mesmos, pelo UPnP. */
	upnp: { ip: string; nome: string; fabricante: string; modelo: string }[];
}

const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);

/** Celulares e o Windows podem usar um MAC inventado em cada Wi-Fi. Nele, a segunda letra é 2, 6, A ou E. */
export const macInventado = (mac: string) => /^.[26ae]/i.test(mac);

/** A tabela tem uma linha por fabricante de placa de rede: seis letras do MAC e o nome. */
export function fabricanteDoMac(mac: string, tabela: string): string {
	const prefixo = mac
		.replace(/[^0-9a-f]/gi, '')
		.slice(0, 6)
		.toUpperCase();
	if (prefixo.length !== 6 || macInventado(mac)) return '';
	const i = `\n${tabela}`.indexOf(`\n${prefixo}`);
	return i < 0
		? ''
		: tabela
				.slice(i + 6, i + 200)
				.split('\n', 1)[0]!
				.trim();
}

/** Junta o que se sabe de cada endereço da rede de casa. */
export function identificarLocal(
	o: Pick<OrigemBloqueada, 'ip' | 'invertido'>,
	b: AparelhosBrutos,
	meus: string[],
	tabela: string,
): IdentidadeOrigem {
	const ip = o.invertido ?? o.ip;
	const mac =
		lista(b.vizinhos)
			.find((v) => v.ip === ip)
			?.mac.replaceAll('-', ':')
			.toUpperCase() ?? '';
	const u = lista(b.upnp).find((x) => x.ip === ip);
	const nomes = [
		u?.nome,
		...lista(b.nomes)
			.filter((n) => n.ip === ip)
			.map((n) => n.nome),
	].filter((n): n is string => !!n && n !== ip);
	const papel = meus.includes(ip) ? 'este' : ip === b.roteador ? 'roteador' : 'aparelho';
	return {
		ip: o.ip,
		papel,
		nomes: [...new Set(nomes)],
		mac,
		macInventado: mac !== '' && macInventado(mac),
		fabricante: u?.fabricante || fabricanteDoMac(mac, tabela),
		modelo: u?.modelo ?? '',
		responde: papel === 'este' || lista(b.respondem).includes(ip) || mac !== '',
		dono: '',
		pais: '',
	};
}

interface Rdap {
	name?: unknown;
	country?: unknown;
	entities?: { roles?: unknown; vcardArray?: unknown }[];
}
/** Lê a ficha pública do endereço, que diz qual empresa é dona dele. */
export function lerDono(bruto: unknown): { dono: string; pais: string } {
	const r = (typeof bruto === 'object' && bruto !== null ? bruto : {}) as Rdap;
	const texto = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');
	const entidades = Array.isArray(r.entities) ? r.entities : [];
	const nomeDe = (e: (typeof entidades)[number] | undefined) => {
		const campos = Array.isArray(e?.vcardArray) && Array.isArray(e.vcardArray[1]) ? (e.vcardArray[1] as unknown[]) : [];
		const fn = campos.find((c): c is unknown[] => Array.isArray(c) && c[0] === 'fn');
		return texto(fn?.[3]);
	};
	const registrante = entidades.find((e) => Array.isArray(e?.roles) && e.roles.includes('registrant'));
	const pais = texto(r.country).toUpperCase();
	return { dono: nomeDe(registrante) || texto(r.name), pais: /^[A-Z]{2}$/.test(pais) ? pais : '' };
}
