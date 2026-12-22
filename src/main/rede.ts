import { isIP } from 'node:net';
import type { Ataque, MedidaRede, Ping, ProgramaNaRede, SituacaoRede } from '../compartilhado/tipos.ts';

export interface ConexaoBruta {
	local: string;
	porta: number;
	remoto: string;
	portaRemota: number;
	/** Nome em inglês em qualquer idioma do Windows: Listen, Established, SynReceived... */
	estado: string;
	programa: string;
	caminho: string;
}

/** Lê a saída do ping em qualquer idioma: só as respostas trazem "TTL=". */
export function lerPing(saida: string, enviados: number): Ping {
	const tempos = saida
		.split(/\r?\n/)
		.filter((l) => /TTL=/i.test(l))
		.map((l) => /[=<]\s*(\d+)\s*ms/i.exec(l)?.[1])
		.filter((t) => t !== undefined)
		.map(Number);
	if (!tempos.length) return { ms: null, perda: 100, oscilacao: 0 };
	const saltos = tempos.slice(1).map((t, i) => Math.abs(t - tempos[i]!));
	return {
		ms: Math.round(tempos.reduce((s, t) => s + t, 0) / tempos.length),
		perda: Math.round((1 - Math.min(tempos.length, enviados) / enviados) * 100),
		oscilacao: saltos.length ? Math.round(saltos.reduce((s, t) => s + t, 0) / saltos.length) : 0,
	};
}

/** Diz de quem é o problema: do PC até o roteador, do provedor ou do DNS. */
export function diagnosticar(roteador: Ping | null, internet: Ping, dnsMs: number | null): Pick<MedidaRede, 'situacao' | 'texto'> {
	const r = (situacao: SituacaoRede, texto: string) => ({ situacao, texto });
	// Alguns roteadores não respondem ping: se a internet responde, ele está funcionando.
	const roteadorRuim = roteador !== null && (roteador.ms === null ? internet.ms === null : roteador.perda >= 20 || roteador.ms > 50);
	if (roteadorRuim) return r('roteador', 'O problema está entre o PC e o roteador: Wi-Fi fraco, cabo ou o próprio roteador.');
	if (internet.ms === null) return r('provedor', 'O roteador responde, mas a internet não. O problema é do provedor.');
	if (dnsMs === null) return r('dns', 'A internet responde, mas o DNS não. Sites não abrem pelo nome.');
	if (internet.perda >= 20) return r('provedor', `Está perdendo ${internet.perda}% dos pacotes depois do roteador.`);
	if (internet.perda > 0 || internet.oscilacao > 40 || internet.ms > 150)
		return r('instavel', 'Funciona, mas oscila. Jogos e chamadas podem travar.');
	return r('boa', 'Conexão estável.');
}

export interface Contadores {
	quando: number;
	recebidos: number;
	enviados: number;
	pacotes: number;
}

/** Lê "netstat -e": a ordem das linhas é fixa, só os nomes mudam com o idioma. */
export function lerContadores(saida: string, quando = Date.now()): Contadores | null {
	const linhas = [...saida.matchAll(/^\D*?\s(\d+)\s+(\d+)\s*$/gm)].map((m) => [Number(m[1]), Number(m[2])] as const);
	const [bytes, unicos, outros] = linhas;
	if (!bytes || !unicos || !outros) return null;
	return { quando, recebidos: bytes[0], enviados: bytes[1], pacotes: unicos[0] + outros[0] };
}

export interface Trafego {
	recebido: number;
	enviado: number;
	pacotes: number;
}

/** Média por segundo entre duas leituras. */
export function trafegoEntre(a: Contadores, b: Contadores): Trafego | null {
	const s = (b.quando - a.quando) / 1000;
	// Os contadores voltam a zero quando a placa reinicia.
	if (s <= 0 || b.recebidos < a.recebidos || b.enviados < a.enviados || b.pacotes < a.pacotes) return null;
	return { recebido: (b.recebidos - a.recebidos) / s, enviado: (b.enviados - a.enviados) / s, pacotes: (b.pacotes - a.pacotes) / s };
}

