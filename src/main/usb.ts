import { createHash } from 'node:crypto';
import type { AnaliseUsb, AparelhoUsb, NovoEvento, TipoUsb } from '../compartilhado/tipos.ts';
import { semDisfarce } from '../compartilhado/formato.ts';
import { guardadoCifrado, objeto, textos } from './guardar.ts';
import { Esperado, registrarErro } from './log.ts';

// O que é ligado no USB. Um pendrive novo pode ficar travado até a pessoa permitir. Teclado e mouse só geram aviso: travar um
// deles poderia deixar a pessoa sem como clicar em permitir.

export interface ParteBruta {
	id: string;
	classe: string;
	nome: string;
	fabricante: string;
}
export interface UsbBruto {
	aparelhos: { container: string; partes: ParteBruta[] | ParteBruta }[];
	discos: { id: string; container: string; letras: string[] | string; bytes: number; sistema: boolean }[];
	/** Discos do USB que estão desligados no Windows. */
	desligados: string[];
}

interface Conhecido {
	id: string;
	apelido: string;
	nome: string;
	fabricante: string;
	tipo: TipoUsb;
	temSerie: boolean;
	situacao: AparelhoUsb['situacao'];
	primeira: number;
	ultima: number;
	motivos: string[];
}
interface Guardado {
	conhecidos: Conhecido[];
	/** Discos que o app travou, para nunca destravar o que outra pessoa ou programa desligou. */
	travados: { disco: string; id: string }[];
	comecou: boolean;
	historico: { quando: number; id: string; nome: string }[];
}

const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const texto = (v: unknown, n = 200) =>
	semDisfarce(typeof v === 'string' ? v : '')
		.trim()
		.slice(0, n);
const TIPOS: TipoUsb[] = ['armazenamento', 'teclado', 'mouse', 'celular', 'camera', 'audio', 'rede', 'outro'];

const guarda = guardadoCifrado(
	'usb.json',
	(b): Guardado => {
		const o = objeto(b);
		return {
			// Trocar o arquivo não faz o app começar de novo e aceitar tudo o que está ligado.
			comecou: o.comecou === true || o.recusado === true,
			conhecidos: (Array.isArray(o.conhecidos) ? o.conhecidos : []).flatMap((x) => {
				const c = objeto(x);
				if (typeof c.id !== 'string' || !/^[0-9a-f]{16}$/.test(c.id)) return [];
				return [
					{
						id: c.id,
						apelido: texto(c.apelido, 60),
						nome: texto(c.nome),
						fabricante: texto(c.fabricante),
						tipo: TIPOS.find((t) => t === c.tipo) ?? 'outro',
						temSerie: c.temSerie === true,
						situacao: c.situacao === 'confiavel' || c.situacao === 'recusado' ? c.situacao : 'novo',
						primeira: Number(c.primeira) || 0,
						ultima: Number(c.ultima) || 0,
						motivos: textos(c.motivos),
					},
				];
			}),
			travados: (Array.isArray(o.travados) ? o.travados : []).flatMap((x) => {
				const t = objeto(x);
				return typeof t.disco === 'string' && typeof t.id === 'string' ? [{ disco: t.disco, id: t.id }] : [];
			}),
			historico: (Array.isArray(o.historico) ? o.historico : []).flatMap((x) => {
				const h = objeto(x);
				return typeof h.quando === 'number' && typeof h.id === 'string' ? [{ quando: h.quando, id: h.id, nome: texto(h.nome) }] : [];
			}),
		};
	},
	true,
);

const USB = /^USB\\VID_([0-9A-F]{4})&PID_([0-9A-F]{4})\\([^\\]+)$/i;
/** Placas que se programa em casa, e que servem também para montar um teclado falso. */
const PROGRAMAVEIS: Record<string, string> = {
	'2341': 'Arduino',
	'2A03': 'Arduino',
	'1B4F': 'SparkFun',
	'239A': 'Adafruit',
	'2E8A': 'Raspberry Pi Pico',
	'16D0': 'Digispark ou parecida',
};

