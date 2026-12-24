import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { criarAbridor } from '../../src/main/abrir-site.ts';
import { criarAparelhos } from '../../src/main/aparelhos.ts';
import { lerWinget } from '../../src/main/atualizacoes.ts';
import { pastas } from '../../src/main/caminhos.ts';
import { lerLoja } from '../../src/main/loja-vscode.ts';
import { lerBloqueios, lerDono } from '../../src/main/origens.ts';
import { lerBytes } from '../../src/main/resposta.ts';
import { conferirEmail, lerVazamentos, validarEmail, vezesVazada } from '../../src/main/vazamentos.ts';
import { criarProcuraDeVersao, escolherVersao, paginaDaVersao } from '../../src/main/versao.ts';
import { escrever, pcFalso } from '../apoio.ts';

// Invasor 2, o vizinho no Wi-Fi e o site invadido. Ele nunca entra no PC: só escolhe o que o PC recebe pela rede, como o nome
// de um aparelho ou a resposta de um site.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

/** Tudo de estranho que um site poderia responder. */
const RESPOSTAS: unknown[] = [
	null,
	0,
	'',
	'<script>alert(1)</script>',
	[],
	{},
	[null],
	[[]],
	[{ tag_name: null }],
	[{ tag_name: 'v9.9.9/../../../mau', assets: 'x' }],
	[{ tag_name: 'v9.9.9', assets: [null, 3, { name: {} }], body: { a: 1 }, published_at: 5 }],
	{ __proto__: { x: 1 }, constructor: 1 },
	{ ExposedBreaches: null },
	{ ExposedBreaches: { breaches_details: 'x' } },
	{ ExposedBreaches: { breaches_details: [null, 5, { breach: {} }, { breach: 'A', xposed_data: 'constructor;__proto__;toString' }] } },
	{ results: null },
	{ results: [{ extensions: [null, { extensionName: 3 }] }] },
	{ entities: [null, { roles: null, vcardArray: [1, [null, ['fn']]] }], country: {}, name: [] },
];

test('respostas estranhas de sites: nenhuma quebra, nenhuma vira função ou objeto na tela', () => {
	for (const r of RESPOSTAS) {
		const saidas = [escolherVersao(r, '0.7.0'), lerVazamentos(r), lerDono(r), [...lerLoja(r)]];
		// É assim que o Electron manda para a tela. Uma função no meio derruba a operação inteira.
		for (const s of saidas) assert.doesNotThrow(() => structuredClone(s), JSON.stringify(r));
	}
	assert.equal(({} as { x?: number }).x, undefined);
});

test('resposta sem fim: para de ler cedo, e o erro é claro', async () => {
	let lido = 0;
	const semFim = () =>
		new Response(
			new ReadableStream({
				pull(c) {
					lido += 1 << 20;
					c.enqueue(new Uint8Array(1 << 20).fill(32));
				},
			}),
		);
	await assert.rejects(
		conferirEmail('a@b.com', async () => semFim()),
		/grande demais/,
	);
	await assert.rejects(
		vezesVazada('x', async () => semFim()),
		/grande demais/,
	);
	const p = criarProcuraDeVersao({ atual: '0.7.0', ligada: () => true, aoAchar() {}, buscar: async () => semFim() });
	await assert.rejects(p.procurar(true), /grande demais/);
	assert.ok(lido < 40 << 20, `leu ${lido >> 20} MB`);
	assert.equal((await lerBytes(new Response('oi'))).toString(), 'oi');
	assert.equal((await lerBytes(new Response(null))).length, 0);
});

test('versão nova: o endereço da página nunca vem da resposta', () => {
	const v = escolherVersao(
		[{ tag_name: 'v9.9.9', html_url: 'https://mau.com', body: '<img src=x onerror=alert(1)>', assets: [] }],
		'0.7.0',
	)!;
	assert.equal(paginaDaVersao(v), 'https://github.com/lucasrennok/pc-cleaner/releases/tag/v9.9.9');
});

test('endereços: só https, Configurações do Windows e a página do roteador, sem nada de comando', async () => {
	const abertos: string[] = [];
	const abrir = async (u: string) => void abertos.push(u);
	const site = criarAbridor({ administrador: true, abrir, peloExplorador: abrir });
	for (const u of [
		'file:///C:/Windows/System32/calc.exe',
		'javascript:alert(1)',
		'http://mau.com/',
		'\\\\mau.com\\x',
		'C:\\Windows\\System32\\calc.exe',
		'https://a.com/" & calc',
		'https://a.com/\ncalc',
		'https://a.com/|calc',
		' https://a.com',
		'search-ms:query=x',
		'ms-msdt:/id',
		'http://192.168.0.1/mau',
		'http://192.168.0.1@mau.com/',
		'http://8.8.8.8/',
	])
		await assert.rejects(site(u), /inválido/, u);
	assert.deepEqual(abertos, []);
	await site('https://github.com/x?a=1');
	await site('http://192.168.0.1/');
	assert.equal(abertos.length, 2);
});

