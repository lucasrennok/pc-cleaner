import fs from 'node:fs';
import path from 'node:path';
import type { GrupoLimpeza, Risco } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { subpastas } from './disco.ts';

// O que a aba Limpeza procura. Cookies, senhas, histórico e favoritos dos navegadores nunca entram aqui.

export interface Regra {
	grupo: GrupoLimpeza;
	nome: string;
	explicacao: string;
	caminhos: string[];
	risco: Risco;
	recriavel: boolean;
	/** Limpa só o que é mais antigo que o prazo das configurações. */
	soAntigos?: boolean;
	/** Tira a pasta inteira, e não só o conteúdo. */
	pastaInteira?: boolean;
	/** Programas que precisam estar fechados. */
	processos?: string[];
	/** Nome do programa que precisa ser fechado, para o aviso. */
	programa?: string;
	precisaAdmin?: boolean;
}

const CACHES_CHROMIUM = ['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache'];

/** Pastas de cache de um navegador feito em Chromium, em todos os perfis. */
function cachesChromium(bases: string[]): string[] {
	return bases.flatMap((base) => {
		const perfis = subpastas(base).filter((p) => /^(Default|Profile \d+|Guest Profile)$/.test(path.basename(p)));
		return [base, ...perfis]
			.flatMap((p) => CACHES_CHROMIUM.map((c) => path.join(p, c)))
			.concat(path.join(base, 'ShaderCache'), path.join(base, 'GrShaderCache'));
	});
}

const EXPLICACAO_NAVEGADOR = 'Cópias de páginas e imagens. Senhas, favoritos, histórico e logins não são tocados.';

export function regras(): Regra[] {
	const { local: L, roaming: R, casa } = pastas;
	const chromium = (nome: string, exe: string, ...bases: string[]): Regra => ({
		grupo: 'navegadores',
		nome,
		explicacao: EXPLICACAO_NAVEGADOR,
		caminhos: cachesChromium(bases),
		risco: 'seguro',
		recriavel: true,
		processos: [exe],
		programa: nome,
	});
	const app = (nome: string, exe: string, base: string): Regra => ({
		grupo: 'aplicativos',
		nome: `Cache do ${nome}`,
		explicacao: 'O programa baixa de novo o que precisar.',
		caminhos: cachesChromium([base]),
		risco: 'seguro',
		recriavel: true,
		processos: [exe],
		programa: nome,
	});
	const cache = (grupo: GrupoLimpeza, nome: string, explicacao: string, ...caminhos: string[]): Regra => ({
		grupo,
		nome,
		explicacao,
		caminhos,
		risco: 'seguro',
		recriavel: true,
	});

	return [
		{
			grupo: 'sistema',
			nome: 'Seus arquivos temporários',
			explicacao: 'Restos de instalações e programas. Os recentes ficam.',
			caminhos: [path.join(L, 'Temp')],
			risco: 'seguro',
			recriavel: true,
			soAntigos: true,
		},
		{
			grupo: 'sistema',
			nome: 'Temporários do Windows',
			explicacao: 'O mesmo, na pasta do sistema. Os recentes ficam.',
			caminhos: [path.join(pastas.windows, 'Temp')],
			risco: 'seguro',
			recriavel: true,
			soAntigos: true,
			precisaAdmin: true,
		},
		cache('sistema', 'Relatórios de programas que travaram', 'Só servem para quem investiga o erro.', path.join(L, 'CrashDumps')),
		cache(
			'sistema',
			'Cache de shaders da placa de vídeo',
			'Os jogos recriam. A primeira abertura depois da limpeza fica mais lenta.',
			path.join(L, 'NVIDIA', 'DXCache'),
			path.join(L, 'NVIDIA', 'GLCache'),
			path.join(L, 'AMD', 'DxCache'),
			path.join(L, 'D3DSCache'),
		),

		chromium('Google Chrome', 'chrome.exe', path.join(L, 'Google', 'Chrome', 'User Data')),
		chromium('Microsoft Edge', 'msedge.exe', path.join(L, 'Microsoft', 'Edge', 'User Data')),
		chromium('Brave', 'brave.exe', path.join(L, 'BraveSoftware', 'Brave-Browser', 'User Data')),
		chromium('Opera GX', 'opera.exe', path.join(L, 'Opera Software', 'Opera GX Stable'), path.join(R, 'Opera Software', 'Opera GX Stable')),
		chromium('Opera', 'opera.exe', path.join(L, 'Opera Software', 'Opera Stable'), path.join(R, 'Opera Software', 'Opera Stable')),
		{
			grupo: 'navegadores',
			nome: 'Firefox',
			explicacao: EXPLICACAO_NAVEGADOR,
			risco: 'seguro',
			recriavel: true,
			processos: ['firefox.exe'],
			programa: 'Firefox',
			caminhos: subpastas(path.join(L, 'Mozilla', 'Firefox', 'Profiles')).map((p) => path.join(p, 'cache2')),
		},

		cache('programacao', 'Cache do npm', 'O npm baixa de novo quando você instalar pacotes.', path.join(L, 'npm-cache', '_cacache')),
		cache('programacao', 'Cache do Yarn', 'O Yarn baixa de novo quando você instalar pacotes.', path.join(L, 'Yarn', 'Cache')),
		cache('programacao', 'Cache do pip', 'O Python baixa de novo quando você instalar pacotes.', path.join(L, 'pip', 'cache')),
		cache('programacao', 'Cache do NuGet', 'O .NET baixa de novo quando precisar.', path.join(L, 'NuGet', 'v3-cache')),
		{
			...cache(
				'programacao',
				'Cache do VS Code',
				'Não mexe em extensões nem configurações.',
				...['Cache', 'CachedData', 'CachedExtensionVSIXs', 'Code Cache', 'GPUCache'].map((n) => path.join(R, 'Code', n)),
			),
			processos: ['code.exe'],
			programa: 'VS Code',
		},
		{
			...cache('programacao', 'Cache do Gradle', 'O próximo build do Android demora mais.', path.join(casa, '.gradle', 'caches')),
			processos: ['studio64.exe'],
			programa: 'Android Studio',
		},

		app('Discord', 'discord.exe', path.join(R, 'discord')),
		app('Discord PTB', 'discordptb.exe', path.join(R, 'discordptb')),
		{
			...cache(
				'aplicativos',
				'Cache de vídeos do Stremio',
				'Trechos do que você já assistiu.',
				path.join(R, 'stremio', 'stremio-server', 'stremio-cache'),
			),
			processos: ['stremio.exe', 'stremio-runtime.exe'],
			programa: 'Stremio',
		},
		// O WPS trocou esta pasta pela wps_intl e deixou para trás várias versões de cada componente.
		...(fs.existsSync(path.join(R, 'kingsoft', 'wps_intl', 'addons', 'pool'))
			? [
					{
						...cache(
							'aplicativos',
							'Componentes antigos do WPS Office',
							'Versões que sobraram de atualizações. Seus documentos não ficam aqui.',
							path.join(R, 'kingsoft', 'wps', 'addons', 'pool'),
						),
						processos: ['wps.exe', 'et.exe', 'wpp.exe', 'wpspdf.exe', 'wpscloudsvr.exe', 'wpscenter.exe'],
						programa: 'WPS Office (e o ícone dele ao lado do relógio)',
					},
				]
			: []),
		cache(
			'aplicativos',
			'Cache do launcher da Epic',
			'Imagens e páginas da loja.',
			...subpastas(path.join(L, 'EpicGamesLauncher', 'Saved')).filter((p) => /^webcache/.test(path.basename(p))),
		),
		{
			grupo: 'aplicativos',
			nome: 'Instaladores antigos de atualizações',
			explicacao: 'Programas em Electron guardam o último instalador que baixaram.',
			risco: 'seguro',
			recriavel: true,
			pastaInteira: true,
			caminhos: subpastas(L).filter((p) => /-updater$/.test(p) && fs.existsSync(path.join(p, 'installer.exe'))),
		},
	].filter((r) => r.caminhos.length > 0) as Regra[];
}