export interface Ligado {
	id: string;
	nome: string;
	fabricante: string;
	tipo: TipoUsb;
	temSerie: boolean;
	motivos: string[];
	discos: { id: string; letras: string[]; bytes: number; sistema: boolean }[];
}

/** Junta as partes de cada aparelho. Um teclado com luzes, por exemplo, aparece para o Windows como cinco. */
export function lerLigados(b: UsbBruto): Ligado[] {
	const saida: Ligado[] = [];
	for (const a of lista(b.aparelhos)) {
		const partes = lista(a.partes);
		const raiz = partes.map((p) => USB.exec(p.id)).find(Boolean);
		if (!raiz) continue;
		const classes = new Set(partes.map((p) => String(p.classe).toLowerCase()));
		const discos = lista(b.discos)
			.filter((d) => d.container === a.container)
			.map((d) => ({
				id: d.id,
				letras: lista(d.letras).filter((l) => /^[A-Z]:$/.test(l)),
				bytes: Number(d.bytes) || 0,
				sistema: d.sistema === true,
			}));
		const guardaArquivos = discos.length > 0 || classes.has('diskdrive') || classes.has('volume');
		// Um hub não faz nada sozinho.
		if (!guardaArquivos && [...classes].every((c) => c === 'usb')) continue;
		const teclado = classes.has('keyboard');
		const tipo: TipoUsb = guardaArquivos
			? 'armazenamento'
			: teclado
				? 'teclado'
				: classes.has('mouse')
					? 'mouse'
					: classes.has('wpd')
						? 'celular'
						: classes.has('camera') || classes.has('image')
							? 'camera'
							: classes.has('media') || classes.has('audioendpoint')
								? 'audio'
								: classes.has('net') || classes.has('bluetooth')
									? 'rede'
									: 'outro';
		const [, vid, pid, serie] = raiz as unknown as [string, string, string, string];
		// Com & no meio, foi o Windows que inventou, e muda conforme a porta.
		const temSerie = !serie.includes('&');
		const placa = PROGRAMAVEIS[vid.toUpperCase()];
		const motivos = [
			...(teclado && guardaArquivos ? ['Diz que é teclado e pendrive ao mesmo tempo, um truque usado para digitar comandos sozinho'] : []),
			...(teclado && classes.has('net') ? ['Diz que é teclado e placa de rede ao mesmo tempo, o que nenhum teclado comum faz'] : []),
			...(placa && teclado ? [`É uma placa programável (${placa}) se passando por teclado`] : []),
		];
		const generico = (n: string) =>
			/^(usb )?(composite device|input device|dispositivo|mass storage)/i.test(n) || /composto|entrada usb|armazenamento em massa/i.test(n);
		const nomes = partes.map((p) => texto(p.nome)).filter(Boolean);
		saida.push({
			id: createHash('sha256')
				.update(`${vid}:${pid}:${temSerie ? serie : ''}`.toUpperCase())
				.digest('hex')
				.slice(0, 16),
			nome: nomes.find((n) => !generico(n)) ?? nomes[0] ?? 'Aparelho USB',
			fabricante: partes.map((p) => texto(p.fabricante)).find((f) => f && !/^\(|microsoft|padr[aã]o|standard|generic/i.test(f)) ?? '',
			tipo,
			temSerie,
			motivos,
			discos,
		});
	}
	return [...new Map(saida.map((x) => [x.id, x])).values()];
}

const NOME_DO_TIPO: Record<TipoUsb, string> = {
	armazenamento: 'Pendrive ou disco',
	teclado: 'Teclado',
	mouse: 'Mouse',
	celular: 'Celular',
	camera: 'Câmera',
	audio: 'Som',
	rede: 'Rede ou Bluetooth',
	outro: 'Aparelho',
};

export interface FerramentasUsb {
	administrador: boolean;
	ler(): Promise<UsbBruto>;
	/** Desliga ou liga um disco do USB no Windows. */
	travar(disco: string, sim: boolean): Promise<{ ok: boolean; erro: string | null }>;
	/** A vigia está ligada e cuidando do USB. */
	vigiando(): boolean;
	querTravar(): boolean;
	anotar(e: NovoEvento): void;
	agora?: () => number;
}

export function criarUsb(f: FerramentasUsb) {
	const agora = f.agora ?? Date.now;
	let presentes = new Set<string>();
	let ligados: Ligado[] = [];
	let fila: Promise<unknown> = Promise.resolve();
	/** Um de cada vez: ligar um hub dispara vários avisos juntos. */
	const emFila = <T>(fazer: () => Promise<T>): Promise<T> => {
		const vez = fila.then(fazer, fazer);
		fila = vez.catch(() => {});
		return vez;
	};
	const mudar = (g: Guardado, id: string, m: Partial<Conhecido>): Guardado => ({
		...g,
		conhecidos: g.conhecidos.map((c) => (c.id === id ? { ...c, ...m } : c)),
	});

	async function travarDiscos(g: Guardado, l: Ligado): Promise<Guardado> {
		let novo = g;
		for (const d of l.discos) {
			if (d.sistema) continue;
			const r = await f.travar(d.id, true).catch((e: Error) => ({ ok: false, erro: e.message }));
			if (r.ok) novo = { ...novo, travados: [...novo.travados.filter((t) => t.disco !== d.id), { disco: d.id, id: l.id }] };
			else registrarErro('travar pendrive', new Error(r.erro ?? 'sem motivo'));
		}
		return novo;
	}

	/** Olha o que está ligado agora, avisa do que é novo e trava pendrive novo. */
	async function olhar(): Promise<void> {
		const bruto = await f.ler();
		ligados = lerLigados(bruto);
		let g = guarda.ler();
		const primeiraVez = !g.comecou;
		const antes = presentes;
		// Um disco travado some da lista de discos, mas o aparelho continua lá.
		presentes = new Set(ligados.map((l) => l.id));
		for (const l of ligados) {
			const chegou = !antes.has(l.id);
			let c = g.conhecidos.find((x) => x.id === l.id);
			if (!c) {
				c = {
					id: l.id,
					apelido: '',
					nome: l.nome,
					fabricante: l.fabricante,
					tipo: l.tipo,
					temSerie: l.temSerie,
					// O que já estava ligado quando a pessoa começou a usar é dela.
					situacao: primeiraVez && !l.motivos.length ? 'confiavel' : 'novo',
					primeira: agora(),
					ultima: agora(),
					motivos: l.motivos,
				};
				g = { ...g, conhecidos: [...g.conhecidos, c] };
			} else if (l.motivos.some((m) => !c!.motivos.includes(m))) {
				// Um aparelho que mudou de comportamento volta a ser novo.
				c = { ...c, situacao: 'novo', motivos: l.motivos };
				g = mudar(g, l.id, c);
			} else if (chegou) g = mudar(g, l.id, { ultima: agora() });
			if (!chegou) continue;
			g = { ...g, historico: [{ quando: agora(), id: l.id, nome: c.apelido || c.nome }, ...g.historico].slice(0, 200) };
			if (c.situacao === 'confiavel' || (primeiraVez && !l.motivos.length) || !f.vigiando()) continue;
			const deArquivos = l.tipo === 'armazenamento';
			const travavel = deArquivos && f.administrador && f.querTravar();
			if (travavel) g = await travarDiscos(g, l);
			const travou = g.travados.some((t) => t.id === l.id);
			const perigo = l.motivos.length > 0 || c.situacao === 'recusado';
			f.anotar({
				tipo: 'usb',
				gravidade: perigo ? 'perigo' : deArquivos || l.tipo === 'teclado' ? 'atencao' : 'info',
				titulo: `${c.situacao === 'recusado' ? 'Voltou um aparelho que você não reconhece' : `${NOME_DO_TIPO[l.tipo]} novo no USB`}: ${c.apelido || l.nome}`,
				detalhe: l.motivos.length
					? `${l.motivos.join('. ')}. Se não foi você que ligou, tire da entrada agora.`
					: travou
						? 'Está travado. Clique para permitir, se foi você que ligou.'
						: deArquivos
							? 'Se não foi você que ligou, tire da entrada. Não abra arquivos de um pendrive que você achou.'
							: 'Se foi você que ligou, clique para marcar como confiável.',
				alvo: c.apelido || l.nome,
			});
		}
		// O que o app travou e já saiu da entrada: a trava fica no Windows, então a anotação também fica.
		guarda.gravar({ ...g, comecou: true });
	}

	async function destravar(id?: string): Promise<string[]> {
		const avisos: string[] = [];
		for (const t of guarda.ler().travados.filter((x) => !id || x.id === id)) {
			const r = await f.travar(t.disco, false).catch((e: Error) => ({ ok: false, erro: e.message }));
			if (!r.ok) avisos.push(r.erro ?? 'O Windows não destravou');
			else {
				const g = guarda.ler();
				guarda.gravar({ ...g, travados: g.travados.filter((x) => x.disco !== t.disco) });
			}
		}
		return avisos;
	}

	const estado = (): AnaliseUsb => {
		const g = guarda.ler();
		const porId = new Map(ligados.map((l) => [l.id, l]));
		return {
			itens: g.conhecidos
				.map((c) => ({
					...c,
					ligado: porId.has(c.id),
					travado: g.travados.some((t) => t.id === c.id),
					letras: porId.get(c.id)?.discos.flatMap((d) => d.letras) ?? [],
					bytes: porId.get(c.id)?.discos.reduce((s, d) => s + d.bytes, 0) ?? 0,
				}))
				.sort((a, b) => Number(b.ligado) - Number(a.ligado) || b.ultima - a.ultima),
			historico: g.historico.slice(0, 50),
			podeTravar: f.administrador,
		};
	};
	const conhecido = (id: unknown) => {
		const c = guarda.ler().conhecidos.find((x) => x.id === String(id));
		if (!c) throw new Esperado('Esse aparelho não está mais na lista');
		return c;
	};

	const op = {
		analisarUsb: () =>
			emFila(async () => {
				await olhar();
				return estado();
			}),
		permitirUsb: (id: string) =>
			emFila(async () => {
				const c = conhecido(id);
				if (guarda.ler().travados.some((t) => t.id === c.id)) {
					if (!f.administrador) throw new Esperado('Para destravar, abra o PC Cleaner como administrador');
					const avisos = await destravar(c.id);
					if (avisos.length) throw new Error(avisos.join('. '));
				}
				guarda.gravar(mudar(guarda.ler(), c.id, { situacao: 'confiavel' }));
				await olhar();
				return estado();
			}),
		recusarUsb: (id: string) =>
			emFila(async () => {
				const c = conhecido(id);
				guarda.gravar(mudar(guarda.ler(), c.id, { situacao: 'recusado' }));
				const l = ligados.find((x) => x.id === c.id);
				if (l?.discos.length && f.administrador && f.querTravar()) guarda.gravar(await travarDiscos(guarda.ler(), l));
				return estado();
			}),
		apelidarUsb: (id: string, apelido: string) =>
			emFila(async () => {
				guarda.gravar(mudar(guarda.ler(), conhecido(id).id, { apelido: texto(apelido, 60) }));
				return estado();
			}),
		esquecerUsb: (id: string) =>
			emFila(async () => {
				const c = conhecido(id);
				if (guarda.ler().travados.some((t) => t.id === c.id)) throw new Esperado('Ele está travado. Permita antes de esquecer.');
				const g = guarda.ler();
				guarda.gravar({ ...g, conhecidos: g.conhecidos.filter((x) => x.id !== c.id), historico: g.historico.filter((h) => h.id !== c.id) });
				return estado();
			}),
	};
	return {
		op,
		/** Chamado quando o Windows avisa que algo mudou, e de tempos em tempos. */
		olhar: () => emFila(olhar),
		/** Ao sair do app, ninguém fica com um pendrive travado sem saber por quê. */
		soltarTudo: () => emFila(() => (f.administrador ? destravar() : Promise.resolve([]))),
	};
}
