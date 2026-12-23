import type { Extensao } from '../compartilhado/tipos.ts';
import { objeto, textos } from './guardar.ts';
import { lerJsonDe } from './resposta.ts';

// Compara as extensões instaladas com a loja oficial e com a lista de extensões maliciosas que o próprio VS Code usa.

const LOJA = 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery';
const BLOQUEIO = 'https://main.vscode-cdn.net/extensions/marketplace.json';
const DIA = 86_400_000;

export interface NaLoja {
	versao: string;
	mudadaEm: number | null;
	instalacoes: number;
	verificado: boolean;
}
export interface Consulta {
	loja: Map<string, NaLoja>;
	maliciosas: string[];
}
type Buscar = (url: string, o?: RequestInit) => Promise<Response>;

const lerItens = (v: unknown) => (Array.isArray(v) ? v.map(objeto) : []);

export function lerLoja(resposta: unknown): Map<string, NaLoja> {
	const saida = new Map<string, NaLoja>();
	for (const r of lerItens(objeto(resposta).results))
		for (const e of lerItens(r.extensions)) {
			const editor = objeto(e.publisher);
			const versoes = lerItens(e.versions);
			// Pré-lançamentos não contam como atualização.
			const v = versoes.find((x) => !lerItens(x.properties).some((p) => /PreRelease$/.test(String(p.key)) && p.value === 'true'));
			const n = lerItens(e.statistics).find((s) => s.statisticName === 'install')?.value;
			saida.set(`${String(editor.publisherName)}.${String(e.extensionName)}`.toLowerCase(), {
				versao: typeof v?.version === 'string' ? v.version : '',
				mudadaEm: Date.parse(String(e.lastUpdated)) || null,
				instalacoes: typeof n === 'number' ? n : 0,
				verificado: editor.isDomainVerified === true,
			});
		}
	return saida;
}

export async function consultarLoja(ids: string[], buscar: Buscar = fetch): Promise<Consulta> {
	const o = { signal: AbortSignal.timeout(20_000), redirect: 'error' as const };
	const [loja, bloqueio] = await Promise.all([
		buscar(LOJA, {
			...o,
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json;api-version=7.2-preview.1' },
			// 7: procurar pelo nome exato. Os sinais pedem a última versão, as propriedades dela e o número de instalações.
			body: JSON.stringify({ filters: [{ criteria: ids.map((value) => ({ filterType: 7, value })), pageSize: ids.length }], flags: 0x311 }),
		}),
		buscar(BLOQUEIO, o),
	]);
	if (!loja.ok) throw new Error(`A loja do VS Code respondeu ${loja.status}`);
	if (!bloqueio.ok) throw new Error(`A lista de extensões maliciosas respondeu ${bloqueio.status}`);
	return {
		loja: lerLoja(await lerJsonDe(loja, 32 * 1024 * 1024)),
		maliciosas: textos(objeto(await lerJsonDe(bloqueio, 32 * 1024 * 1024)).malicious).map((x) => x.toLowerCase()),
	};
}

/** Verdadeiro quando `nova` é maior. Compara número por número. */
export function maisNova(nova: string, atual: string): boolean {
	const n = (v: string) => v.split(/[.-]/).slice(0, 3).map(Number);
	const [a, b] = [n(nova), n(atual)];
	for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
	return false;
}

export interface Manifesto {
	executa: boolean;
	sempre: boolean;
	deFora: boolean;
}

/** Junta o que a extensão faz com o que a loja diz dela. */
export function avaliarExtensao(
	id: string,
	versao: string,
	m: Manifesto,
	c: Consulta | null,
	agora = Date.now(),
): Extensao['seguranca'] & { nova: string | null } {
	const motivos: string[] = [];
	const chave = id.toLowerCase();
	const editor = chave.split('.')[0]!;
	if (m.deFora) motivos.push('Foi instalada por um arquivo, e não pela loja');
	if (!c) return { nivel: motivos.length ? 'avaliar' : 'semdados', motivos, nova: null };
	if (c.maliciosas.some((x) => x === chave || x === editor))
		return { nivel: 'perigo', motivos: ['Está na lista de extensões maliciosas do VS Code. Remova agora'], nova: null };
	const l = c.loja.get(chave);
	if (!l)
		return {
			nivel: 'perigo',
			motivos: ['Não está mais na loja. Pode ter sido retirada por segurança ou pelo autor', ...motivos],
			nova: null,
		};
	if (m.executa && !l.verificado && l.instalacoes < 20_000)
		motivos.push(`Roda código, o autor não é verificado e só tem ${l.instalacoes.toLocaleString('pt-BR')} instalações`);
	if (m.executa && l.mudadaEm && agora - l.mudadaEm > 3 * 365 * DIA)
		motivos.push(`Roda código e o autor não mexe nela desde ${new Date(l.mudadaEm).getFullYear()}`);
	if (motivos.length && m.sempre) motivos.push('Abre junto com o VS Code, em qualquer projeto');
	return { nivel: motivos.length ? 'avaliar' : 'ok', motivos, nova: maisNova(l.versao, versao) ? l.versao : null };
}
