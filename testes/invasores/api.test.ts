import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { CONFIG_PADRAO } from '../../src/compartilhado/tipos.ts';
import { criarAparelhos } from '../../src/main/aparelhos.ts';
import { criarArquivosVigiados } from '../../src/main/arquivos-vigiados.ts';
import { pastas } from '../../src/main/caminhos.ts';
import { gravarConfig, lerConfig } from '../../src/main/config.ts';
import { criarDesempenho } from '../../src/main/operacoes-desempenho.ts';
import { criarProtecao } from '../../src/main/operacoes-protecao.ts';
import { criarOperacoes } from '../../src/main/operacoes.ts';
import { usarSelo } from '../../src/main/selo.ts';
import { criarCofre } from '../../src/main/cofre.ts';
import { criarUsb } from '../../src/main/usb.ts';
import { criarTravas } from '../../src/main/travas.ts';
import { escrever, pcFalso } from '../apoio.ts';

// Invasor 3, quem tomou a tela. Se um defeito do Chromium desse a ele a janela do app, sobraria chamar as operações com o que
// quisesse. Aqui ele manda lixo para todas, com o app como administrador, e nada pode sair do lugar.

let pc: ReturnType<typeof pcFalso>;
const buscar = globalThis.fetch;
beforeEach(() => (pc = pcFalso()));
afterEach(() => {
	usarSelo(null, false);
	globalThis.fetch = buscar;
	pc.desfazer();
});

const circular: Record<string, unknown> = {};
circular.eu = circular;
const MAUS: unknown[] = [
	undefined,
	null,
	'',
	0,
	-1,
	NaN,
	1e308,
	true,
	[],
	{},
	[null],
	[{}],
	['__proto__'],
	'__proto__',
	'constructor',
	'../../../../fora.txt',
	'C:\\Windows\\System32\\calc.exe',
	'" & calc & "',
	"'; calc; '",
	'$(calc)`calc`',
	'HKLM:\\SOFTWARE',
	'--id=x',
	'\u202E\u0000',
	'<script>alert(1)</script>',
	'20261223-080000-abcdef',
	'20261223-080000-abcdef/../../..',
	'A'.repeat(100_000),
	JSON.parse('{"__proto__":{"sujou":1},"id":"x","nome":"x"}'),
	{ length: 1e9 },
	circular,
];
/** Retrato de tudo que não é do app: nomes e conteúdo. */
function retrato(raiz: string): string[] {
	return fs
		.readdirSync(raiz, { recursive: true, withFileTypes: true })
		.map((d) => ({ p: path.join(d.parentPath, d.name), arquivo: d.isFile() }))
		.filter(({ p }) => !p.startsWith(pastas.dados) && !p.includes('pedidos'))
		.map(({ p, arquivo }) => (arquivo ? `${p}=${fs.readFileSync(p, 'utf8')}` : p))
		.sort();
}

