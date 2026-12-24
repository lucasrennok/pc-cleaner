import fs from 'node:fs';
import path from 'node:path';
import type { AnaliseNavegadores, ExtensaoNavegador } from '../compartilhado/tipos.ts';
import { semDisfarce } from '../compartilhado/formato.ts';
import { pastas } from './caminhos.ts';
import { guardado, lerAte, objeto, textos } from './guardar.ts';
import { registrarErro } from './log.ts';

// Lê só a lista de extensões e o arquivo que diz o que cada uma pode fazer. Histórico, senhas, cookies e favoritos ficam em
// outros arquivos, que o app não abre. Nada é mudado: quem remove é o próprio navegador.

type Motor = 'chromium' | 'firefox';
interface Navegador {
	nome: string;
	motor: Motor;
	pasta: string;
	/** Onde a pessoa cuida das extensões. */
	endereco: string;
}
const navegadores = (): Navegador[] => [
	{
		nome: 'Google Chrome',
		motor: 'chromium',
		pasta: path.join(pastas.local, 'Google', 'Chrome', 'User Data'),
		endereco: 'chrome://extensions',
	},
	{
		nome: 'Microsoft Edge',
		motor: 'chromium',
		pasta: path.join(pastas.local, 'Microsoft', 'Edge', 'User Data'),
		endereco: 'edge://extensions',
	},
	{
		nome: 'Brave',
		motor: 'chromium',
		pasta: path.join(pastas.local, 'BraveSoftware', 'Brave-Browser', 'User Data'),
		endereco: 'brave://extensions',
	},
	{ nome: 'Vivaldi', motor: 'chromium', pasta: path.join(pastas.local, 'Vivaldi', 'User Data'), endereco: 'vivaldi://extensions' },
	{ nome: 'Opera', motor: 'chromium', pasta: path.join(pastas.roaming, 'Opera Software', 'Opera Stable'), endereco: 'opera://extensions' },
	{
		nome: 'Opera GX',
		motor: 'chromium',
		pasta: path.join(pastas.roaming, 'Opera Software', 'Opera GX Stable'),
		endereco: 'opera://extensions',
	},
	{ nome: 'Firefox', motor: 'firefox', pasta: path.join(pastas.roaming, 'Mozilla', 'Firefox', 'Profiles'), endereco: 'about:addons' },
];

const MB = 1024 * 1024;
/** Lê um JSON que pode não existir, estar pela metade ou ter sido feito para travar o app. */
function lerJson(arquivo: string, maximo = 5 * MB): Record<string, unknown> | null {
	try {
		return objeto(JSON.parse(lerAte(arquivo, maximo).replace(/^\uFEFF/, '')));
	} catch (erro) {
		if (!['ENOENT', 'ENOTDIR'].includes((erro as NodeJS.ErrnoException).code ?? '')) registrarErro(`ler ${path.basename(arquivo)}`, erro);
		return null;
	}
}
const texto = (v: unknown, limite = 200) => semDisfarce(typeof v === 'string' ? v : '').slice(0, limite);

const TODOS_OS_SITES = /^(<all_urls>|(\*|https?):\/\/\*\/.*)$/i;
/** O que cada permissão quer dizer, da mais séria para a menos. */
const PODE: Record<string, string> = {
	debugger: 'Controlar o navegador inteiro',
	proxy: 'Desviar a sua internet por outro lugar',
	nativemessaging: 'Conversar com programas do PC',
	management: 'Ligar e desligar outras extensões',
	history: 'Ver o seu histórico',
	clipboardread: 'Ler o que você copia',
	desktopcapture: 'Gravar a tela',
	downloads: 'Baixar arquivos',
	geolocation: 'Saber onde você está',
	bookmarks: 'Ver os seus favoritos',
};

