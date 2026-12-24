import type { Atualizacao, OrigemAtualizacao } from '../compartilhado/tipos.ts';
import { Esperado } from './log.ts';

export interface PacoteWinget {
	nome: string;
	id: string;
	atual: string;
	nova: string;
}

/**
 * Lê a tabela do "winget upgrade". Os títulos mudam com o idioma, então a posição das colunas vem da
 * linha de títulos, logo acima dos traços.
 */
export function lerWinget(saida: string): PacoteWinget[] {
	const linhas = saida.split(/\r?\n/).map((l) => l.split('\r').at(-1)!);
	const pacotes: PacoteWinget[] = [];
	linhas.forEach((traco, i) => {
		if (!/^-{20,}\s*$/.test(traco)) return;
		const inicio = [...(linhas[i - 1] ?? '').matchAll(/\S+/g)].map((m) => m.index);
		if (inicio.length < 4) return;
		for (const l of linhas.slice(i + 1)) {
			const campo = (n: number) => l.slice(inicio[n], inicio[n + 1]).trim();
			const p = { nome: campo(0), id: campo(1), atual: campo(2), nova: campo(3) };
			// A tabela acaba na primeira linha que não tem as quatro colunas, como "12 atualizações disponíveis".
			if (!/^[\w.+-]+\.[\w.+-]+…?$/.test(p.id) || !/\d/.test(p.nova)) break;
			pacotes.push(p);
		}
	});
	return pacotes;
}

const CATALOGO = 'https://cdn.winget.microsoft.com/cache';

/** Endereço do catálogo, se não for o da Microsoft. Null quando está certo ou não deu para ler. */
export function fonteTrocada(saida: string): string | null {
	const endereco = /^winget\s+(\S+)/m.exec(saida)?.[1];
	return endereco && endereco.replace(/\/$/, '') !== CATALOGO ? endereco : null;
}

/** A versão de um pacote no "winget list", ou null se ele não está instalado. */
export function lerVersao(saida: string, pacote: string): string | null {
	const linha = saida.split(/[\r\n]+/).find((l) => l.toLowerCase().split(/\s+/).includes(pacote.toLowerCase()));
	if (!linha) return null;
	const partes = linha.split(/\s+/);
	return partes[partes.findIndex((p) => p.toLowerCase() === pacote.toLowerCase()) + 1] ?? null;
}

/** O código do winget para "nenhum programa instalado bate com isso". */
const NAO_INSTALADO = 0x8a150014;
/** Só diz que o programa sumiu quando o winget diz. Qualquer outra falha não pode virar uma instalação sem a pessoa pedir. */
export function versaoQueFicou(codigo: number, saida: string, pacote: string): string | null {
	const versao = lerVersao(saida, pacote);
	if (versao) return versao;
	if (codigo >>> 0 === NAO_INSTALADO) return null;
	throw new Esperado('Parado, mas não deu para conferir qual versão ficou. Analise de novo para ver.');
}

const dominio = (url: string) => {
	try {
		return new URL(url).hostname.split('.').slice(-2).join('.').toLowerCase();
	} catch {
		return '';
	}
};

/** Lê o "winget show", em português ou inglês. */
export function lerOrigem(saida: string): OrigemAtualizacao {
	const linhas = saida.split(/[\r\n]+/).map((l) => l.trim());
	const campo = (re: RegExp) => linhas.find((l) => re.test(l))?.replace(/^[^:]+:\s*/, '') ?? '';
	const site = campo(/^(homepage|p.gina inicial|url do editor|publisher url)\s*:/i);
	const arquivo =
		campo(/^(installer url|url do instalador)\s*:/i) ||
		(linhas.join('\n').match(/https?:\/\/\S+\.(exe|msi|msix\w*|zip|appx\w*)\b\S*/i)?.[0] ?? '');
	return {
		editor: campo(/^(publisher|editor|fornecedor)\s*:/i),
		site,
		arquivo,
		codigo: /\b[0-9a-f]{64}\b/i.exec(saida)?.[0] ?? '',
		mesmoSite: dominio(arquivo) !== '' && dominio(arquivo) === dominio(site),
	};
}

