import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { connect, isIPv4 } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { semDisfarce } from '../compartilhado/formato.ts';
import type { Aparelho, AnaliseAparelhos, Api, NovoEvento } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { guardadoCifrado, objeto } from './guardar.ts';
import { Esperado, registrarErro } from './log.ts';
import { fabricanteDoMac, macInventado, type AparelhosBrutos } from './origens.ts';
import { ipPublico } from './rede.ts';

// Quem está na rede de casa. O app pergunta a cada endereço se há alguém, junta o que cada aparelho conta e lembra dos
// que já viu. Aqui não há como tirar ninguém da rede: quem manda nela é o roteador.

const DIA = 86_400_000;
const LEMBRAR = 60 * DIA;
const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);

/** As portas que mais dizem o que um aparelho é, ou que mais preocupam abertas. */
export const PORTAS: Record<number, string> = {
	21: 'Arquivos (FTP)',
	22: 'Acesso remoto (SSH)',
	23: 'Acesso remoto sem proteção (Telnet)',
	53: 'DNS',
	80: 'Página',
	135: 'Serviços do Windows',
	139: 'Arquivos do Windows',
	443: 'Página segura',
	445: 'Arquivos do Windows',
	515: 'Impressora',
	554: 'Vídeo de câmera (RTSP)',
	631: 'Impressora',
	1883: 'Casa inteligente (MQTT)',
	3306: 'Banco MySQL',
	3389: 'Área de trabalho remota',
	5000: 'Página ou AirPlay',
	5432: 'Banco PostgreSQL',
	5555: 'Depuração do Android',
	5900: 'Controle remoto (VNC)',
	7000: 'AirPlay',
	8008: 'Chromecast',
	8009: 'Chromecast',
	8080: 'Página',
	8443: 'Página segura',
	9100: 'Impressora',
	32400: 'Plex',
	62078: 'iPhone ou iPad',
};

type Interfaces = ReturnType<typeof os.networkInterfaces>;
const numero = (ip: string) => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
const paraIp = (n: number) => [24, 16, 8, 0].map((d) => Math.floor(n / 2 ** d) % 256).join('.');

/** A placa de rede que fala com o roteador. As de máquinas virtuais e VPN ficam de fora. */
export function minhaPlaca(interfaces: Interfaces, roteador: string) {
	if (!isIPv4(roteador)) return null;
	for (const i of Object.values(interfaces).flatMap((x) => x ?? [])) {
		if (i.family !== 'IPv4' || i.internal || !i.cidr) continue;
		const bits = Number(i.cidr.split('/')[1]);
		const tamanho = 2 ** (32 - bits);
		if (Math.floor(numero(i.address) / tamanho) === Math.floor(numero(roteador) / tamanho)) return { ip: i.address, mac: i.mac, bits };
	}
	return null;
}

/** Todos os endereços possíveis da rede. Em redes enormes, só o pedaço de 254 onde o PC está. */
export function enderecosDaRede(ip: string, bits: number): string[] {
	if (ipPublico(ip) || bits > 30) return [];
	const tamanho = 2 ** (32 - Math.max(24, bits));
	const inicio = Math.floor(numero(ip) / tamanho) * tamanho;
	return Array.from({ length: tamanho - 2 }, (_v, i) => paraIp(inicio + i + 1));
}

/** Palpite pelo nome, pelo fabricante e pelas portas. Pode errar. */
export function tipoProvavel(a: Pick<Aparelho, 'papel' | 'nome' | 'modelo' | 'fabricante' | 'macInventado' | 'portas'>): string {
	if (a.papel === 'roteador') return 'Roteador';
	if (a.papel === 'este') return 'Computador';
	const t = `${a.nome} ${a.modelo} ${a.fabricante}`.toLowerCase();
	const tem = (p: number) => a.portas?.some((x) => x.porta === p) ?? false;
	const pistas: [RegExp, string][] = [
		[
			/iphone|ipad|android|galaxy|redmi|poco|moto ?g|pixel|xiaomi comm|oneplus|oppo|vivo mobile|motorola mobility|realme/,
			'Celular ou tablet',
		],
		[/playstation|sony interactive|xbox|nintendo/, 'Videogame'],
		[/chromecast|roku|fire ?tv|apple ?tv|smart ?tv|\btv\b|bravia|webos|tizen|\btcl\b|hisense|vizio|google home|nest/, 'TV ou caixa de som'],
		[/echo|alexa|amazon tech|sonos|soundbar|homepod/, 'Assistente ou caixa de som'],
		[/print|epson|canon|brother|lexmark|laserjet|deskjet|officejet/, 'Impressora'],
		[/camera|\bcam\b|hikvision|dahua|intelbras|ezviz|\bimou\b|wyze|reolink/, 'Câmera'],
		[/tuya|espressif|sonoff|itead|shelly|smart ?life|philips lighting|yeelight|broadlink|smartthings|positivo casa/, 'Casa inteligente'],
		[/raspberry|synology|qnap|\bnas\b|plex/, 'Servidor pequeno'],
		[
			/tp-?link|d-?link|mikrotik|ubiquiti|unifi|huawei device.*router|repeater|extender|mesh|deco|\barris\b|sagemcom|zte/,
			'Roteador ou repetidor',
		],
		[
			/desktop-|laptop|notebook|-pc\b|macbook|imac|intel corp|dell|lenovo|asus|acer|micro-star|gigabyte|giga-byte|clevo|liteon|azurewave|hewlett|hp inc/,
			'Computador',
		],
		[/samsung|apple/, 'Celular, tablet ou TV'],
	];
	if (tem(9100) || tem(515) || tem(631)) return 'Impressora';
	if (tem(554)) return 'Câmera';
	if (tem(8009)) return 'TV ou caixa de som';
	if (tem(62078)) return 'Celular ou tablet';
	const achado = pistas.find(([re]) => re.test(t))?.[1];
	if (achado) return achado;
	if (tem(3389) || tem(445)) return 'Computador';
	return a.macInventado ? 'Celular ou tablet' : '';
}