export interface Bruta {
	manifesto: Record<string, unknown>;
	/** Permissões que o navegador diz que ela tem hoje. Vazio: usa as do manifesto. */
	concedidas?: string[];
	origem: ExtensaoNavegador['origem'];
}
export function avaliarExtensao({ manifesto: m, concedidas = [], origem }: Bruta): Pick<ExtensaoNavegador, 'nivel' | 'pode' | 'motivos'> {
	const conteudo = Array.isArray(m.content_scripts) ? m.content_scripts.flatMap((c) => textos(objeto(c).matches)) : [];
	const pedidas = new Set([...textos(m.permissions), ...textos(m.host_permissions), ...concedidas]);
	const todos = [...pedidas, ...conteudo].some((p) => TODOS_OS_SITES.test(p));
	const nomes = new Set([...pedidas].map((p) => p.toLowerCase()));
	const pode = [
		...(todos ? ['Ler e mudar o que aparece em todos os sites, até o que você digita'] : []),
		...(todos && nomes.has('cookies') ? ['Ler os cookies, que valem como login já feito'] : []),
		...Object.entries(PODE)
			.filter(([k]) => nomes.has(k))
			.map(([, v]) => v),
	];
	const forte = todos || nomes.has('debugger') || nomes.has('proxy');
	const motivos: string[] = [];
	if (origem === 'pasta') motivos.push('Não veio da loja: foi carregada de uma pasta do PC. Só é normal se você programa extensões');
	if (origem === 'outra') motivos.push('Não veio de uma loja conhecida');
	if (origem === 'imposta')
		motivos.push('Foi posta por uma regra do PC, e o navegador não deixa tirar. É normal em PC de empresa ou escola, e estranho em casa');
	const estranha = motivos.length > 0;
	if (!estranha && forte)
		motivos.push('Tem muito poder. É comum em bloqueador de anúncio e gerenciador de senha. Fique só com as que você usa e conhece');
	return { nivel: estranha ? (forte ? 'perigo' : 'atencao') : forte ? 'poder' : 'ok', pode, motivos };
}

/** O nome costuma ser um código que aponta para o arquivo do idioma. */
function traduzir(valor: unknown, pasta: string, m: Record<string, unknown>): string {
	const chave = /^__MSG_([\w@]{1,100})__$/.exec(typeof valor === 'string' ? valor : '')?.[1]?.toLowerCase();
	if (!chave) return texto(valor);
	const padrao = typeof m.default_locale === 'string' && /^[\w-]{2,20}$/.test(m.default_locale) ? m.default_locale : 'en';
	for (const idioma of new Set(['pt_BR', 'pt', padrao])) {
		const mensagens = lerJson(path.join(pasta, '_locales', idioma, 'messages.json'));
		const achada = mensagens && Object.entries(mensagens).find(([k]) => k.toLowerCase() === chave);
		const msg = achada && objeto(achada[1]).message;
		if (typeof msg === 'string') return texto(msg);
	}
	return '';
}

