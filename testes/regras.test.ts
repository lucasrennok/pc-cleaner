import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { CONFIG_PADRAO } from '../src/compartilhado/tipos.ts';
import { pastas } from '../src/main/caminhos.ts';
import { validarConfig } from '../src/main/config.ts';
import { estaVazia, varrer } from '../src/main/disco.ts';
import { desembrulhar } from '../src/main/executar.ts';
import { nomesInstalados, possiveisRestos, regras } from '../src/main/limpeza.ts';
import { classificar, dataInstalacao, nomeCurto, rot13, ultimoUso } from '../src/main/programas.ts';
import { motivoProtegido } from '../src/main/protecao.ts';
import { montarRelatorio } from '../src/main/relatorio.ts';
import { avaliar, type DadosSeguranca } from '../src/main/seguranca.ts';
import { lerExtensoes } from '../src/main/extensoes-lidas.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
before(() => (pc = pcFalso()));
after(() => pc.desfazer());

test('nenhuma regra de limpeza aponta para caminho protegido ou dado pessoal do navegador', () => {
	for (const base of [path.join('Google', 'Chrome', 'User Data'), path.join('Microsoft', 'Edge', 'User Data')])
		for (const perfil of ['Default', 'Profile 1']) escrever('x', pastas.local, base, perfil, 'Cookies');
	const caminhos = regras().flatMap((r) => r.caminhos);
	assert.ok(caminhos.some((c) => c.includes('Profile 1')));
	for (const c of caminhos) {
		assert.equal(motivoProtegido(c), null, c);
		assert.doesNotMatch(path.basename(c), /cookies|history|login data|bookmarks|web data|local storage|extensions/i);
	}
});

test('restos: só sugere pastas sem programa parecido', () => {
	for (const n of ['Spotify', 'JogoAntigo', 'Microsoft', 'npm', 'pqp-updater']) escrever('x', pastas.roaming, n, 'a');
	const nomes = possiveisRestos(nomesInstalados(['Spotify AB', 'Google Chrome'])).map((p) => path.basename(p));
	assert.deepEqual(nomes, ['JogoAntigo']);
});

test('pasta vazia: subpastas vazias contam, link não', () => {
	const vazia = path.join(pc.raiz, 'vazia');
	fs.mkdirSync(path.join(vazia, 'a', 'b'), { recursive: true });
	assert.ok(estaVazia(vazia));
	fs.symlinkSync(pc.raiz, path.join(vazia, 'a', 'link'), 'junction');
	assert.ok(!estaVazia(vazia));
	assert.ok(!estaVazia(path.join(pc.raiz, 'nao-existe')));
});

test('varrer soma as pastas e separa os arquivos grandes', () => {
	const d = path.join(pc.raiz, 'disco');
	escrever('x'.repeat(500), d, 'a', 'grande.bin');
	escrever('x'.repeat(10), d, 'a', 'b', 'pequeno.bin');
	const v = varrer(d, 100, 400, () => {});
	assert.deepEqual(
		v.pastas.map((p) => [path.basename(p.caminho), p.bytes]),
		[
			['a', 510],
			['disco', 510],
		],
	);
	assert.deepEqual(
		v.arquivos.map((a) => path.basename(a.caminho)),
		['grande.bin'],
	);
});

test('último uso ignora o desinstalador', () => {
	assert.equal(rot13('Fcbgvsl.rkr'), 'Spotify.exe');
	assert.equal(nomeCurto('Git 2.56.0 (64-bit)'), 'Git');
	const usos = [
		{ nome: 'C:\\Users\\Ana\\AppData\\Roaming\\Spotify\\Spotify.exe', quando: 100 },
		{ nome: 'C:\\Users\\Ana\\AppData\\Roaming\\Spotify\\unins000.exe', quando: 900 },
	];
	assert.equal(ultimoUso({ nome: 'Spotify', pasta: '' }, usos), 100);
	assert.equal(ultimoUso({ nome: 'Outro', pasta: 'C:\\Users\\Ana\\AppData\\Roaming\\Spotify' }, usos), 100);
	assert.equal(ultimoUso({ nome: 'Git', pasta: '' }, usos), null);
});

