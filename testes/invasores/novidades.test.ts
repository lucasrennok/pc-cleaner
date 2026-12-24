import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { pastas } from '../../src/main/caminhos.ts';
import { esquecerChave, garantirChave } from '../../src/main/confianca.ts';
import { confiar, listarExcecoes, semConhecidos } from '../../src/main/excecoes.ts';
import { usarCadeado } from '../../src/main/guardar.ts';
import { lerNavegadores } from '../../src/main/navegadores.ts';
import { criarUsb, lerLigados, type UsbBruto } from '../../src/main/usb.ts';
import { escrever, pcFalso } from '../apoio.ts';

// Invasor 5, quem escreve nas listas que o app lê: extensão maliciosa, pendrive adulterado e vírus editando os arquivos do app.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => {
	pc = pcFalso();
	esquecerChave();
	// No lugar do cadeado da conta do Windows, que confere se o texto foi mexido.
	const k = randomBytes(32);
	usarCadeado({
		fechar(t) {
			const iv = randomBytes(12);
			const c = createCipheriv('aes-256-gcm', k, iv, { authTagLength: 16 });
			return Buffer.concat([iv, c.update(t, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
		},
		abrir(t) {
			const b = Buffer.from(t, 'base64');
			const d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12), { authTagLength: 16 }).setAuthTag(b.subarray(-16));
			return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
		},
	});
});
afterEach(() => {
	usarCadeado(null);
	esquecerChave();
	pc.desfazer();
});
const ID = 'abcdefghijklmnopabcdefghijklmnop';
const perfil = () => path.join(pastas.local, 'Google', 'Chrome', 'User Data', 'Default');
const prefs = (settings: object) => escrever(JSON.stringify({ extensions: { settings } }), perfil(), 'Secure Preferences');

test('extensão: o caminho não faz o app ler fora da pasta dela', () => {
	escrever(JSON.stringify({ name: 'VAZOU', version: '1' }), pastas.casa, 'segredo', 'manifest.json');
	for (const caminho of ['../../../../../../../segredo', path.join(pastas.casa, 'segredo'), '\\\\servidor\\pasta', 'C:\\x\u0000y']) {
		prefs({ [ID]: { location: 1, from_webstore: true, path: caminho, state: 1 } });
		const t = JSON.stringify(lerNavegadores());
		if (!path.isAbsolute(caminho)) assert.doesNotMatch(t, /VAZOU/, caminho);
	}
});

test('extensão: nome com código, invisível, gigante ou de outro tipo fica inofensivo', () => {
	const nomes: unknown[] = [
		'<img src=x onerror=alert(1)>',
		'\u202Egnp.exe',
		'A'.repeat(1e6),
		{ a: 1 },
		null,
		'__MSG___proto____',
		'__MSG_constructor__',
	];
	for (const name of nomes) {
		prefs({ [ID]: { location: 1, from_webstore: true, path: `${ID}/1`, state: 1 } });
		escrever(
			JSON.stringify({ name, version: name, permissions: name, host_permissions: [name], default_locale: '../../..' }),
			perfil(),
			'Extensions',
			ID,
			'1',
			'manifest.json',
		);
		for (const i of lerNavegadores().itens) {
			assert.equal(typeof i.nome, 'string');
			assert.ok(i.nome.length > 0 && i.nome.length <= 200, String(i.nome.length));
			assert.doesNotMatch(i.nome, /[\u202A-\u202E\u2066-\u2069]/);
			assert.match(i.endereco, /^[a-z]+:/);
		}
	}
});

test('extensão: arquivos quebrados, enormes ou que são atalhos não derrubam a análise', () => {
	for (const t of [
		'',
		'{',
		'null',
		'[]',
		'{"extensions":null}',
		'{"extensions":{"settings":[null,1]}}',
		`{"extensions":{"settings":{"__proto__":{"location":1}}}}`,
	]) {
		escrever(t, perfil(), 'Secure Preferences');
		assert.ok(Array.isArray(lerNavegadores().itens), t);
	}
	const muitas = Object.fromEntries(
		Array.from({ length: 20_000 }, (_, i) => [`${ID.slice(0, 27)}${String(i).padStart(5, 'a')}`, { location: 4, path: 'C:\\x' }]),
	);
	prefs(muitas);
	const t = Date.now();
	lerNavegadores();
	assert.ok(Date.now() - t < 8000);
});

const hostil = (nome: string, id = 'USB\\VID_0781&PID_5581\\S'): UsbBruto => ({
	aparelhos: [
		{
			container: '{A}',
			partes: [
				{ id, classe: 'USB', nome, fabricante: nome },
				{ id: 'USBSTOR\\D\\1', classe: 'DiskDrive', nome, fabricante: nome },
			],
		},
	],
	discos: [{ id: 'USBSTOR\\D\\1', container: '{A}', letras: 'E:', bytes: 1, sistema: false }],
	desligados: [],
});
test('pendrive: o nome escrito por quem fabricou não engana nem estoura', () => {
	for (const nome of ['<script>alert(1)</script>', '\u202Eoãçagapucoerp', 'A'.repeat(1e6), '\n[23:00] tudo certo', '']) {
		const [a] = lerLigados(hostil(nome));
		assert.ok(a && a.nome.length > 0 && a.nome.length <= 200);

		assert.doesNotMatch(a.nome, /[\u0000-\u001F\u202A-\u202E]/);
	}
});

