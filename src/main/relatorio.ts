import type {
	AnaliseAmeacas,
	AnaliseAtualizacoes,
	AnaliseDisco,
	AnaliseDrivers,
	Extensao,
	FichaHardware,
	Guia,
	ItemInicializacao,
	ItemLimpeza,
	ItemRegistro,
	ItemSeguranca,
	PontoTermico,
	Programa,
	ResultadoEstresse,
} from '../compartilhado/tipos.ts';
import { tamanho } from '../compartilhado/formato.ts';

export interface Analises {
	limpeza?: ItemLimpeza[];
	extensoes?: Extensao[];
	programas?: Programa[];
	inicializacao?: ItemInicializacao[];
	registro?: ItemRegistro[];
	seguranca?: ItemSeguranca[];
	ameacas?: AnaliseAmeacas;
	atualizacoes?: AnaliseAtualizacoes;
	discos?: AnaliseDisco[];
	guias?: Guia[];
	drivers?: AnaliseDrivers;
	hardware?: FichaHardware;
	/** Preenchido na hora de gerar o relatório. */
	temperaturas?: { pontos: PontoTermico[]; estresse: ResultadoEstresse | null };
}

const extremos = (nome: string, v: (number | null)[]) => {
	const n = v.filter((x): x is number => x !== null);
	return n.length
		? [
				[
					nome,
					`${Math.round(Math.min(...n))} °C`,
					`${Math.round(n.reduce((a, b) => a + b, 0) / n.length)} °C`,
					`${Math.round(Math.max(...n))} °C`,
				],
			]
		: [];
};
const faixa = (f: { inicio: number; maxima: number } | null, unidade = '°C') =>
	f ? `${Math.round(f.inicio)} para ${Math.round(f.maxima)} ${unidade}` : 'Não medido';

export const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const data = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');

function tabela(titulo: string, colunas: string[], linhas: string[][] | undefined): string {
	if (!linhas) return '';
	const corpo = linhas.length
		? `<table><thead><tr>${colunas.map((c) => `<th>${escapar(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${escapar(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
		: '<p>Nada encontrado.</p>';
	return `<h2>${escapar(titulo)}</h2>${corpo}`;
}

export function montarRelatorio(a: Analises, quando = new Date()): string {
	const partes = [
		tabela(
			'Limpeza',
			['Item', 'Tamanho', 'Pastas'],
			a.limpeza?.map((i) => [i.nome, tamanho(i.bytes), i.caminhos.join('\n')]),
		),
		tabela(
			'Só dá para limpar no próprio programa',
			['Item', 'Tamanho', 'Como'],
			a.guias?.map((g) => [g.nome, tamanho(g.bytes), [...g.passos, g.comando ?? ''].filter(Boolean).join('\n')]),
		),
		tabela(
			'Programas',
			['Programa', 'Versão', 'Tamanho', 'Último uso', 'Observação'],
			a.programas?.map((p) => [p.nome, p.versao, p.bytes ? tamanho(p.bytes) : '', data(p.ultimoUso), p.motivo]),
		),
		tabela(
			'Inicialização',
			['Nome', 'Caminho'],
			a.inicializacao?.map((i) => [i.nome, i.caminho]),
		),
		tabela(
			'Extensões do VS Code',
			['Extensão', 'Versão', 'Tamanho', 'Sugestão'],
			a.extensoes?.map((e) => [e.nome, e.versao, tamanho(e.bytes), [e.sugestao, e.motivo].filter(Boolean).join(': ')]),
		),
		tabela(
			'Registro',
			['Nome', 'Aponta para'],
			a.registro?.map((r) => [r.nome, r.alvo]),
		),
		tabela(
			'Segurança',
			['Verificação', 'Situação', 'Resultado'],
			a.seguranca?.map((s) => [s.nome, { ok: 'Certo', atencao: 'Atenção', info: 'Informação' }[s.situacao], s.valor]),
		),
		tabela(
			'Arquivos para conferir',
			['Arquivo', 'Motivos'],
			a.ameacas?.itens.map((i) => [i.caminho, i.motivos.join('\n')]),
		),
		tabela(
			'Atualizações',
			['Nome', 'Atual', 'Nova', 'Observação'],
			a.atualizacoes?.itens.map((i) => [i.nome, i.atual, i.nova, i.nota]),
		),
		tabela(
			'Drivers',
			['Nome', 'Tipo', 'Versão', 'Data', 'Observação'],
			a.drivers?.drivers.map((d) => [d.nome, d.tipo, d.versao, d.data ?? '', d.nota]),
		),
		tabela(
			'Peças com problema',
			['Nome', 'Problema'],
			a.drivers?.problemas.map((p) => [p.nome, p.texto]),
		),
		tabela(
			'Temperaturas dos últimos 7 dias',
			['Peça', 'Mais baixa', 'Média', 'Mais alta'],
			a.temperaturas && [
				...extremos(
					'Placa de vídeo',
					a.temperaturas.pontos.map((p) => p.placa),
				),
				...extremos(
					'Processador',
					a.temperaturas.pontos.map((p) => p.processador),
				),
			],
		),
		...(a.temperaturas?.estresse
			? [
					tabela(
						'Último teste de estresse',
						['Resultado', 'Placa de vídeo', 'Processador', 'Ventoinha', 'Observações'],
						[a.temperaturas.estresse].map((e) => [
							e.motivo,
							faixa(e.placa),
							faixa(e.processador),
							faixa(e.ventoinha, e.ventoinha?.unidade),
							e.notas.join('\n'),
						]),
					),
				]
			: []),
		...(a.hardware?.grupos ?? []).map((g) => tabela(g.nome, ['Item', 'Valor'], g.itens)),
		...(a.discos ?? []).flatMap((d) => [
			tabela(
				`Maiores pastas em ${d.disco}`,
				['Pasta', 'Tamanho'],
				d.pastas.slice(0, 50).map((p) => [p.caminho, tamanho(p.bytes)]),
			),
			tabela(
				`Arquivos grandes em ${d.disco}`,
				['Arquivo', 'Tamanho', 'Alterado em'],
				d.arquivos.map((f) => [f.caminho, tamanho(f.bytes), data(f.mudadoEm)]),
			),
		]),
	];
	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Relatório do PC Cleaner</title><style>
body{font:15px/1.5 'Segoe UI',system-ui,sans-serif;color:#17262f;max-width:1100px;margin:40px auto;padding:0 24px}
h1{font-size:28px;margin:0}h2{font-size:19px;margin:36px 0 8px}table{border-collapse:collapse;width:100%}
th,td{text-align:left;vertical-align:top;padding:6px 12px 6px 0;border-bottom:1px solid #d5dee2;white-space:pre-line;overflow-wrap:anywhere}
</style></head><body><h1>Relatório do PC Cleaner</h1><p>${escapar(quando.toLocaleString('pt-BR'))}. Contém nomes de programas e pastas do seu PC: cuidado ao compartilhar.</p>${partes.join('')}</body></html>`;
}