interface Lembrado {
	mac: string;
	ip: string;
	nome: string;
	apelido: string;
	situacao: Aparelho['situacao'];
	primeira: number;
	ultima: number;
}
/** Cada rede tem a sua lista, para o Wi-Fi da faculdade não se misturar com o de casa. */
type Memoria = Record<string, { criada: number; aparelhos: Record<string, Lembrado> }>;
const texto = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const data = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const guarda = guardadoCifrado('aparelhos.json', (b): Memoria =>
	Object.fromEntries(
		Object.entries(objeto(b)).map(([rede, x]) => [
			rede,
			{
				criada: data(objeto(x).criada),
				aparelhos: Object.fromEntries(
					Object.entries(objeto(objeto(x).aparelhos)).map(([k, y]) => {
						const o = objeto(y);
						const s = o.situacao;
						return [
							k,
							{
								mac: texto(o.mac),
								ip: texto(o.ip),
								nome: texto(o.nome),
								apelido: texto(o.apelido, 60),
								situacao: s === 'conhecido' || s === 'desconhecido' ? s : 'novo',
								primeira: data(o.primeira),
								ultima: data(o.ultima),
							},
						];
					}),
				),
			},
		]),
	),
);

export interface FerramentasAparelhos {
	roteador(): Promise<string>;
	procurar(entrada: { locais: string[]; varrer: boolean; nomes: string[] }): Promise<AparelhosBrutos>;
	abrirSite(url: string): Promise<void>;
	anotar(e: NovoEvento): void;
	avisar(texto: string): void;
	interfaces?: () => Interfaces;
	/** Diz se a porta respondeu. */
	bater?: (ip: string, porta: number) => Promise<boolean>;
	agora?: () => number;
}

const baterDeVerdade = (ip: string, porta: number) =>
	new Promise<boolean>((ok) => {
		const s = connect({ host: ip, port: porta });
		const fim = (sim: boolean) => {
			s.destroy();
			ok(sim);
		};
		s.setTimeout(700, () => fim(false));
		s.on('connect', () => fim(true));
		s.on('error', () => fim(false));
	});

const lerTabela = () => {
	try {
		return fs.readFileSync(path.join(path.dirname(pastas.trabalhador), 'fabricantes.txt'), 'utf8');
	} catch (erro) {
		registrarErro('ler fabricantes', erro);
		return '';
	}
};

const arrumarMac = (mac: string) => mac.replaceAll('-', ':').toUpperCase();