test('e-mail: não leva outro endereço, parâmetro nem cabeçalho junto', async () => {
	for (const e of [
		'a@b.com&x=1',
		'a@b.com\r\nHost: x',
		'a@b',
		'../@b.com',
		'a b@c.com',
		'a@b.com?x',
		null,
		{},
		['a@b.com'],
		'a@' + 'b.'.repeat(2e5),
	])
		assert.throws(() => validarEmail(e), /válido/);
	const urls: string[] = [];
	await conferirEmail('ok+tag@b.com', async (u) => (urls.push(u), Response.json({})));
	assert.equal(urls[0], 'https://api.xposedornot.com/v1/breach-analytics?email=ok%2Btag%40b.com');
});

test('aparelhos: nome gigante, invisível ou com código fica inofensivo e não apaga os outros', async () => {
	const nome = `<img src=x onerror=alert(1)>\u202E\u0000${'A'.repeat(1e6)}`;
	let siteAberto = '';
	const a = criarAparelhos({
		roteador: async () => '192.168.0.1',
		procurar: async () => ({
			roteador: '192.168.0.1',
			vizinhos: [
				{ ip: '192.168.0.1', mac: 'AA-BB-CC-00-00-01' },
				{ ip: '192.168.0.9', mac: '__proto__' },
				{ ip: '8.8.8.8', mac: 'AA-BB-CC-00-00-03' },
				{ ip: '192.168.0.10', mac: 'constructor' },
			],
			nomes: [{ ip: '192.168.0.10', nome }],
			respondem: ['192.168.0.9', '10.0.0.1', 'http://mau.com'],
			upnp: [{ ip: '192.168.0.9', nome, modelo: nome, fabricante: nome }],
		}),
		abrirSite: async (u) => void (siteAberto = u),
		anotar() {},
		avisar() {},
		interfaces: () => ({
			wifi: [
				{
					address: '192.168.0.5',
					netmask: '255.255.255.0',
					family: 'IPv4',
					mac: '00:11:22:33:44:55',
					internal: false,
					cidr: '192.168.0.5/24',
				},
			],
		}),
	});
	const { itens } = await a.op.analisarAparelhos();
	assert.deepEqual(itens.map((i) => i.ip).sort(), ['192.168.0.1', '192.168.0.10', '192.168.0.5', '192.168.0.9']);
	for (const i of itens) {
		assert.ok(i.nome.length <= 200 && i.modelo.length <= 200 && i.fabricante.length <= 200);
		assert.doesNotMatch(i.nome + i.modelo + i.fabricante, /[\u202e\u0000]/);
	}
	assert.equal(siteAberto, '');
	assert.equal(({} as { mac?: string }).mac, undefined);
});

test('log do firewall e saída do winget hostis: rápidos e sem quebrar', () => {
	const t = Date.now();
	const linha = '2026-12-23 08:00:00 DROP TCP 203.0.113.9 192.168.0.5 1 445 0 - 0 0 0 - - - RECEIVE\n';
	lerBloqueios(linha.repeat(50_000) + 'x '.repeat(200_000) + '\n' + ' '.repeat(200_000));
	lerBloqueios('#Fields: ' + '__proto__ '.repeat(1000) + '\n' + linha);
	lerWinget('-'.repeat(200_000) + '\n' + ' '.repeat(200_000) + 'x');
	lerWinget(`Nome  Id  Versão  Disponível\n${'-'.repeat(60)}\n${'a '.repeat(100_000)}`);
	assert.ok(Date.now() - t < 4000, `levou ${Date.now() - t} ms`);
});

test('nada do que a rede manda escreve fora da pasta do app', async () => {
	const fora = escrever('vital', pc.raiz, 'fora.txt');
	await conferirEmail('a@b.com', async () =>
		Response.json({ ExposedBreaches: { breaches_details: [{ breach: '../../../fora.txt', xposed_data: 'x' }] } }),
	);
	assert.equal(fs.readFileSync(fora, 'utf8'), 'vital');
	assert.deepEqual(fs.readdirSync(pastas.dados), [path.basename('vazamentos.json')]);
});