const LOJAS: [RegExp, ExtensaoNavegador['origem']][] = [
	[/^https:\/\/([\w-]+\.)*(google|googleapis)\.com\//i, 'loja'],
	[/^https:\/\/([\w-]+\.)*microsoft\.com\//i, 'loja'],
	[/^https:\/\/([\w-]+\.)*(opera|operacdn)\.com\//i, 'loja'],
	[/^https:\/\/([\w-]+\.)*(vivaldi|brave|bravesoftware)\.com\//i, 'loja'],
];
const ID = /^[a-p]{32}$/;
const versaoMaior = (pasta: string) =>
	fs
		.readdirSync(pasta, { withFileTypes: true })
		.filter((d) => d.isDirectory() && /^\d[\d._]*$/.test(d.name))
		.map((d) => d.name)
		.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];

/** `location` do Chromium. As de número 5 e 10 são do próprio navegador. */
function origemDe(local: number, daLoja: boolean, endereco: string): ExtensaoNavegador['origem'] | null {
	if (local === 5 || local === 10) return null;
	if (local === 4 || local === 8) return 'pasta';
	if (local === 7 || local === 9) return 'imposta';
	return daLoja || LOJAS.some(([re]) => re.test(endereco)) ? 'loja' : 'outra';
}

const dentroDe = (base: string, caminho: string) =>
	caminho.toLowerCase().startsWith(`${base.toLowerCase()}${path.sep}`) && !/(^|[\\/])\.\.([\\/]|$)/.test(caminho);

const montar = (
	n: Navegador,
	perfil: string,
	id: string,
	dela: string,
	m: Record<string, unknown>,
	origem: ExtensaoNavegador['origem'],
	ligada: boolean,
	concedidas: string[],
): ExtensaoNavegador => ({
	id: `${n.nome}:${perfil}:${id}`,
	codigo: id,
	navegador: n.nome,
	perfil,
	nome: traduzir(m.name, dela, m) || id,
	descricao: traduzir(m.description, dela, m),
	versao: texto(m.version, 40),
	ligada,
	origem,
	endereco: `${n.endereco}/?id=${id}`,
	caminho: dela,
	...avaliarExtensao({ manifesto: m, concedidas, origem }),
});

function lerPerfil(n: Navegador, pasta: string, perfil: string): ExtensaoNavegador[] {
	const saida: ExtensaoNavegador[] = [];
	const vistas = new Set<string>();
	const citadas = new Set<string>();
	for (const arquivo of ['Secure Preferences', 'Preferences']) {
		const extensoes = objeto(lerJson(path.join(pasta, arquivo), 60 * MB)?.extensions);
		// O Opera guarda a mesma lista com outro nome.
		const lista = { ...objeto(extensoes.settings), ...objeto(extensoes.opsettings) };
		for (const [id, bruto] of Object.entries(lista)) {
			if (!ID.test(id)) continue;
			citadas.add(id);
			if (vistas.has(id)) continue;
			const e = objeto(bruto);
			const onde = typeof e.path === 'string' ? e.path : '';
			const base = path.join(pasta, 'Extensions', id);
			// O caminho vem do arquivo, então só vale o que fica dentro da pasta dela, a não ser que seja mesmo de fora.
			const deFora = (path.win32.isAbsolute(onde) || path.isAbsolute(onde)) && !dentroDe(base, onde);
			let dela = onde;
			if (!deFora) {
				let v: string | undefined;
				try {
					v = versaoMaior(base);
				} catch {
					// Desinstalada: a anotação ficou, e os arquivos não.
				}
				if (!v) continue;
				dela = path.join(base, v);
			}
			const m = lerJson(path.join(dela, 'manifest.json')) ?? objeto(e.manifest);
			if (!Object.keys(m).length || 'theme' in m) continue;
			const local = typeof e.location === 'number' ? e.location : 1;
			const origem = origemDe(local, e.from_webstore === true, texto(m.update_url));
			if (!origem || (deFora && origem !== 'pasta')) continue;
			vistas.add(id);
			const g = objeto(e.granted_permissions);
			const motivosDesligada = Array.isArray(e.disable_reasons) ? e.disable_reasons.length : Number(e.disable_reasons) || 0;
			const concedidas = [...textos(g.api), ...textos(g.explicit_host), ...textos(g.scriptable_host)];
			saida.push(montar(n, perfil, id, dela, m, origem, e.state !== 0 && motivosDesligada === 0, concedidas));
		}
	}
	// Se um dia o navegador mudar o jeito de anotar, os arquivos de cada extensão continuam aqui.
	let nomes: string[] = [];
	try {
		nomes = fs.readdirSync(path.join(pasta, 'Extensions')).filter((id) => ID.test(id) && !citadas.has(id));
	} catch {
		// Perfil sem extensões.
	}
	for (const id of nomes.slice(0, 1000)) {
		const base = path.join(pasta, 'Extensions', id);
		let v: string | undefined;
		try {
			v = versaoMaior(base);
		} catch {
			// Não é uma pasta.
		}
		const m = v && lerJson(path.join(base, v, 'manifest.json'));
		if (!v || !m || 'theme' in m) continue;
		saida.push(montar(n, perfil, id, path.join(base, v), m, origemDe(1, false, texto(m.update_url))!, true, []));
	}
	return saida;
}

function lerFirefox(n: Navegador, pasta: string, perfil: string): ExtensaoNavegador[] {
	const lista = lerJson(path.join(pasta, 'extensions.json'), 30 * MB)?.addons;
	return (Array.isArray(lista) ? lista : []).flatMap((bruto) => {
		const e = objeto(bruto);
		if (e.type !== 'extension' || typeof e.id !== 'string' || !/^app-(profile|global|system-(user|local|share))$/.test(String(e.location)))
			return [];
		const local = objeto(e.defaultLocale);
		const p = objeto(e.userPermissions);
		const origem =
			Number(e.signedState) >= 2 ? ('loja' as const) : e.location === 'app-profile' ? ('outra' as const) : ('imposta' as const);
		return [
			{
				id: `${n.nome}:${perfil}:${texto(e.id, 100)}`,
				codigo: texto(e.id, 100),
				navegador: n.nome,
				perfil,
				nome: texto(local.name) || texto(e.id, 100),
				descricao: texto(local.description),
				versao: texto(e.version, 40),
				ligada: e.active === true,
				origem,
				endereco: n.endereco,
				caminho: texto(e.path, 500),
				...avaliarExtensao({ manifesto: { permissions: [...textos(p.permissions), ...textos(p.origins)] }, origem }),
			},
		];
	});
}

export function lerNavegadores(): AnaliseNavegadores {
	const achados: string[] = [];
	const itens: ExtensaoNavegador[] = [];
	for (const n of navegadores()) {
		let dentro: fs.Dirent[];
		try {
			dentro = fs.readdirSync(n.pasta, { withFileTypes: true });
		} catch {
			continue;
		}
		achados.push(n.nome);
		const perfis =
			n.motor === 'firefox'
				? dentro.filter((d) => d.isDirectory()).map((d) => d.name)
				: ['', ...dentro.filter((d) => d.isDirectory() && /^(Default|Profile \d+)$/.test(d.name)).map((d) => d.name)];
		for (const p of perfis) {
			const pasta = path.join(n.pasta, p);
			const nome = p === '' || p === 'Default' ? 'Principal' : p.replace(/^Profile /, 'Perfil ').replace(/^[^.]+\./, '');
			try {
				itens.push(...(n.motor === 'firefox' ? lerFirefox(n, pasta, nome) : lerPerfil(n, pasta, nome)));
			} catch (erro) {
				registrarErro(`ler extensões do ${n.nome}`, erro);
			}
		}
	}
	const ordem = ['perigo', 'atencao', 'poder', 'ok'];
	const unicas = [...new Map(itens.map((i) => [i.id, i])).values()];
	return {
		navegadores: achados,
		itens: unicas.sort((a, b) => ordem.indexOf(a.nivel) - ordem.indexOf(b.nivel) || a.nome.localeCompare(b.nome)),
	};
}

const vistas = guardado('extensoes-do-navegador.json', (b) => (Array.isArray(b) ? textos(b) : null));
/** Para a vigia: o que apareceu desde a última vez. Na primeira, só o que é estranho. */
export function extensoesNovas(): ExtensaoNavegador[] {
	const { navegadores: lidos, itens } = lerNavegadores();
	const antes = vistas.ler() ?? [];
	// Um navegador que o app acabou de aprender a ler também é primeira vez, senão cada extensão antiga viraria um aviso.
	const marca = (n: string) => `lido:${n}`;
	const primeira = new Set(lidos.filter((n) => !antes.includes(marca(n)) && !antes.some((a) => a.startsWith(`${n}:`))));
	vistas.gravar([...new Set([...antes, ...lidos.map(marca), ...itens.map((i) => i.id)])]);
	return itens.filter((i) => !antes.includes(i.id) && (!primeira.has(i.navegador) || i.nivel === 'perigo'));
}