test('classifica programas', () => {
	const agora = Date.now();
	for (const n of [
		'Microsoft Visual C++ 2013 x64 Additional Runtime - 12.0',
		'NVIDIA Driver de gráficos 621.47',
		'Kaspersky',
		'Realtek Audio Driver',
		'Microsoft.WindowsStore',
	])
		assert.equal(classificar(n, null, 180, agora).risco, 'protegido', n);
	assert.equal(classificar('AnyDesk', agora, 180, agora).risco, 'atencao');
	assert.match(classificar('Editor', agora - 200 * 86_400_000, 180, agora).motivo, /200 dias/);
	assert.equal(classificar('Editor', null, 180, agora).motivo, '');
	assert.equal(dataInstalacao('20261222'), '2026-12-22');
	assert.equal(dataInstalacao('1792706649'), null);
});

test('configuração inválida volta ao padrão', () => {
	assert.deepEqual(validarConfig(null), CONFIG_PADRAO);
	assert.deepEqual(validarConfig({ tema: 'rosa', discos: ['C:', '..\\', 3], diasBackup: -5, diasTemporarios: 'x' }), {
		...CONFIG_PADRAO,
		// Um arquivo que já existe é de quem já usava o app.
		modo: 'completo',
		comecou: true,
		discos: ['C:'],
		diasBackup: 1,
	});
});

test('relatório escapa nomes vindos do PC', () => {
	const html = montarRelatorio({
		inicializacao: [
			{
				id: 'x',
				nome: '<script>alert(1)</script>',
				caminho: 'C:\\a"b',
				origem: '',
				existe: true,
				ativo: true,
				resto: false,
				precisaAdmin: false,
				risco: 'seguro',
			},
		],
	});
	assert.doesNotMatch(html, /<script/i);
});

test('desfaz o formato de lista do PowerShell 5.1', () => {
	assert.deepEqual(desembrulhar({ a: { value: [1, 2], Count: 2 }, b: [{ value: 3 }] }), { a: [1, 2], b: [{ value: 3 }] });
});

test('segurança: aponta o que está errado', () => {
	const bom: DadosSeguranca = {
		windows: 'Windows 10',
		ultimaAtualizacao: Date.now(),
		antivirus: [
			{ nome: 'Kaspersky', ligado: true, atualizado: true },
			{ nome: 'Windows Defender', ligado: false, atualizado: true },
		],
		firewallDesligado: [],
		uac: 1,
		uacAviso: 5,
		rdpBloqueado: 1,
		smb1: null,
		senhaDeLoginSalva: false,
		proxyLigado: false,
		proxyAutomatico: false,
		hosts: ['127.0.0.1 kubernetes.docker.internal'],
		depuradores: [],
		certificados: [],
		sempreAdmin: [],
		servicos: [],
		portas: [],
	};
	const alertas = (d: DadosSeguranca) =>
		avaliar(d)
			.filter((i) => i.situacao === 'atencao')
			.map((i) => i.nome);
	assert.deepEqual(alertas(bom), []);
	assert.deepEqual(alertas({ ...bom, antivirus: [], hosts: ['1.2.3.4 banco.com.br'], rdpBloqueado: 0 }), [
		'Antivírus',
		'Área de Trabalho Remota',
		'Arquivo hosts',
	]);
});

test('lê as extensões do VS Code', () => {
	const base = path.join(pastas.casa, '.vscode', 'extensions');
	escrever(
		JSON.stringify([
			{ identifier: { id: 'Shan.code-settings-sync' }, version: '3.4.3', relativeLocation: 'a' },
			{ identifier: { id: 'mau" & calc' }, version: '1.0.0', relativeLocation: 'b' },
		]),
		base,
		'extensions.json',
	);
	escrever('{"displayName":"%n%","description":"Sincroniza"}', base, 'a', 'package.json');
	escrever('{"n":"Settings Sync"}', base, 'a', 'package.nls.json');
	const lista = lerExtensoes();
	assert.equal(lista.length, 1);
	assert.deepEqual([lista[0]!.nome, lista[0]!.sugestao], ['Settings Sync', 'remover']);
});