test(
	'lixo em todas as operações, como administrador: nada sai do lugar e nada vira comando',
	process.platform === 'win32' ? { skip: 'usa um PowerShell de mentira' } : { timeout: 110_000 },
	async () => {
		const pedidos = path.join(pc.raiz, 'pedidos');
		fs.mkdirSync(pedidos);
		const falso = (nome: string, resposta: string) => {
			const p = escrever(
				`#!${process.execPath}\nlet e = ''; process.stdin.on('data', (d) => (e += d)).on('end', () => {
require('fs').appendFileSync(${JSON.stringify(path.join(pedidos, 'lista'))}, JSON.stringify([${JSON.stringify(nome)}, process.argv.slice(2), e]) + '\\n');
process.stdout.write(${resposta}); });`,
				nome,
			);
			fs.chmodSync(p, 0o755);
		};
		const s32 = path.join(pastas.windows, 'System32');
		falso(path.join(s32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), `'<<PCC:' + Buffer.from('{}').toString('base64') + '>>'`);
		for (const n of ['ping.exe', 'netstat.exe', 'cmd.exe', 'tasklist.exe', 'icacls.exe', 'sfc.exe', 'Dism.exe'])
			falso(path.join(s32, n), `''`);
		escrever('vital', pc.raiz, 'fora.txt');
		escrever('meu', pastas.casa, 'Documents', 'tcc.docx');
		pastas.scripts = path.resolve(import.meta.dirname, '../../src/ps');
		usarSelo(Buffer.alloc(32, 1), true);

		const sites: string[] = [];
		const abrirSite = async (u: string) => void sites.push(u);
		const saidas: string[] = [];
		globalThis.fetch = async (u) => (saidas.push(u instanceof Request ? u.url : u.toString()), Response.json({}));
		const { exclusivo } = criarTravas();
		const base = { administrador: true, avisar() {}, exclusivo };
		const o = criarOperacoes(base);
		const protecao = criarProtecao({ ...base, analises: o.analises, abrirSite });
		const desempenho = criarDesempenho({
			...base,
			config: lerConfig,
			abrirSite,
			escolherPrograma: async () => null,
			notificar() {},
			anotar() {},
			analises: o.analises,
			pontoDeRestauracao: async () => [],
		});
		const vigiados = criarArquivosVigiados({
			ler: async () => ({}) as never,
			antivirus: async () => [],
			abrirSite,
			escolherArquivo: async () => null,
			anotar() {},
			avisar() {},
		});
		const aparelhos = criarAparelhos({
			roteador: async () => '',
			procurar: async () => ({}) as never,
			abrirSite,
			anotar() {},
			avisar() {},
		});
		const travados: string[] = [];
		const usb = criarUsb({
			administrador: true,
			ler: async () => ({ aparelhos: MAUS, discos: MAUS, desligados: MAUS }) as never,
			travar: async (d) => (travados.push(d), { ok: true, erro: null }),
			vigiando: () => true,
			querTravar: () => true,
			anotar() {},
		});
		const cofre = criarCofre(() => 5, undefined, { N: 2 ** 15, r: 8, p: 1 });
		await cofre.confirmar(cofre.criar().slice(-5));
		const codigos = {
			codigos: async (id: never) => cofre.codigos(id),
			salvarCodigos: async (id: never, texto: never) => cofre.salvarCodigos(id, texto),
			riscarCodigo: async (id: never, i: never, sim: never) => cofre.riscarCodigo(id, i, sim),
		};
		const api = { ...o.op, ...usb.op, ...codigos, ...protecao.op, ...desempenho.op, ...vigiados.op, ...aparelhos.op } as unknown as Record<
			string,
			(...a: unknown[]) => Promise<unknown>
		>;
		// Demoram de propósito, e não recebem nada da tela.
		const LENTAS = new Set(['conferirIsca', 'medirRede', 'analisarRede']);
		const antes = retrato(pc.raiz);
		const aceitas: string[] = [];
		for (const [nome, f] of Object.entries(api)) {
			if (LENTAS.has(nome) || !f.length) continue;
			await Promise.all(
				MAUS.map(async (m, i) => {
					try {
						await f(m, MAUS[(i * 7 + 3) % MAUS.length], MAUS[(i * 11 + 5) % MAUS.length]);
						aceitas.push(nome);
					} catch (e) {
						// Recusar é o certo. Só não pode vazar um caminho de dentro nem estourar a pilha.
						assert.ok(e instanceof Error, nome);
						assert.doesNotMatch(e.message, /Maximum call stack|out of memory/, nome);
					}
				}),
			);
		}
		assert.deepEqual(retrato(pc.raiz), antes);
		assert.equal(({} as { sujou?: number }).sujou, undefined);
		assert.deepEqual(travados, []);
		for (const s of sites) assert.match(s, /^(https:\/\/[a-z0-9.-]+\/|ms-settings:[a-z-]+$)/, s.slice(0, 200));
		const chamados = (fs.existsSync(path.join(pedidos, 'lista')) ? fs.readFileSync(path.join(pedidos, 'lista'), 'utf8') : '')
			.split('\n')
			.filter(Boolean)
			.map((l) => JSON.parse(l) as [string, string[], string]);
		for (const [programa, args] of chamados)
			assert.doesNotMatch(args.join(' ').replaceAll(pc.raiz, ''), /calc|\$\(|script>|__proto__|\.\./, `${programa} ${args.join(' ')}`);
		if (process.env.VER) console.log([...new Set(aceitas)].join(' '), chamados.length, [...new Set(sites)], [...new Set(saidas)]);
	},
);

test('configurações com lixo: sempre viram valores válidos', () => {
	const chaves = Object.keys(CONFIG_PADRAO);
	for (const m of MAUS) {
		for (const k of chaves) gravarConfig({ [k]: m === circular ? 'x' : m });
		const c = lerConfig() as unknown as Record<string, unknown>;
		assert.deepEqual(Object.keys(c).sort(), [...chaves].sort());
		for (const k of chaves) {
			const padrao = (CONFIG_PADRAO as unknown as Record<string, unknown>)[k];
			assert.equal(typeof c[k], typeof padrao, `${k} com ${String(JSON.stringify(m === circular ? 0 : m)).slice(0, 40)}`);
			if (typeof c[k] === 'number') assert.ok(Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 102_400, k);
		}
		gravarConfig(CONFIG_PADRAO);
	}
});
