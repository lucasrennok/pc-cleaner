import fs from 'node:fs';
import path from 'node:path';
import type { AnaliseDrivers, Componente, Driver, SiteOficial } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { versaoNvidia } from './ficha.ts';

export interface DriversBrutos {
	drivers: { nome: string; classe: string; fabricante: string; versao: string; data: string | null }[];
	problemas: { nome: string; codigo: number }[];
	novos: string[];
	reclamacoes: { texto: string; quando: number }[];
	falhas: string[];
}

/** Só páginas oficiais. A tela manda o nome, nunca o endereço. */
export const SITES: Record<SiteOficial, string> = {
	nvidia: 'https://www.nvidia.com/pt-br/drivers/',
	intel: 'https://www.intel.com.br/content/www/br/pt/support/detect.html',
	amd: 'https://www.amd.com/pt/support/download/drivers.html',
	realtek: 'https://www.realtek.com/Download/Index',
	directx: 'https://www.microsoft.com/pt-br/download/details.aspx?id=8109',
	visualc: 'https://learn.microsoft.com/pt-br/cpp/windows/latest-supported-vc-redist',
	afterburner: 'https://www.msi.com/Landing/afterburner/graphics-cards',
	gigabyte: 'https://www.gigabyte.com/Support',
};

const TIPOS: Record<string, string> = { DISPLAY: 'Placa de vídeo', NET: 'Rede', MEDIA: 'Som', BLUETOOTH: 'Bluetooth' };
const PROBLEMAS: Record<number, string> = {
	1: 'Não está configurada. Falta o driver.',
	10: 'Não conseguiu iniciar. Reinstale o driver.',
	12: 'Está brigando com outra peça por recursos.',
	14: 'Só volta a funcionar depois de reiniciar o PC.',
	18: 'O driver precisa ser reinstalado.',
	22: 'Foi desativada no Gerenciador de Dispositivos.',
	28: 'O driver não está instalado.',
	31: 'O Windows não conseguiu carregar o driver.',
	39: 'O arquivo do driver está com defeito ou sumiu.',
	43: 'A peça avisou que parou de funcionar.',
	52: 'O driver não tem assinatura válida.',
};
const DIA = 86_400_000;

const siteDe = (f: string): SiteOficial | null =>
	/nvidia/i.test(f)
		? 'nvidia'
		: /intel/i.test(f)
			? 'intel'
			: /advanced micro|\bamd\b|\bati\b/i.test(f)
				? 'amd'
				: /realtek/i.test(f)
					? 'realtek'
					: null;

export function avaliarDrivers(b: DriversBrutos, agora = Date.now()): Pick<AnaliseDrivers, 'drivers' | 'problemas' | 'reclamacoes'> {
	const vistos = new Set<string>();
	const drivers = b.drivers.flatMap((d): Driver[] => {
		const chave = `${d.nome}|${d.versao}`;
		if (vistos.has(chave)) return [];
		vistos.add(chave);
		const video = d.classe.toUpperCase() === 'DISPLAY';
		const dias = d.data ? Math.floor((agora - Date.parse(d.data)) / DIA) : 0;
		return [
			{
				nome: d.nome,
				tipo: TIPOS[d.classe.toUpperCase()] ?? d.classe,
				fabricante: d.fabricante,
				versao: video && /nvidia/i.test(d.fabricante) ? versaoNvidia(d.versao) : d.versao,
				data: d.data,
				site: siteDe(d.fabricante),
				// Só a placa de vídeo ganha com driver novo a cada poucos meses. Nos outros, antigo e funcionando é normal.
				nota: video && dias > 120 ? `Tem ${Math.round(dias / 30)} meses. Vale ver se há um novo.` : '',
			},
		];
	});
	const reclamacoes = new Map<string, AnaliseDrivers['reclamacoes'][number]>();
	for (const r of b.reclamacoes) {
		const dll = /([\w.+-]+\.dll)/i.exec(r.texto)?.[1];
		const programa = /([\w .+()-]+\.exe)/i.exec(r.texto)?.[1]?.trim();
		if (!dll) continue;
		const chave = `${programa}|${dll}`.toLowerCase();
		if ((reclamacoes.get(chave)?.quando ?? 0) < r.quando)
			reclamacoes.set(chave, { programa: programa ?? 'Programa não identificado', dll, quando: r.quando });
	}
	return {
		drivers: drivers.sort((x, y) =>
			x.tipo === y.tipo
				? x.nome.localeCompare(y.nome)
				: x.tipo === 'Placa de vídeo'
					? -1
					: y.tipo === 'Placa de vídeo'
						? 1
						: x.tipo.localeCompare(y.tipo),
		),
		problemas: b.problemas.map((p) => ({ ...p, texto: PROBLEMAS[p.codigo] ?? `Código ${p.codigo} no Gerenciador de Dispositivos.` })),
		reclamacoes: [...reclamacoes.values()].sort((x, y) => y.quando - x.quando),
	};
}

interface Pacote extends Omit<Componente, 'faltando'> {
	pacote: string;
	pasta: 'System32' | 'SysWOW64';
	dlls: string[];
}
const vc = (ano: string, pacote: string, dlls: string[]): Pacote[] =>
	(['x64', 'x86'] as const).map((a) => ({
		id: `vc${ano}-${a}`,
		nome: `Visual C++ ${ano} (${a === 'x64' ? '64 bits' : '32 bits'})`,
		explicacao: ano === '2015 a 2022' ? 'Quase todo jogo atual precisa dele.' : 'Usado por jogos dessa época. Instale se algum pedir.',
		pacote: `${pacote}.${a}`,
		pasta: a === 'x64' ? 'System32' : 'SysWOW64',
		dlls,
	}));

export const PACOTES: Pacote[] = [
	...vc('2015 a 2022', 'Microsoft.VCRedist.2015+', ['vcruntime140.dll', 'msvcp140.dll']),
	...vc('2013', 'Microsoft.VCRedist.2013', ['msvcr120.dll', 'msvcp120.dll']),
	...vc('2012', 'Microsoft.VCRedist.2012', ['msvcr110.dll', 'msvcp110.dll']),
	...vc('2010', 'Microsoft.VCRedist.2010', ['msvcr100.dll', 'msvcp100.dll']),
	{
		id: 'directx',
		nome: 'DirectX antigo (2010)',
		explicacao: 'Jogos de 2005 a 2012 pedem essas peças. Não troca o DirectX 12 do Windows.',
		pacote: 'Microsoft.DirectX',
		pasta: 'SysWOW64',
		dlls: ['d3dx9_43.dll', 'd3dcompiler_43.dll', 'xinput1_3.dll', 'xaudio2_7.dll'],
	},
];

export function componentesFaltando(existe: (c: string) => boolean = fs.existsSync): Componente[] {
	return PACOTES.flatMap(({ id, nome, explicacao, pasta, dlls }) => {
		const faltando = dlls.filter((d) => !existe(path.join(pastas.windows, pasta, d)));
		return faltando.length ? [{ id, nome, explicacao, faltando }] : [];
	});
}