export function criarAparelhos(f: FerramentasAparelhos) {
	const agora = f.agora ?? Date.now;
	const bater = f.bater ?? baterDeVerdade;
	const idDe = (chave: string) => createHash('sha1').update(`aparelho\0${chave}`).digest('hex').slice(0, 16);
	let olhando: { parar: boolean } | null = null;
	let atual: { rede: string; roteador: string; itens: Map<string, { chave: string; a: Aparelho }> } | null = null;

	async function procurar(): Promise<Aparelho[]> {
		const roteador = await f.roteador();
		const placa = minhaPlaca((f.interfaces ?? os.networkInterfaces)(), roteador);
		if (!placa) throw new Esperado('Não achei a rede deste PC. Confira se o Wi-Fi ou o cabo está ligado.');
		const locais = enderecosDaRede(placa.ip, placa.bits);
		if (!locais.length) throw new Esperado('Esta rede não é uma rede de casa, então o app não procura aparelhos nela.');
		f.avisar(`Perguntando a ${locais.length} endereços quem está aí`);
		const b = await f.procurar({ locais, varrer: true, nomes: [] });
		const daqui = new Set(locais);
		const macs = new Map(lista(b.vizinhos).map((v) => [v.ip, arrumarMac(v.mac)]));
		macs.set(placa.ip, placa.mac.toUpperCase());
		const presentes = [...new Set([placa.ip, ...macs.keys(), ...lista(b.respondem)])].filter((ip) => daqui.has(ip));

		const memoria = guarda.ler();
		const rede = macs.get(roteador) ?? roteador;
		const primeiraVez = !memoria[rede];
		const m = (memoria[rede] ??= { criada: agora(), aparelhos: {} });
		const tabela = lerTabela();
		const portasDe = new Map([...(atual?.rede === rede ? atual.itens.values() : [])].map((x) => [x.chave, x.a]));
		const itens = new Map<string, { chave: string; a: Aparelho }>();
		const novos: Aparelho[] = [];
		const por = (chave: string, l: Lembrado, resto: Partial<Aparelho>) => {
			const a: Aparelho = {
				id: idDe(chave),
				ip: l.ip,
				mac: l.mac,
				macInventado: l.mac !== '' && macInventado(l.mac),
				fabricante: fabricanteDoMac(l.mac, tabela),
				nome: l.nome,
				modelo: '',
				papel: 'aparelho',
				apelido: l.apelido,
				tipo: '',
				situacao: l.situacao,
				agora: false,
				primeira: l.primeira,
				ultima: l.ultima,
				portas: portasDe.get(chave)?.portas ?? null,
				portasCompletas: portasDe.get(chave)?.portasCompletas ?? false,
				...resto,
			};
			a.tipo = tipoProvavel(a);
			itens.set(a.id, { chave, a });
			return a;
		};
		for (const ip of presentes) {
			const mac = macs.get(ip) ?? '';
			const chave = mac || ip;
			const papel = ip === placa.ip ? 'este' : ip === roteador ? 'roteador' : 'aparelho';
			const u = lista(b.upnp).find((x) => x.ip === ip);
			const nome = (papel === 'este' ? os.hostname() : u?.nome || lista(b.nomes).find((n) => n.ip === ip && n.nome !== ip)?.nome) ?? '';
			const antes = m.aparelhos[chave];
			const l: Lembrado = {
				mac,
				ip,
				nome: semDisfarce(texto(nome)) || antes?.nome || '',
				apelido: antes?.apelido ?? '',
				// O roteador, este PC e quem já estava na primeira vez não são novidade.
				situacao: antes?.situacao ?? (papel !== 'aparelho' ? 'conhecido' : 'novo'),
				primeira: antes?.primeira ?? agora(),
				ultima: agora(),
			};
			m.aparelhos[chave] = l;
			const a = por(chave, l, {
				papel,
				agora: true,
				modelo: semDisfarce(texto(u?.modelo)),
				...(u?.fabricante ? { fabricante: semDisfarce(texto(u.fabricante)) } : {}),
			});
			if (!antes && !primeiraVez && papel === 'aparelho') novos.push(a);
		}
		for (const [chave, l] of Object.entries(m.aparelhos)) {
			if (itens.has(idDe(chave))) continue;
			// Quem tem apelido ou marca da pessoa fica para sempre.
			if (l.situacao === 'novo' && !l.apelido && agora() - l.ultima > LEMBRAR) delete m.aparelhos[chave];
			else por(chave, l, {});
		}
		guarda.gravar(memoria);
		atual = { rede, roteador, itens };
		return novos;
	}

	const resposta = (): AnaliseAparelhos => {
		const peso = { este: 0, roteador: 1, aparelho: 2 };
		return {
			roteador: atual!.roteador,
			itens: [...atual!.itens.values()]
				.map((x) => x.a)
				.sort(
					(x, y) =>
						Number(y.situacao === 'desconhecido') - Number(x.situacao === 'desconhecido') ||
						Number(y.agora) - Number(x.agora) ||
						peso[x.papel] - peso[y.papel] ||
						numero(x.ip) - numero(y.ip),
				),
		};
	};
	function pegar(id: string) {
		const x = atual?.itens.get(id);
		if (!x) throw new Esperado('A lista mudou. Procure os aparelhos de novo.');
		return { ...x, rede: atual!.rede };
	}
	function lembrar(id: string, mudar: Partial<Pick<Lembrado, 'apelido' | 'situacao'>>) {
		const { chave, a, rede } = pegar(id);
		const memoria = guarda.ler();
		const l = memoria[rede]?.aparelhos[chave];
		if (!l) throw new Esperado('A lista mudou. Procure os aparelhos de novo.');
		Object.assign(l, mudar);
		Object.assign(a, mudar);
		guarda.gravar(memoria);
		return resposta();
	}

	const op = {
		analisarAparelhos: async (): Promise<AnaliseAparelhos> => {
			await procurar();
			return resposta();
		},
		apelidarAparelho: async (id: string, apelido: string) =>
			lembrar(String(id), {
				apelido: String(apelido ?? '')
					.trim()
					.slice(0, 60),
			}),
		marcarAparelho: async (id: string, situacao: 'conhecido' | 'desconhecido') => {
			if (situacao !== 'conhecido' && situacao !== 'desconhecido') throw new Error('Marca desconhecida');
			if (pegar(String(id)).a.papel !== 'aparelho') throw new Esperado('Este é o seu próprio aparelho');
			return lembrar(String(id), { situacao });
		},
		esquecerAparelho: async (id: string) => {
			const { chave, a, rede } = pegar(String(id));
			if (a.agora) throw new Esperado('Ele está na rede agora. Só dá para esquecer quem já saiu.');
			const memoria = guarda.ler();
			delete memoria[rede]?.aparelhos[chave];
			guarda.gravar(memoria);
			atual!.itens.delete(a.id);
			return resposta();
		},
		/** Só olha quando a pessoa pede, e só aparelhos que o app achou nesta rede. A completa tenta todas as portas TCP. */
		verPortas: async (id: string, completa: boolean): Promise<AnaliseAparelhos> => {
			const { a: achado } = pegar(String(id));
			if (!achado.agora || ipPublico(achado.ip)) throw new Esperado('Ele não está na rede agora');
			if (olhando) throw new Esperado('Já há uma verificação de portas em andamento');
			const minha = (olhando = { parar: false });
			try {
				const todas = completa === true;
				const portas = todas ? Array.from({ length: 65_535 }, (_v, i) => i + 1) : Object.keys(PORTAS).map(Number);
				const abertas: number[] = [];
				let proxima = 0;
				let dito = -1;
				const trabalhar = async () => {
					while (proxima < portas.length && !minha.parar) {
						const porta = portas[proxima++]!;
						if (await bater(achado.ip, porta)) abertas.push(porta);
						const parte = Math.floor((proxima / portas.length) * 100);
						if (todas && parte !== dito) {
							dito = parte;
							f.avisar(`${parte}% das portas de ${achado.ip}`);
						}
					}
				};
				// Muitas ao mesmo tempo podem travar um roteador simples, então há um teto.
				await Promise.all(Array.from({ length: todas ? 256 : 9 }, trabalhar));
				// Parada no meio, a lista estaria incompleta. Fica a que já havia.
				if (minha.parar) return resposta();
				// A Vigia pode ter refeito a lista enquanto isso, e a resposta sai da lista nova.
				const a = atual?.itens.get(String(id))?.a ?? achado;
				a.portas = abertas.sort((x, y) => x - y).map((porta) => ({ porta, nome: PORTAS[porta] ?? '' }));
				a.portasCompletas = todas;
				a.tipo = tipoProvavel(a);
				return resposta();
			} finally {
				olhando = null;
			}
		},
		pararPortas: async () => {
			if (olhando) olhando.parar = true;
		},
		abrirRoteador: async () => {
			const ip = atual?.roteador ?? '';
			if (!isIPv4(ip) || ipPublico(ip)) throw new Esperado('Procure os aparelhos primeiro');
			await f.abrirSite(`http://${ip}/`);
		},
	} satisfies Partial<Api>;

	return {
		op,
		/** Para a Vigia: avisa de quem nunca tinha aparecido nesta rede. */
		async vigiar() {
			// Só nas redes onde a pessoa já procurou. Sair perguntando no Wi-Fi da faculdade ou do trabalho pareceria um ataque.
			const conhecidas = guarda.ler();
			if (!Object.keys(conhecidas).length) return;
			const roteador = await f.roteador();
			if (!isIPv4(roteador)) return;
			const { vizinhos } = await f.procurar({ locais: [roteador], varrer: false, nomes: [] });
			const mac = lista(vizinhos).find((v) => v.ip === roteador)?.mac;
			if (!conhecidas[mac ? arrumarMac(mac) : roteador]) return;
			for (const a of await procurar())
				f.anotar({
					tipo: 'rede',
					gravidade: 'atencao',
					titulo: `Aparelho novo na rede: ${a.nome || a.fabricante || a.ip}`,
					detalhe: `${[a.ip, a.mac, a.tipo].filter(Boolean).join(', ')}. Se não reconhece, marque na aba Rede.`,
					alvo: a.ip,
				});
		},
	};
}
