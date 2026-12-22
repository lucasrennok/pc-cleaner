import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import * as bk from '../src/main/backup.ts';
import { pastaBackups, pastas } from '../src/main/caminhos.ts';
import { validarConfig } from '../src/main/config.ts';
import { quemDisputa } from '../src/main/disputa.ts';
import { codigoDe, conferirScript } from '../src/main/integridade.ts';
import { montarRelatorio } from '../src/main/relatorio.ts';
import { compararVersoes, criarProcuraDeVersao, escolherVersao, lerNumeros, paginaDaVersao } from '../src/main/versao.ts';
import { instalarExtensao, removerExtensao } from '../src/main/vscode.ts';
import { avisoDaPlaca, responder } from '../src/main/aviso-placa.ts';
import { mudancasNasDefesas } from '../src/main/vigia.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

const ATAQUES = [
	'& calc',
	'; Remove-Item C:\\',
	'$(calc)',
	'`calc`',
	'" | calc',
	"' OR 1=1 --",
	'../../Windows',
	'%COMSPEC%',
	'\r\ncalc',
	'<img src=x onerror=alert(1)>',
	'x\0y',
];

test('injeção de comando: nomes estranhos de extensão nunca chegam ao terminal', async () => {
	for (const a of ATAQUES) {
		await assert.rejects(removerExtensao(`editor.tema${a}`), /inválida/, a);
		await assert.rejects(instalarExtensao('editor.tema', `1.0.0${a}`), /inválida/, a);
	}
});

test('injeção de HTML: nada do PC vira código no relatório', () => {
	const mau = '<script>alert(1)</script>"\'&';
	const html = montarRelatorio({
		registro: [{ id: '1', tipo: 'path', nome: mau, alvo: mau, local: mau, precisaAdmin: false }],
		hardware: { grupos: [{ nome: mau, itens: [[mau, mau]] }] },
	});
	assert.ok(!html.includes('<script>'));
	assert.ok(!html.includes(mau));
});

test('backup adulterado não grava fora do lugar nem pega arquivo de fora', () => {
	const segredo = escrever('segredo', pastas.casa, 'Documents', 'segredo.txt');
	const cache = path.join(pastas.local, 'pip', 'cache');
	escrever('bom', cache, 'x', 'a');
	const id = bk.criarBackup('arquivos', 't', 30);
	bk.moverParaBackup(id, cache, { manterPasta: true });
	const [bom] = bk.lerItens(id) as Extract<bk.Item, { tipo: 'arquivo' }>[];
	const dentro = path.join(pastaBackups(), id, 'arquivos');
	const maldoso = escrever('virus', dentro, '99');
	bk.gravarItens(id, [
		bom!,
		{ tipo: 'arquivo', origem: path.join(pastas.windows, 'System32', 'version.dll'), destino: maldoso, bytes: 1 },
		{ tipo: 'arquivo', origem: path.join(pastas.programas, 'App', 'app.exe'), destino: maldoso, bytes: 1 },
		{ tipo: 'arquivo', origem: `${cache}/../../../../../../Windows/x.dll`, destino: maldoso, bytes: 1 },
		{ tipo: 'arquivo', origem: path.join(cache, 'roubado'), destino: segredo, bytes: 1 },
		{ tipo: 'arquivo', origem: path.join(cache, 'roubado'), destino: `${dentro}/../../../config.json`, bytes: 1 },
	]);
	const r = bk.restaurarArquivos(id);
	assert.equal(r.feitos, 1);
	assert.equal(r.avisos.length, 5);
	assert.equal(fs.readFileSync(segredo, 'utf8'), 'segredo');
	assert.ok(!fs.existsSync(pastas.windows));
	assert.ok(fs.existsSync(path.join(cache, 'x', 'a')));
});

test('id de backup não serve para sair da pasta', () => {
	for (const id of ['../..', '..\\..', '20261222-000000-abcdef/../x', '', 'C:\\']) {
		assert.throws(() => bk.restaurarArquivos(id), /inválido/);
		assert.throws(() => bk.excluirBackup(id), /inválido/);
	}
});

test('configuração estranha vira configuração válida', () => {
	const c = validarConfig(
		JSON.parse(
			'{"__proto__":{"admin":true},"discos":["C:","..\\\\","D:\\\\x"],"diasBackup":1e999,"vigiar":{"__proto__":{"x":1}},"minutosTrancar":-5}',
		),
	);
	assert.deepEqual(c.discos, ['C:']);
	assert.equal(c.diasBackup, 30);
	assert.equal(c.minutosTrancar, 1);
	assert.equal(({} as { admin?: boolean }).admin, undefined);
});

test('script trocado depois da instalação não roda, e a quebra de linha não importa', () => {
	const a = escrever('Get-Date\r\n', pc.raiz, 'x.ps1');
	const codigos = { x: codigoDe('Get-Date\n') };
	conferirScript(a, 'x', codigos);
	conferirScript(a, 'x', undefined);
	fs.appendFileSync(a, 'calc');
	assert.throws(() => conferirScript(a, 'x', codigos), /mudado/);
	assert.throws(() => conferirScript(a, 'outro', codigos), /mudado/);
});

