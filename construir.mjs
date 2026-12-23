// Junta o código em dist/. Use --observar para refazer a cada mudança.
import { context } from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const observar = process.argv.includes('--observar');
fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist', { recursive: true });
for (const pagina of ['index.html', 'estresse.html']) fs.copyFileSync(`src/tela/${pagina}`, `dist/${pagina}`);

// De quem é cada placa de rede, pelas seis primeiras letras do MAC. Fica no app para não perguntar a nenhum site.
const { default: fabricantes } = await import('oui-data', { with: { type: 'json' } });
fs.writeFileSync(
	'dist/fabricantes.txt',
	Object.entries(fabricantes)
		.map(([mac, dono]) => mac + dono.split('\n', 1)[0])
		.join('\n'),
);

// O app confere estes códigos antes de rodar cada script. No modo de observar, os scripts mudam o tempo todo.
const codigos = Object.fromEntries(
	fs
		.readdirSync('src/ps')
		.filter((n) => n.endsWith('.ps1'))
		.map((n) => [
			n.slice(0, -4),
			createHash('sha256')
				.update(fs.readFileSync(`src/ps/${n}`, 'utf8').replaceAll('\r\n', '\n'))
				.digest('hex'),
		]),
);
const comum = { bundle: true, outdir: 'dist', logLevel: 'info', minify: !observar, sourcemap: observar, metafile: true };
const node = {
	...comum,
	platform: 'node',
	target: 'node24',
	external: ['electron'],
	define: observar ? {} : { CODIGOS_DOS_SCRIPTS: JSON.stringify(codigos) },
};

const partes = await Promise.all([
	context({ ...node, entryPoints: ['src/main/main.ts'], format: 'esm', outExtension: { '.js': '.mjs' } }),
	// O preload e a thread precisam ser CommonJS.
	context({ ...node, entryPoints: ['src/main/preload.ts', 'src/main/trabalhador.ts'], format: 'cjs', outExtension: { '.js': '.cjs' } }),
	context({
		...comum,
		entryPoints: { tela: 'src/tela/tela.tsx', estresse: 'src/tela/estresse.ts' },
		platform: 'browser',
		target: 'chrome140',
		format: 'iife',
		jsx: 'automatic',
		define: { 'process.env.NODE_ENV': observar ? '"development"' : '"production"' },
		loader: { '.woff2': 'file', '.woff': 'empty' },
	}),
]);
const prontas = await Promise.all(partes.map((p) => (observar ? p.watch() : p.rebuild())));
if (!observar) juntarLicencas(prontas.flatMap((p) => Object.keys(p.metafile.inputs)));
if (!observar) await Promise.all(partes.map((p) => p.dispose()));

/** As licenças do que vai dentro do app pedem que o aviso delas vá junto. Só entra o que foi mesmo usado. */
function juntarLicencas(arquivos) {
	const pacotes = new Set(['electron', 'oui-data']);
	for (const a of arquivos) {
		const nome = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(a)?.[1];
		if (nome) pacotes.add(nome);
	}
	const partes = [...pacotes].sort().map((nome) => {
		const pasta = `node_modules/${nome}`;
		const { version, license } = JSON.parse(fs.readFileSync(`${pasta}/package.json`, 'utf8'));
		const texto = fs.readdirSync(pasta).find((n) => /^licen[cs]e/i.test(n));
		// Melhor não gerar o app do que gerar sem o aviso.
		if (!texto) throw new Error(`${nome} não traz o texto da licença`);
		return `${nome} ${version}\nLicença: ${license}\n\n${fs.readFileSync(`${pasta}/${texto}`, 'utf8').trim()}\n`;
	});
	const inicio =
		'O PC Cleaner é livre, sob a GPL-3.0. Estes são os componentes de outras pessoas que vão dentro dele, com as licenças de cada um.\n' +
		'O Chromium, que vem no Electron, tem a lista dele em LICENSES.chromium.html, na pasta do app.\n' +
		'O PresentMon, da Intel (licença MIT), não vai no app: é baixado do GitHub se a pessoa usar o medidor de FPS.\n';
	fs.writeFileSync('dist/LICENCAS-DE-TERCEIROS.txt', [inicio, ...partes].join(`\n${'='.repeat(80)}\n\n`));
}
