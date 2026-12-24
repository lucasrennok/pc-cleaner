import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { DEFINICOES, definicao, inverso, operacoes, paraLer, type EstadoWindows } from '../../src/main/ajustes.ts';
import { criarOficina, fecharOficina, firmarPastas } from '../../src/main/ambiente.ts';
import { pastas } from '../../src/main/caminhos.ts';
import { limitarProcessador } from '../../src/main/energia.ts';
import { powershell, processosAbertos, rodar, script } from '../../src/main/executar.ts';
import { caminhoDoWinget } from '../../src/main/winget.ts';
import { montarFicha, type HardwareBruto } from '../../src/main/ficha.ts';

// Roda os scripts em um Windows de verdade, com o PowerShell 5.1. Muda o firewall e o registro, então só funciona
// na máquina descartável do GitHub, que é apagada no fim. No seu PC ele se recusa, de propósito.

const descartavel =
	process.platform === 'win32' && process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted';
const opcoes = descartavel ? { timeout: 180_000 } : { skip: 'só roda na máquina descartável do GitHub' };
let pasta: string;
before(() => {
	pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-windows-'));
	pastas.dados = pasta;
	pastas.scripts = path.resolve(import.meta.dirname, '../../src/ps');
});
after(() => fs.rmSync(pasta, { recursive: true, force: true }));

test('cada script de leitura responde no formato que o app espera', opcoes, async (t) => {
	const formatos: Record<string, string[]> = {
		programas: ['programas', 'loja', 'usos'],
		rede: ['cortes', 'roteador', 'adaptador', 'dns', 'blindado', 'conexoes'],
		'firewall-ler': ['regras', 'perfis', 'outros'],
		seguranca: ['windows', 'firewallDesligado', 'hosts', 'portas'],
		retrato: ['programas', 'inicializacao', 'servicos', 'tarefas', 'defesas', 'portas', 'datas'],
		hardware: ['pc', 'placaMae', 'bios', 'windows', 'processadores', 'pentes', 'videos', 'telas', 'discos'],
		drivers: ['drivers', 'problemas', 'novos', 'reclamacoes', 'falhas'],
		privacidade: [
			'usos',
			'processos',
			'programas',
			'filtros',
			'ganchos',
			'senhasDoWindows',
			'login',
			'conexoes',
			'capturas',
			'scripts',
			'injetadas',
		],
		vigiados: ['drivers', 'assinaturas', 'secureBoot', 'modoDeTeste'],
		estabilidade: ['abertos', 'memoriaVirtual', 'discos'],
		aparelhos: ['roteador', 'vizinhos', 'nomes', 'respondem', 'upnp'],
		'ponto-restauracao': ['situacao', 'erro'],
		usb: ['aparelhos', 'discos', 'desligados'],
		problemas: ['secureBoot', 'certificados', 'drivers', 'clevo'],
	};
	for (const [nome, campos] of Object.entries(formatos))
		await t.test(nome, async () => {
			const r = await script<Record<string, unknown>>(nome);
			for (const c of campos) assert.ok(c in r, `${nome} não devolveu ${c}: ${JSON.stringify(r).slice(0, 300)}`);
		});
	for (const nome of ['inicializacao', 'registro-ler', 'uso', 'discos', 'saude-discos'])
		await t.test(nome, async () => assert.ok(Array.isArray([await script(nome)].flat())));
	assert.ok((await processosAbertos()).has('explorer.exe') || (await processosAbertos()).size > 5);
	assert.ok(montarFicha(await script<HardwareBruto>('hardware')).grupos.length >= 3);
	const { defesas, servicos } = await script<{ defesas: string[]; servicos: string[] }>('retrato');
	assert.ok(!servicos.some((s) => /^(LSM|NetSetupSvc)$/.test(s)), servicos.join('\n'));
	assert.ok(
		defesas.some((d) => /^Firewall .+: (ligado|desligado)$/.test(d)) && defesas.some((d) => d.startsWith('Proxy: ')),
		defesas.join('\n'),
	);
});

test('como administrador: pasta protegida, selo dos backups e o winget original', opcoes, async (t) => {
	const antes = pastas.windows;
	firmarPastas();
	assert.equal(pastas.windows.toLowerCase(), antes.toLowerCase());
	const oficina = await criarOficina(rodar);
	const acl = (await rodar(path.join(pastas.windows, 'System32', 'icacls.exe'), [oficina])).saida;
	assert.doesNotMatch(acl, /\\Users:|Everyone|Authenticated Users|\(I\)/, acl);
	assert.match(acl, /Administrators:.*\(F\)/, acl);
	const a = await script<{ selo: string }>('selo');
	assert.equal(Buffer.from(a.selo, 'base64').length, 32);
	assert.deepEqual(await script('selo'), a);
	fecharOficina();
	assert.equal(fs.existsSync(oficina), false);
	let winget = '';
	try {
		winget = caminhoDoWinget(true);
	} catch {
		t.diagnostic('esta máquina não tem o winget');
	}
	if (winget) assert.match((await rodar(winget, ['--version'])).saida, /^v\d/);
});