/** Programas que abrem coisas vindas de fora: uma falha neles é o caminho mais comum de um ataque. */
const EXPOSTOS =
	/chrome|edge|firefox|opera|brave|java|temurin|jdk|jre|python|node\.?js|\bgit\b|github|openssl|7-?zip|winrar|vlc|acrobat|reader|office|wps|anydesk|teamviewer|docker|visual studio code|zoom|discord|torrent|virtualbox|wireshark|npcap|postman|powershell/i;

export const ehExposto = (nome: string) => EXPOSTOS.test(nome);

// ---------- Fim do suporte ----------

export interface Versao {
	/** Nome do produto no endoflife.date */
	produto: string;
	ciclo: string;
	nome: string;
	versao: string;
}

const PRODUTOS: [RegExp, string, (nome: string, versao: string) => string | undefined][] = [
	[
		/^python \d(?!.*(launcher|documentation|test|standard|core|development|pip|utility|tcl|executables))/i,
		'python',
		(n) => /(\d+\.\d+)/.exec(n)?.[1],
	],
	[/^node\.?js/i, 'nodejs', (_n, v) => /^(\d+)/.exec(v)?.[1]],
	[/^java\b.*?(development kit|update|\b8\b)/i, 'oracle-jdk', (n) => /(?:kit|java)\D*?(\d+)/i.exec(n)?.[1]],
	[/eclipse temurin/i, 'eclipse-temurin', (_n, v) => /^(\d+)/.exec(v)?.[1]],
	[/^microsoft (\.net|windows desktop|asp\.net core).*?\d+\.\d+/i, 'dotnet', (n) => /(\d+)\.\d+\.\d+/.exec(n)?.[1]],
	[/virtualbox/i, 'virtualbox', (_n, v) => /^(\d+\.\d+)/.exec(v)?.[1]],
	[/^postgresql \d/i, 'postgresql', (n) => /(\d+)/.exec(n)?.[1]],
	[/^mysql server/i, 'mysql', (n) => /(\d+\.\d+)/.exec(n)?.[1]],
];

/** Descobre quais programas instalados têm data de fim de suporte conhecida. */
export function versoesConhecidas(programas: { nome: string; versao: string }[]): Versao[] {
	const saida: Versao[] = [];
	for (const p of programas) {
		for (const [re, produto, ciclo] of PRODUTOS) {
			const c = re.test(p.nome) ? ciclo(p.nome, p.versao) : undefined;
			if (!c) continue;
			if (!saida.some((v) => v.produto === produto && v.ciclo === c && v.nome === p.nome))
				saida.push({ produto, ciclo: c, nome: p.nome, versao: p.versao });
			break;
		}
	}
	return saida;
}

export interface Lancamento {
	name: string;
	isEol?: boolean;
	eolFrom?: string | null;
	isLts?: boolean;
	latest?: { name?: string } | null;
}

/** Avisa quando a versão instalada não recebe mais correções. */
export function semSuporte(v: Versao, lancamentos: Lancamento[]): Omit<Atualizacao, 'id'> | null {
	const l = lancamentos.find((x) => x.name === v.ciclo);
	if (!l?.isEol) return null;
	const bons = lancamentos.filter((x) => x.isEol === false);
	const sugerida = bons.find((x) => x.isLts) ?? bons[0];
	const desde = l.eolFrom ? ` desde ${l.eolFrom.split('-').reverse().join('/')}` : '';
	return {
		origem: 'suporte',
		nome: v.nome,
		atual: v.versao,
		nova: sugerida ? `versão ${sugerida.name}` : '',
		importante: true,
		nota: `Não recebe mais correções de segurança${desde}. Antes de trocar, veja se algum programa depende dela.`,
		automatica: false,
		fonte: 'Datas do endoflife.date',
	};
}