/** Endereço da internet, e não do próprio PC nem da rede de casa. */
export function ipPublico(ip: string): boolean {
	const limpo = ip.replace(/^::ffff:/i, '').replace(/%.*$/, '');
	if (isIP(limpo) === 4) {
		const [a, b] = limpo.split('.').map(Number) as [number, number];
		return !(
			a === 0 ||
			a === 10 ||
			a === 127 ||
			a >= 224 ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b < 32) ||
			(a === 192 && b === 168) ||
			(a === 100 && b >= 64 && b < 128)
		);
	}
	return isIP(limpo) === 6 && !/^(::1?$|f[cd]|fe[89ab]|ff)/i.test(limpo);
}

const PACOTES_DEMAIS = 20_000;
const PACOTE_PEQUENO = 250;

/**
 * Procura sinais de ataque de negação de serviço. Um download rápido também traz muitos pacotes,
 * mas grandes; uma enxurrada costuma vir em pacotes pequenos ou em conexões que nunca se completam.
 */
export function detectarAtaque(conexoes: ConexaoBruta[], trafego: Trafego | null): Ataque | null {
	const contar = (lista: ConexaoBruta[]) => {
		const n = new Map<string, number>();
		for (const c of lista) if (ipPublico(c.remoto)) n.set(c.remoto, (n.get(c.remoto) ?? 0) + 1);
		return [...n].map(([ip, total]) => ({ ip, conexoes: total })).sort((a, b) => b.conexoes - a.conexoes);
	};
	const abertas = new Set(conexoes.filter((c) => c.estado === 'Listen').map((c) => c.porta));
	const recebidas = conexoes.filter((c) => c.estado !== 'Listen' && abertas.has(c.porta));
	const pelaMetade = conexoes.filter((c) => c.estado === 'SynReceived');
	if (pelaMetade.length >= 50)
		return { motivo: `${pelaMetade.length} conexões abertas pela metade (SYN flood)`, origens: contar(pelaMetade).slice(0, 20) };
	const origens = contar(recebidas);
	if (origens[0] && origens[0].conexoes >= 100)
		return { motivo: 'Um mesmo endereço abriu conexões demais', origens: origens.filter((o) => o.conexoes >= 100) };
	if (trafego && trafego.pacotes >= PACOTES_DEMAIS && trafego.recebido / trafego.pacotes < PACOTE_PEQUENO)
		return {
			motivo: `Enxurrada de pacotes pequenos: ${Math.round(trafego.pacotes).toLocaleString('pt-BR')} por segundo`,
			origens: origens.slice(0, 20),
		};
	return null;
}

export function agruparPorPrograma(conexoes: ConexaoBruta[]): Omit<ProgramaNaRede, 'id' | 'doWindows'>[] {
	const grupos = new Map<string, Omit<ProgramaNaRede, 'id' | 'doWindows'>>();
	for (const c of conexoes) {
		const chave = c.caminho || c.programa || 'Sistema';
		const g = grupos.get(chave) ?? { programa: c.programa || 'Sistema', caminho: c.caminho, conexoes: 0, remotos: [], escutando: [] };
		if (c.estado === 'Listen') {
			if (!/^(127\.|::1$)/.test(c.local) && !g.escutando.includes(c.porta)) g.escutando.push(c.porta);
		} else if (ipPublico(c.remoto)) {
			g.conexoes++;
			if (!g.remotos.includes(c.remoto)) g.remotos.push(c.remoto);
		}
		grupos.set(chave, g);
	}
	return [...grupos.values()]
		.filter((g) => g.conexoes || g.escutando.length)
		.sort((a, b) => b.conexoes - a.conexoes || a.programa.localeCompare(b.programa));
}