const ler = () => script<EstadoWindows>('ajustes', { acao: 'ler', ...paraLer });
test('ajustes: aplicar e voltar deixa o registro e os serviços iguais', opcoes, async () => {
	const antes = await ler();
	const lista = DEFINICOES.filter(
		(d) => !d.plano && !d.soSeExiste && !d.soNoJogo && (!d.servico || antes.servicos.some((s) => s.nome === d.servico && s.estado)),
	);
	const ops = lista.flatMap((d) => operacoes(d, antes, true));
	const aplicar = async (o: typeof ops) => {
		const r = await script<{ ok: boolean; erro: string | null }[]>('ajustes', { acao: 'aplicar', ops: o });
		assert.ok(
			r.every((x) => x.ok),
			JSON.stringify(r),
		);
	};
	await aplicar(ops);
	const meio = await ler();
	assert.equal(meio.valores.find((v) => v.nome === 'AppCaptureEnabled')!.valor, 0);
	await aplicar(inverso(ops, antes));
	assert.deepEqual((await ler()).valores, antes.valores);
	assert.ok(definicao('gravacao'));
});

test('firewall: bloqueia um endereço, blinda e desfaz tudo', opcoes, async () => {
	const fazer = async (acoes: unknown[]) => {
		const r = await script<{ ok: boolean; erro: string | null }[]>('firewall-aplicar', acoes);
		assert.ok(
			r.every((x) => x.ok),
			JSON.stringify(r),
		);
	};
	const doApp = async () =>
		(await script<{ regras: { nome: string }[] }>('firewall-ler')).regras.filter((r) => r.nome.startsWith('PCCleaner-')).length;
	const blindado = async () => (await script<{ blindado: boolean }>('rede')).blindado;
	await fazer([
		{ acao: 'bloquearIp', ip: '203.0.113.9', temporario: true },
		{ acao: 'blindar', ligar: true },
	]);
	assert.equal(await doApp(), 2);
	assert.equal(await blindado(), true);
	await fazer([{ acao: 'liberarTemporarios' }, { acao: 'blindar', ligar: false }]);
	assert.equal(await doApp(), 0);
	assert.equal(await blindado(), false);
});

test('nome com * ou [ ] só mexe no item certo', opcoes, async () => {
	const ps = async (c: string) => (await rodar(powershell(), ['-NoProfile', '-NonInteractive', '-Command', c])).saida.trim();
	const RUN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
	// Uma conta recém-criada, como a do GitHub, ainda não tem esta chave.
	await ps(`if (-not (Test-Path -LiteralPath '${RUN}')) { New-Item -Path '${RUN}' -Force | Out-Null }
		foreach ($n in 'PCT*', 'PCT [a]', 'PCT a') { New-ItemProperty -LiteralPath '${RUN}' -Name $n -Value 'x' | Out-Null }
		foreach ($n in 'PCCleaner-t [a]', 'PCCleaner-t a') { New-NetFirewallRule -Name $n -DisplayName 'teste' -Direction Inbound -Action Block | Out-Null }`);
	const itens = ['PCT*', 'PCT [a]'].map((nome) => ({ tipo: 'inicializacao', chave: RUN, nome, forcar: true }));
	const r = await script<{ ok: boolean; erro: string | null }[]>('registro-aplicar', { acao: 'remover', itens });
	const f = await script<{ ok: boolean; erro: string | null }[]>('firewall-aplicar', [
		{ acao: 'desligar', nome: 'PCCleaner-t [a]' },
		{ acao: 'apagar', nome: 'PCCleaner-t [a]' },
		{ acao: 'apagar', nome: 'PCCleaner-*' },
	]);
	assert.deepEqual([[...r, ...f].map((x) => x.ok)], [[true, true, true, true, false]], JSON.stringify([r, f]));
	assert.equal(await ps(`(Get-Item '${RUN}').GetValueNames() | Where-Object { $_ -like 'PCT*' }`), 'PCT a');
	assert.equal(await ps(`Get-NetFirewallRule -Name 'PCCleaner-t*' | ForEach-Object { $_.Name }`), 'PCCleaner-t a');
	await ps(`Remove-ItemProperty -LiteralPath '${RUN}' -Name 'PCT a'; Remove-NetFirewallRule -Name 'PCCleaner-t a'`);
});

test('limite do processador: aplica e devolve', opcoes, async () => {
	await limitarProcessador(80);
	assert.ok(fs.existsSync(path.join(pasta, 'energia-antes.json')));
	await limitarProcessador(null);
	assert.ok(!fs.existsSync(path.join(pasta, 'energia-antes.json')));
});

test('sensores: sem a peça, responde sem quebrar', opcoes, async () => {
	const { conversar } = await import('../../src/main/conversa.ts');
	const c = conversar('sensores');
	const r = (await c.pedir({ ventoinha: null, tetoClock: null })) as { temperaturas: unknown; controle: unknown };
	assert.ok(r.temperaturas);
	assert.equal(r.controle, null);
	await c.fechar();
});