const lancamento = (tag_name: string, resto = {}) => ({
	tag_name,
	draft: false,
	prerelease: false,
	published_at: '2026-12-22T10:00:00Z',
	body: 'notas',
	assets: [],
	...resto,
});
test('versão nova: escolhe a maior, ignora rascunho e resposta estranha', () => {
	const v = escolherVersao(
		[
			lancamento('v0.4.1'),
			lancamento('v0.10.0', { assets: [{ name: 'PC-Cleaner.exe' }] }),
			lancamento('v9.0.0', { draft: true }),
			lancamento('v8.0.0', { prerelease: true }),
		],
		'0.4.0',
	)!;
	assert.equal(v.versao, '0.10.0');
	assert.equal(v.temInstalador, true);
	assert.equal(escolherVersao([lancamento('v0.4.0'), lancamento('v0.3.9')], '0.4.0'), null);
	for (const ruim of [null, {}, 'x', [null], [{ tag_name: 5 }], [lancamento('v1.0.0/../../evil')], [lancamento('latest')]])
		assert.equal(escolherVersao(ruim, '0.4.0'), null);
	assert.equal(paginaDaVersao(v), 'https://github.com/lucasrennok/pc-cleaner/releases/tag/v0.10.0');
	assert.ok(compararVersoes(lerNumeros('1.2.10')!, lerNumeros('v1.2.9')!) > 0);
});

test('versão nova: avisa uma vez só, respeita o desligado e entende repositório privado', async () => {
	let ligada = true;
	let status = 200;
	let pedidos = 0;
	let relogio = 0;
	const avisos: string[] = [];
	const montar = () =>
		criarProcuraDeVersao({
			atual: '0.4.0',
			ligada: () => ligada,
			agora: () => relogio,
			aoAchar: (v) => avisos.push(v.versao),
			buscar: async () => (pedidos++, new Response(JSON.stringify([lancamento('v0.5.0')]), { status })),
		});
	relogio = 1e12;
	const p = montar();
	assert.equal((await p.procurar())!.versao, '0.5.0');
	await p.procurar();
	assert.equal(pedidos, 1);
	await montar().procurar();
	assert.deepEqual(avisos, ['0.5.0']);
	ligada = false;
	relogio += 1e9;
	await montar().procurar();
	assert.equal(pedidos, 2);
	status = 404;
	assert.equal(await montar().procurar(true), null);
	status = 500;
	await assert.rejects(montar().procurar(true), /500/);
});

test('aviso da placa: escolhe a dedicada e respeita as respostas', () => {
	const agora = Date.parse('2026-12-22');
	const videos = [
		{ nome: 'Intel(R) UHD Graphics', fabricante: 'Intel Corporation', versao: '31.0', data: '2024-01-01', memoria: 0 },
		{ nome: 'NVIDIA GeForce RTX 3050 Laptop GPU', fabricante: 'NVIDIA', versao: '32.0.15.6213', data: '2026-06-01', memoria: 0 },
	];
	const zero = { nunca: false, ate: 0, versao: '' };
	const a = avisoDaPlaca(videos, zero, agora)!;
	assert.deepEqual([a.app, a.versao, a.meses], ['NVIDIA App', '562.13', 6]);
	const pausado = responder('atualizado', a, agora);
	assert.equal(avisoDaPlaca(videos, pausado, agora + 59 * 86_400_000), null);
	assert.ok(avisoDaPlaca(videos, pausado, agora + 61 * 86_400_000));
	assert.equal(avisoDaPlaca(videos, responder('nunca', a), agora + 1e12), null);
	assert.equal(avisoDaPlaca([{ ...videos[1]!, data: '2026-12-01' }], zero, agora), null);
	assert.equal(
		avisoDaPlaca([{ ...videos[1]!, nome: 'AMD Radeon RX 6600', fabricante: 'Advanced Micro Devices' }], zero, agora)!.app,
		'AMD Software: Adrenalin',
	);
	assert.throws(() => responder('x', a));
});

test('vigia: percebe defesa desligada, DNS trocado e porta aberta', () => {
	const base = { programas: [], inicializacao: [], servicos: [], tarefas: [] };
	const antes = { ...base, defesas: ['Firewall Public: ligado', 'Arquivo hosts: AAA', 'Proxy: nenhum'], portas: ['steam, porta 27036'] };
	assert.deepEqual(mudancasNasDefesas(antes, antes), []);
	assert.deepEqual(mudancasNasDefesas(base, antes), []);
	const m = mudancasNasDefesas(antes, {
		...antes,
		defesas: ['Firewall Public: desligado', 'Arquivo hosts: BBB', 'Proxy: nenhum', 'Administrador: PC\\x'],
		portas: ['steam, porta 27036', 'nc, porta 4444'],
	});
	assert.deepEqual(
		m.map((x) => x.gravidade),
		['perigo', 'atencao', 'perigo', 'atencao'],
	);
	assert.match(m[0]!.detalhe, /Antes: ligado/);
	assert.equal(
		mudancasNasDefesas({ ...antes, defesas: ['Firewall Public: desligado'] }, { ...antes, defesas: ['Firewall Public: ligado'] })[0]!
			.gravidade,
		'info',
	);
});

test('diz quem também manda na ventoinha', () => {
	assert.deepEqual(quemDisputa(['chrome.exe', 'controlcenter3.0.exe', 'msiafterburner.exe', 'gcc.exe']), [
		'Control Center',
		'MSI Afterburner',
	]);
	assert.deepEqual(quemDisputa(['explorer.exe', 'gccompiler.exe']), []);
});