// ---------- Restos de programas ----------

const DO_WINDOWS =
	/^(microsoft|packages|temp|tmp|programs|package cache|connecteddevicesplatform|publishers|virtualstore|comms|d3dscache|crashdumps|inethistory|placeholdertilelogofolder|peerdistrepub|regid|uso|softwaredistribution|ssh|windows|nvidia|intel|amd|elevateddiagnostics|identitynexusintegration|diagnostics|history|application data|temporary internet files|pc cleaner)/i;
const DE_PROGRAMACAO =
	/^(npm|pnpm|pip|nuget|yarn|node|code|claude|docker|git|github|python|conda|pub|\.|cmaketools|ms-playwright|electron|gradle|android|arduino)/i;

export const simplificar = (texto: string) =>
	texto
		.toLowerCase()
		.normalize('NFD')
		.replace(/[^a-z0-9]/g, '');

/** Nomes simplificados de tudo o que está instalado, para comparar com o nome das pastas. */
export function nomesInstalados(textos: string[]): string[] {
	return [...new Set(textos.map(simplificar).filter((n) => n.length >= 3))];
}

/** Na dúvida responde que sim, para a pasta não ser sugerida. */
export function temPrograma(pasta: string, instalados: string[]): boolean {
	const p = simplificar(pasta);
	return p.length < 3 || instalados.some((n) => n.includes(p) || (n.length >= 5 && p.includes(n)));
}

/** Pastas do AppData sem programa instalado com nome parecido. É só um indício. */
export function possiveisRestos(instalados: string[]): string[] {
	return [pastas.local, pastas.roaming, pastas.localLow].flatMap(subpastas).filter((p) => {
		const nome = path.basename(p);
		return !DO_WINDOWS.test(nome) && !DE_PROGRAMACAO.test(nome) && !/-updater$/.test(nome) && !temPrograma(nome, instalados);
	});
}
