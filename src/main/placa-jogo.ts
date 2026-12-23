import path from 'node:path';
import type { Api, EscolhaDePlaca, Jogo } from '../compartilhado/tipos.ts';
import { guardado, objeto } from './guardar.ts';
import { nomeDoJogo } from './jogos.ts';
import { Esperado } from './log.ts';

// Em notebook com duas placas de vídeo, o Windows escolhe qual cada programa usa, e às vezes escolhe a econômica. A escolha
// da pessoa fica no mesmo lugar da tela de Elementos gráficos do Windows, então aparece e pode ser mudada por lá também.

const EXE = /^[a-z]:\\[^"<>|*?]+\.exe$/i;
const FORTE = 'GpuPreference=2;';
/** Troca só a escolha da placa e deixa o resto, como o HDR automático. */
export const comPlacaForte = (valor: string | null) => `${(valor ?? '').replace(/GpuPreference=\d;?/gi, '')}${FORTE}`;
export const usaForte = (valor: string | null) => /GpuPreference=2/i.test(valor ?? '');

/** Uma integrada e uma dedicada. Com uma só, não há o que escolher. */
export function duasPlacas(nomes: string[]): { forte: string; fraca: string } | null {
	const dedicada = /nvidia|geforce|quadro|\brtx\b|\bgtx\b|radeon (rx|pro)|\barc\b.*\d{3}/i;
	const integrada = /intel.*(graphics|iris|uhd|hd)|radeon(\(tm\))? (graphics|vega)|amd radeon\(tm\) graphics/i;
	const forte = nomes.find((n) => dedicada.test(n));
	const fraca = nomes.find((n) => n !== forte && integrada.test(n));
	return forte && fraca ? { forte, fraca } : null;
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
/** Como estava antes de o app mudar. Null quer dizer que não havia escolha nenhuma. */
const originais = guardado('placa-jogos.json', (b): Record<string, string | null> =>
	Object.fromEntries(
		Object.entries(objeto(b)).flatMap(([c, v]) =>
			EXE.test(c) && (v === null || (typeof v === 'string' && v.length < 300)) ? [[c, v]] : [],
		),
	),
);
const vistos = guardado('jogos-vistos.json', (b): Jogo[] =>
	(Array.isArray(b) ? b : []).flatMap((x) => {
		const o = objeto(x);
		return EXE.test(texto(o.caminho)) ? [{ caminho: texto(o.caminho), nome: texto(o.nome).slice(0, 200) }] : [];
	}),
);
const mesmo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export interface FerramentasPlaca {
	ler(): Promise<{ placas: string[]; escolhas: { caminho: string; valor: string }[] }>;
	gravar(caminho: string, valor: string | null): Promise<void>;
	marcados(): Jogo[];
	/** Pôr em todo jogo novo, sem perguntar. */
	sempre(): boolean;
	escolherJogo(): Promise<string | null>;
	existe(caminho: string): boolean;
}

export function criarPlacaJogo(f: FerramentasPlaca) {
	async function analisar(): Promise<EscolhaDePlaca> {
		const { placas, escolhas } = await f.ler();
		const duas = duasPlacas(placas);
		if (!duas) return { duas: null, jogos: [] };
		const jogos = new Map<string, Jogo>();
		const meus = originais.ler();
		for (const j of [
			...vistos.ler(),
			...f.marcados(),
			// O que a pessoa já escolheu na tela do Windows também aparece.
			...escolhas.filter((e) => EXE.test(e.caminho) && usaForte(e.valor)).map((e) => ({ caminho: e.caminho, nome: nomeDoJogo(e.caminho) })),
		])
			if (f.existe(j.caminho) && !jogos.has(j.caminho.toLowerCase())) jogos.set(j.caminho.toLowerCase(), j);
		return {
			duas,
			jogos: [...jogos.values()]
				.map((j) => ({
					...j,
					forte: usaForte(escolhas.find((e) => mesmo(e.caminho, j.caminho))?.valor ?? null),
					peloApp: Object.keys(meus).some((c) => mesmo(c, j.caminho)),
				}))
				.sort((a, b) => a.nome.localeCompare(b.nome)),
		};
	}

	async function mudar(caminho: string, forte: boolean) {
		const { escolhas } = await f.ler();
		const atual = escolhas.find((e) => mesmo(e.caminho, caminho));
		const meus = originais.ler();
		const chave = Object.keys(meus).find((c) => mesmo(c, caminho));
		if (forte) {
			if (usaForte(atual?.valor ?? null)) return;
			// Guarda antes de mudar. Se já havia um guardado, ele é o original de verdade.
			if (!chave) originais.gravar({ ...meus, [caminho]: atual?.valor ?? null });
			await f.gravar(atual?.caminho ?? caminho, comPlacaForte(atual?.valor ?? null));
			return;
		}
		const antes = chave === undefined ? null : meus[chave]!;
		await f.gravar(atual?.caminho ?? caminho, usaForte(antes) ? null : antes);
		if (chave !== undefined) {
			delete meus[chave];
			originais.gravar(meus);
		}
	}

	const op = {
		analisarPlacas: analisar,
		mudarPlaca: async (caminho: string, forte: boolean) => {
			// Só o que está na lista, que o próprio app montou.
			const j = (await analisar()).jogos.find((x) => x.caminho === caminho);
			if (!j) throw new Esperado('A lista mudou. Analise de novo antes de continuar.');
			await mudar(j.caminho, forte === true);
			return analisar();
		},
		adicionarJogo: async () => {
			const caminho = await f.escolherJogo();
			if (!caminho) return null;
			if (!EXE.test(caminho)) throw new Esperado('Escolha o arquivo .exe do jogo');
			lembrar({ caminho, nome: nomeDoJogo(caminho) });
			await mudar(caminho, true);
			return analisar();
		},
	} satisfies Partial<Api>;

	function lembrar(j: Jogo) {
		if (!EXE.test(j.caminho)) return;
		const antes = vistos.ler();
		if (antes[0] && mesmo(antes[0].caminho, j.caminho)) return;
		vistos.gravar([j, ...antes.filter((x) => !mesmo(x.caminho, j.caminho))].slice(0, 60));
	}
	return {
		op,
		/** Um jogo abriu. A escolha da placa só vale na próxima vez que ele abrir. */
		async abriu(j: Jogo): Promise<boolean> {
			lembrar(j);
			if (!f.sempre()) return false;
			const { duas, jogos } = await analisar();
			const este = jogos.find((x) => mesmo(x.caminho, j.caminho));
			// O Java do Minecraft é usado por outros programas também, mas a escolha é só pelo caminho dele.
			if (!duas || !este || este.forte || path.win32.basename(j.caminho).toLowerCase() === 'explorer.exe') return false;
			await mudar(j.caminho, true);
			return true;
		},
	};
}
