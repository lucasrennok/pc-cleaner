import type { VersaoNova } from '../compartilhado/tipos.ts';
import { guardado, objeto } from './guardar.ts';
import { lerJsonDe } from './resposta.ts';

// Pergunta ao GitHub se saiu versão nova. O app só avisa e abre a página: nunca baixa nem instala sozinho,
// para uma conta invadida no GitHub não virar um programa rodando no PC de todo mundo.

const REPOSITORIO = 'lucasrennok/pc-cleaner';
const LISTA = `https://api.github.com/repos/${REPOSITORIO}/releases?per_page=10`;
const HORA = 3_600_000;

type Numeros = [number, number, number];
export function lerNumeros(texto: string): Numeros | null {
	const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(texto);
	return m && [Number(m[1]), Number(m[2]), Number(m[3])];
}
export const compararVersoes = (a: Numeros, b: Numeros) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** A maior versão publicada acima da atual. O que veio da internet é conferido campo por campo. */
export function escolherVersao(resposta: unknown, atual: string): VersaoNova | null {
	const base = lerNumeros(atual);
	if (!base || !Array.isArray(resposta)) return null;
	let melhor: { n: Numeros; v: VersaoNova } | null = null;
	for (const bruto of resposta) {
		const r = objeto(bruto);
		const n = typeof r.tag_name === 'string' ? lerNumeros(r.tag_name) : null;
		if (!n || r.draft === true || r.prerelease === true || compararVersoes(n, melhor?.n ?? base) <= 0) continue;
		melhor = {
			n,
			v: {
				versao: n.join('.'),
				quando: typeof r.published_at === 'string' ? r.published_at.slice(0, 10) : '',
				notas: typeof r.body === 'string' ? r.body.slice(0, 5000) : '',
				temInstalador: Array.isArray(r.assets) && r.assets.some((a) => /\.exe$/i.test(String(objeto(a).name))),
			},
		};
	}
	return melhor?.v ?? null;
}

/** O endereço é montado aqui, com a versão já conferida. Nunca vem da resposta. */
export const paginaDaVersao = (v: VersaoNova) => `https://github.com/${REPOSITORIO}/releases/tag/v${v.versao}`;

export function criarProcuraDeVersao(f: {
	atual: string;
	ligada(): boolean;
	buscar?: typeof fetch;
	aoAchar(v: VersaoNova): void;
	agora?: () => number;
}) {
	const agora = f.agora ?? Date.now;
	const buscar = f.buscar ?? fetch;
	const avisada = guardado('versao-avisada.json', (b) => (typeof b === 'string' ? b : ''));
	let nova: VersaoNova | null = null;
	let quando = 0;
	async function procurar(ja = false): Promise<VersaoNova | null> {
		if (!ja && (!f.ligada() || agora() - quando < 12 * HORA)) return nova;
		quando = agora();
		const r = await buscar(LISTA, {
			headers: { accept: 'application/vnd.github+json', 'user-agent': 'pc-cleaner' },
			signal: AbortSignal.timeout(15_000),
			redirect: 'error',
		}).catch((erro: unknown) => {
			// Ao ligar o PC, o Wi-Fi ainda pode não ter conectado. Tenta de novo na próxima volta, e não em 12 horas.
			quando = 0;
			throw erro;
		});
		// 404: o repositório ainda é privado ou não tem nenhuma versão publicada.
		if (r.status === 404) return (nova = null);
		if (!r.ok) throw new Error(`O GitHub respondeu ${r.status}`);
		nova = escolherVersao(await lerJsonDe(r), f.atual);
		if (nova && avisada.ler() !== nova.versao) {
			avisada.gravar(nova.versao);
			f.aoAchar(nova);
		}
		return nova;
	}
	return { procurar, atual: () => nova };
}