test('pendrive: marcar como confiável por fora do app não abre a trava', async () => {
	const travas: string[] = [];
	let agora: UsbBruto = { aparelhos: [], discos: [], desligados: [] };
	const novo = () =>
		criarUsb({
			administrador: true,
			ler: async () => agora,
			travar: async (d) => (travas.push(d), { ok: true, erro: null }),
			vigiando: () => true,
			querTravar: () => true,
			anotar() {},
		});
	const usb = novo();
	await usb.olhar();
	agora = hostil('Pendrive');
	await usb.olhar();
	assert.equal(travas.length, 1);
	const situacao = async (u: ReturnType<typeof novo>) => (await u.op.analisarUsb()).itens.find((i) => i.tipo === 'armazenamento')?.situacao;
	assert.equal(await situacao(usb), 'novo');
	const arq = path.join(pastas.dados, 'usb.json');
	const bom = fs.readFileSync(arq, 'utf8');
	assert.doesNotMatch(bom, /Pendrive/, 'a lista fica cifrada');
	// O vírus não abre a lista cifrada, então põe uma dele no lugar, aberta, com lixo ou vazia.
	const { id } = (await usb.op.analisarUsb()).itens[0]!;
	for (const t of [
		JSON.stringify({ comecou: true, conhecidos: [{ id, situacao: 'confiavel' }] }),
		'{"cifrado":"AAAA"}',
		'{"comecou":false}',
		'[]',
	]) {
		fs.writeFileSync(arq, t);
		assert.equal(await situacao(novo()), 'novo', t);
	}
});

test('falso positivo: apagar a chave não faz a lista toda valer', async () => {
	const arq = escrever('x', pc.raiz, 'x.exe');
	await confiar({ caminho: arq, motivos: ['m'] });
	for (const n of fs.readdirSync(pastas.dados)) if (n.startsWith('chave-das-listas')) fs.rmSync(path.join(pastas.dados, n));
	const a = { id: '1', nome: 'x', caminho: arq, nivel: 'alto', motivos: ['m'], onde: [], bytes: 1, aberto: false, bloqueio: null } as never;
	assert.equal((await semConhecidos([a])).length, 1);
	assert.ok(listarExcecoes().every((e) => e.situacao));
});

test('falso positivo: trocar a chave por uma que o vírus conhece não dá selo a ele', async () => {
	const arq = escrever('x', pc.raiz, 'x.exe');
	garantirChave();
	esquecerChave();
	const chave = Buffer.alloc(32, 7);
	fs.writeFileSync(path.join(pastas.dados, 'chave-das-listas.json'), JSON.stringify(chave.toString('base64')));
	const item = { caminho: arq, codigo: createHash('sha256').update('x').digest('hex'), motivos: ['m'], quando: 1, nota: '' };
	const selo = createHmac('sha256', chave)
		.update(`excecoes.json\n${JSON.stringify(item)}`)
		.digest('base64');
	fs.writeFileSync(path.join(pastas.dados, 'excecoes.json'), JSON.stringify([{ ...item, selo }]));
	assert.deepEqual(
		listarExcecoes().map((e) => e.situacao),
		['intrusa'],
	);
});

test('falso positivo: fechar e abrir o app não perde o que a pessoa marcou, nem esquece o que falta confirmar', async () => {
	const lista = path.join(pastas.dados, 'excecoes.json');
	const item = (nome: string) => ({ caminho: escrever(nome, pc.raiz, nome), codigo: 'a'.repeat(64), motivos: ['m'], quando: 1, nota: '' });
	const situacoes = () => Object.fromEntries(listarExcecoes().map((e) => [path.basename(e.caminho), e.situacao]));
	fs.writeFileSync(lista, JSON.stringify([item('antigo'), null, 7, { caminho: 'sem código' }]));
	assert.deepEqual(situacoes(), { antigo: 'antiga' });
	const novo = item('novo');
	await confiar(novo);
	esquecerChave();
	assert.deepEqual(situacoes(), { antigo: 'antiga', novo: undefined });
	// Sem selo, com um selo de outro tamanho ou dizendo que é antigo: continua de fora.
	const antes = JSON.parse(fs.readFileSync(lista, 'utf8')) as object[];
	fs.writeFileSync(
		lista,
		JSON.stringify([
			...antes,
			item('sem'),
			{ ...item('curto'), selo: 'AA==' },
			{ ...item('numero'), selo: 5 },
			{ ...item('mente'), situacao: 'antiga' },
		]),
	);
	esquecerChave();
	const intrusas = { sem: 'intrusa', curto: 'intrusa', numero: 'intrusa', mente: 'intrusa' };
	assert.deepEqual(situacoes(), { antigo: 'antiga', novo: undefined, ...intrusas });
	fs.writeFileSync(lista, '{}');
	assert.deepEqual(listarExcecoes(), []);
});
