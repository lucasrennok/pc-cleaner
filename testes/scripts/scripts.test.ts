import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { PrivacidadeBruta } from '../../src/main/espioes.ts';
import { DEFINICOES, inverso, operacoes, paraLer, type EstadoWindows } from '../../src/main/ajustes.ts';

// Roda os scripts de verdade contra um Windows de mentira. Precisa do PowerShell 7 (pwsh), que funciona no Linux.

const PWSH = process.env.PWSH ?? 'pwsh';
const temPwsh = spawnSync(PWSH, ['-NoProfile', '-Command', 'exit 0']).status === 0;
const pular = temPwsh ? {} : { skip: 'precisa do pwsh' };
const raiz = path.resolve(import.meta.dirname, '../..');
const falso = path.join(import.meta.dirname, 'windows-falso.ps1');
const arquivoScript = (nome: string) => path.join(raiz, 'src/ps', `${nome}.ps1`);
let pasta: string;
before(() => {
	pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-ps-'));
	const sistema = path.join(pasta, 'Windows', 'System32');
	fs.mkdirSync(sistema, { recursive: true });
	fs.writeFileSync(path.join(sistema, 'powercfg.exe'), '#!/bin/sh\necho "GUID: 381b4222-f694-41f0-9685-ff5bb260df2e"\n', { mode: 0o755 });
});
after(() => fs.rmSync(pasta, { recursive: true, force: true }));

interface Mundo {
	registro: Record<string, Record<string, unknown>>;
	servicos: Record<string, { inicio: string; rodando: boolean }>;
	regras: Record<string, { DisplayName: string; alvo?: string; Enabled?: string }>;
	clevo: Record<string, unknown>;
	cim?: Record<string, Record<string, unknown>[]>;
	feitos: string[];
	semAdmin?: boolean;
}
function rodar<T>(nome: string, entrada: unknown, mundo: Partial<Mundo> = {}): { r: T; w: Mundo } {
	const a = (n: string) => path.join(pasta, n);
	fs.writeFileSync(a('e.json'), JSON.stringify(entrada));
	fs.writeFileSync(a('m.json'), JSON.stringify(mundo));
	const p = spawnSync(
		PWSH,
		[
			'-NoProfile',
			'-File',
			falso,
			'-Script',
			arquivoScript(nome),
			'-Entrada',
			a('e.json'),
			'-Saida',
			a('s.json'),
			'-Estado',
			a('w.json'),
			'-Inicial',
			a('m.json'),
		],
		{ encoding: 'utf8' },
	);
	assert.equal(p.status, 0, p.stderr);
	return { r: JSON.parse(fs.readFileSync(a('s.json'), 'utf8')) as T, w: JSON.parse(fs.readFileSync(a('w.json'), 'utf8')) as Mundo };
}
type Resposta = { ok: boolean; erro: string | null; dados?: unknown }[];

test('todos os scripts têm sintaxe válida, só ASCII e nenhum comando montado com texto', pular, () => {
	const nomes = fs.readdirSync(path.join(raiz, 'src/ps'));
	for (const n of nomes) assert.doesNotMatch(fs.readFileSync(path.join(raiz, 'src/ps', n), 'utf8'), /[^\x00-\x7F]/, n);
	const analise = `
		$ruins = @()
		foreach ($f in [IO.Directory]::GetFiles('${path.join(raiz, 'src/ps')}', '*.ps1')) {
			$erros = $null
			$arvore = [Management.Automation.Language.Parser]::ParseFile($f, [ref]$null, [ref]$erros)
			foreach ($e in $erros) { $ruins += "$f $($e.Message)" }
			$comandos = $arvore.FindAll({ $args[0] -is [Management.Automation.Language.CommandAst] }, $true)
			foreach ($c in $comandos) { if ($c.GetCommandName() -match '^(iex|Invoke-Expression|Invoke-WebRequest|iwr|curl|Invoke-RestMethod|Invoke-Command|cmd|cmd\\.exe|powershell|pwsh)$') { $ruins += "$f usa $($c.GetCommandName())" } }
			$membros = $arvore.FindAll({ $args[0] -is [Management.Automation.Language.InvokeMemberExpressionAst] }, $true)
			foreach ($m in $membros) { if ("$($m.Member)" -match 'InvokeScript|NewScriptBlock|DownloadString|DownloadFile') { $ruins += "$f chama $($m.Member)" } }
		}
		$ruins -join [Environment]::NewLine`;
	assert.equal(spawnSync(PWSH, ['-NoProfile', '-Command', analise], { encoding: 'utf8' }).stdout.trim(), '');
});

test('ajustes: aplicar e voltar deixa o Windows exatamente como estava', pular, () => {
	const antes: Partial<Mundo> = {
		registro: {
			'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR': { AppCaptureEnabled: 1 },
			'HKCU:\\System\\GameConfigStore': { GameDVR_Enabled: 1 },
			'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers': { HwSchMode: 1 },
		},
		servicos: {
			DiagTrack: { inicio: 'Automatic', rodando: true },
			WSearch: { inicio: 'Automatic', rodando: false },
			WinDefend: { inicio: 'Automatic', rodando: true },
		},
	};
	const { r: lido } = rodar<EstadoWindows>('ajustes', { acao: 'ler', ...paraLer }, antes);
	const aplicaveis = DEFINICOES.filter(
		(d) => !d.plano && !d.soNoJogo && (!d.servico || lido.servicos.find((s) => s.nome === d.servico)?.estado),
	);
	const ops = aplicaveis.flatMap((d) => operacoes(d, lido, true));
	const volta = inverso(ops, lido);
	const meio = rodar<Resposta>('ajustes', { acao: 'aplicar', ops }, antes);
	assert.ok(
		meio.r.every((x) => x.ok),
		JSON.stringify(meio.r),
	);
	assert.deepEqual(meio.w.servicos.DiagTrack, { inicio: 'Disabled', rodando: false });
	assert.deepEqual(meio.w.servicos.WinDefend, antes.servicos!.WinDefend);
	const fim = rodar<Resposta>('ajustes', { acao: 'aplicar', ops: volta }, meio.w);
	assert.ok(fim.r.every((x) => x.ok));
	assert.deepEqual(fim.w.servicos, antes.servicos);
	for (const [c, v] of Object.entries(antes.registro!)) assert.deepEqual(fim.w.registro[c], v, c);
	// Uma chave que o app criou pode sobrar, mas vazia.
	for (const [c, v] of Object.entries(fim.w.registro)) if (!antes.registro![c]) assert.deepEqual(v, {}, c);
});

test('ajustes: sem permissão devolve o erro e segue para o próximo', pular, () => {
	const gpu = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers';
	const tema = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
	const { r } = rodar<Resposta>(
		'ajustes',
		{
			acao: 'aplicar',
			ops: [
				{ tipo: 'valor', chave: gpu, nome: 'HwSchMode', valor: 2 },
				{ tipo: 'valor', chave: tema, nome: 'EnableTransparency', valor: 0 },
			],
		},
		{ semAdmin: true, registro: { [gpu]: {}, [tema]: {} } },
	);
	assert.deepEqual(
		r.map((x) => x.ok),
		[false, true],
	);
	assert.equal(r[0]!.erro, 'Acesso negado');
});

test('firewall: só apaga regras do app, e a blindagem liga e desliga', pular, () => {
	const regras = {
		'PCCleaner-1': { DisplayName: 'x' },
		'Windows-1': { DisplayName: 'y' },
		'PCCleaner-tmp-1': { DisplayName: 'PC Cleaner: IP 203.0.113.9 bloqueado' },
		'PCCleaner-tmp-2': { DisplayName: 'PC Cleaner: IP 203.0.113.99 bloqueado' },
	};
	const { r, w } = rodar<Resposta>(
		'firewall-aplicar',
		[
			{ acao: 'apagar', nome: 'Windows-1' },
			{ acao: 'apagar', nome: 'PCCleaner-1' },
			{ acao: 'liberarTemporarios', ip: '203.0.113.9' },
			{ acao: 'bloquearIp', ip: '198.51.100.7' },
			{ acao: 'bloquearIp', ip: '1.1.1.1; Remove-Item C:' },
			{ acao: 'blindar', ligar: true },
			{ acao: 'blindar', ligar: false },
			{ acao: 'formatar' },
		],
		{ regras },
	);
	assert.deepEqual(
		r.map((x) => x.ok),
		[false, true, true, true, false, true, true, false],
	);
	assert.ok(w.regras['Windows-1']);
	assert.ok(!w.regras['PCCleaner-1'] && !w.regras['PCCleaner-tmp-1'] && w.regras['PCCleaner-tmp-2']);
	assert.equal(Object.values(w.regras).filter((x) => x.alvo === '198.51.100.7').length, 2);
	assert.deepEqual(w.feitos, [
		'perfil Enabled=True AllowInboundRules=False LogBlocked=',
		'perfil Enabled=True AllowInboundRules=True LogBlocked=',
	]);
});

test('firewall: deixa a regra só na rede privada, muda uma rede e libera um endereço', pular, () => {
	const regras = {
		AnyDesk: { DisplayName: 'AnyDesk' },
		'PCCleaner-1': { DisplayName: 'PC Cleaner: IP 203.0.113.9 bloqueado' },
		'PCCleaner-tmp-2': { DisplayName: 'PC Cleaner: IP 203.0.113.9 bloqueado' },
		'PCCleaner-3': { DisplayName: 'PC Cleaner: IP 203.0.113.99 bloqueado' },
	};
	const { r, w } = rodar<Resposta>(
		'firewall-aplicar',
		[
			{ acao: 'privada', nome: 'AnyDesk' },
			{ acao: 'privada', nome: 'NaoExiste' },
			{ acao: 'perfil', perfil: 'Public', ligar: true },
			{ acao: 'perfil', perfil: 'All', ligar: false },
			{ acao: 'liberarIp', ip: '203.0.113.9' },
		],
		{ regras },
	);
	assert.deepEqual(
		r.map((x) => x.ok),
		[true, false, true, false, true],
	);
	assert.equal((w.regras.AnyDesk as unknown as { Profile: string }).Profile, 'Domain, Private');
	assert.deepEqual(Object.keys(w.regras).sort(), ['AnyDesk', 'PCCleaner-3']);
	assert.deepEqual(w.feitos, ['perfil Public Enabled=True AllowInboundRules= LogBlocked=']);
});

test('privacidade: lê a câmera, o que se prende ao teclado e nunca devolve a linha de comando', pular, () => {
	const camera = 'Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\webcam';
	const { r } = rodar<PrivacidadeBruta>('privacidade', null, {
		registro: {
			[`HKCU:\\${camera}\\NonPackaged`]: {},
			[`HKCU:\\${camera}\\NonPackaged\\C:#Apps#Zoom.exe`]: { LastUsedTimeStart: 133_800_000_000_000_000, LastUsedTimeStop: 0 },
			[`HKCU:\\${camera}\\Loja.App_abc`]: { LastUsedTimeStart: 133_800_000_000_000_000, LastUsedTimeStop: 133_800_000_600_000_000 },
			'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e96b-e325-11ce-bfc1-08002be10318}': { UpperFilters: ['kbdclass', 'espiao'] },
			'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\espiao': { ImagePath: 'C:\\Drivers\\espiao.sys' },
			'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon': {
				Shell: 'explorer.exe',
				Userinit: 'C:\\Windows\\system32\\userinit.exe,',
			},
		},
		cim: {
			Win32_Process: [
				{ ProcessId: 7, Name: 'x.exe', ExecutablePath: 'C:\\x.exe', CommandLine: 'x.exe -o stratum+tcp://pool:3333 -u CARTEIRA-SECRETA' },
				{ ProcessId: 8, Name: 'y.exe', ExecutablePath: 'C:\\y.exe', CommandLine: 'y.exe --senha=123' },
			],
		},
	});
	assert.deepEqual(r.usos.map((u) => [u.programa, u.emUso]).sort(), [
		['C:\\Apps\\Zoom.exe', true],
		['Loja.App_abc', false],
	]);
	assert.deepEqual(
		r.filtros.map((f) => [f.nome, f.caminho]),
		[['espiao', 'C:\\Drivers\\espiao.sys']],
	);
	assert.deepEqual(
		r.processos.map((p) => [p.pid, p.minera]),
		[
			[7, true],
			[8, false],
		],
	);
	assert.doesNotMatch(JSON.stringify(r), /CARTEIRA|senha=/);
});

const UNINSTALL = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
test('registro: recusa chaves fora da lista e backups adulterados', pular, () => {
	const { r, w } = rodar<Resposta>(
		'registro-aplicar',
		{
			acao: 'remover',
			itens: [
				{ tipo: 'desinstalador', chave: 'HKLM:\\SAM\\Contas', nome: 'x' },
				{ tipo: 'inicializacao', chave: 'HKLM:\\Outra', nome: 'x' },
				{ tipo: 'path', chave: 'HKXX', nome: 'x' },
			],
		},
		{ registro: { 'HKLM:\\SAM\\Contas': { UninstallString: 'C:\\x.exe' } } },
	);
	assert.ok(r.every((x) => !x.ok && x.erro === 'Chave invalida'));
	assert.ok(w.registro['HKLM:\\SAM\\Contas']);

	const reg = (...chaves: string[]) => ({
		tipo: 'chave',
		reg: `Windows Registry Editor Version 5.00\r\n\r\n${chaves.map((c) => `[${c}]\r\n"A"="B"\r\n`).join('\r\n')}`,
	});
	const boa = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Editor';
	const devolver = rodar<Resposta>('registro-aplicar', {
		acao: 'devolver',
		itens: [
			reg(boa),
			reg(boa, 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'),
			reg(`-${boa}`),
			{ tipo: 'chave', reg: '' },
			{ tipo: 'valor', chave: 'HKLM:\\Outra', nome: 'x', valor: 'y', formato: 'String' },
		],
	});
	assert.deepEqual(
		devolver.r.map((x) => x.ok),
		[true, false, false, false, false],
	);
	assert.deepEqual(devolver.w.feitos, ['reg import']);
	assert.ok(UNINSTALL);
});

function conversar(clevo: Record<string, unknown>) {
	const estado = path.join(pasta, `clevo-${Math.random()}.json`);
	const inicial = `${estado}.inicial`;
	fs.writeFileSync(inicial, JSON.stringify({ clevo }));
	const p = spawn(PWSH, ['-NoProfile', '-File', falso, '-Script', arquivoScript('sensores'), '-Estado', estado, '-Inicial', inicial]);
	const linhas: string[] = [];
	let resto = '';
	let chegou = () => {};
	p.stdout.on('data', (d: Buffer) => {
		const partes = (resto + d.toString()).split('\n');
		resto = partes.pop()!;
		linhas.push(...partes.filter((l) => l.startsWith('{')));
		chegou();
	});
	return {
		async pedir(x: unknown) {
			p.stdin.write(JSON.stringify(x) + '\n');
			while (!linhas.length) await new Promise<void>((ok) => (chegou = ok));
			return JSON.parse(linhas.shift()!) as {
				dialeto: string | null;
				erro: string | null;
				ventoinhas: { porcento: number; rpm: number }[];
				temperaturas: { clevo: number };
				placa: { temp: number } | null;
				controle: string | null;
				fontes: Record<string, string>;
			};
		},
		async sair(matar = false) {
			if (matar) p.stdin.destroy();
			else p.stdin.end();
			await new Promise((ok) => p.on('close', ok));
			const w = JSON.parse(fs.readFileSync(estado, 'utf8')) as Mundo;
			return { ...w.clevo, feitos: w.feitos } as Record<string, unknown> & { feitos: string[] };
		},
	};
}

for (const tipo of ['raw', 'g5'] as const)
	test(`ventoinha ${tipo}: descobre o dialeto, obedece e devolve ao sair`, pular, async () => {
		const c = conversar({ tipo });
		const l = await c.pedir({ ventoinha: null });
		assert.equal(l.dialeto, tipo);
		assert.equal(l.temperaturas.clevo, 61);
		assert.ok(Math.abs(l.ventoinhas[0]!.porcento - 40) <= 1 && Math.abs(l.ventoinhas[0]!.rpm - 2000) < 40, JSON.stringify(l.ventoinhas));
		assert.ok(Math.abs((await c.pedir({ ventoinha: 100 })).ventoinhas[0]!.porcento - 100) <= 1);
		// Um pedido perigoso é corrigido também aqui, e não só no app.
		assert.ok((await c.pedir({ ventoinha: 0 })).ventoinhas[0]!.porcento >= 29);
		const fim = await c.sair(true);
		assert.equal(fim.manual, false);
		assert.equal(fim.porcento, 40);
	});

test('ventoinha: sem saber o dialeto, só lê', pular, async () => {
	const c = conversar({ tipo: 'g5', parado: true });
	assert.equal((await c.pedir({ ventoinha: null })).dialeto, null);
	assert.match((await c.pedir({ ventoinha: 80 })).erro!, /Ainda nao sei/);
	const fim = await c.sair();
	assert.equal(fim.manual, false);
});

test('ventoinha: trocar de dialeto devolve o controle nos dois', pular, async () => {
	const c = conversar({ tipo: 'g5' });
	await c.pedir({ ventoinha: null });
	await c.pedir({ ventoinha: 70 });
	await c.pedir({ ventoinha: null, dialeto: 'raw' });
	await c.pedir({ ventoinha: null, dialeto: 'g5' });
	assert.equal((await c.sair()).manual, false);
});

test('ventoinha: se o app para de responder, devolve em 15 segundos', pular, async () => {
	const c = conversar({ tipo: 'raw' });
	await c.pedir({ ventoinha: null });
	await c.pedir({ ventoinha: 100 });
	await new Promise((ok) => setTimeout(ok, 17_000));
	const l = await c.pedir({ ventoinha: null });
	assert.ok(Math.abs(l.ventoinhas[0]!.porcento - 40) <= 1);
	await c.sair();
});

test('Control Center 3: lê processador e placa, repete o comando e devolve ao sair', pular, async () => {
	const c = conversar({ tipo: 'dchu' });
	const l = await c.pedir({ ventoinha: null });
	assert.equal(l.controle, 'clevo');
	assert.equal(l.fontes.dchu, 'ok');
	assert.equal(l.temperaturas.clevo, 61);
	assert.equal(l.placa?.temp, 55);
	assert.equal(l.ventoinhas[0]!.porcento, 40);
	assert.equal((await c.pedir({ ventoinha: 80 })).ventoinhas[0]!.porcento, 80);
	await new Promise((ok) => setTimeout(ok, 1800));
	const fim = await c.sair(true);
	const manual = fim.feitos.filter((f) => f.startsWith('104:'));
	assert.ok(manual.length >= 3, `repetiu ${manual.length} vezes`);
	assert.ok(manual.every((f) => f === `104:${204 + 204 * 256 + 204 * 65536}`));
	assert.equal(fim.feitos.at(-1), '105:15');
	assert.equal(fim.manual, false);
});

test('Control Center 3: sem assinatura válida ou depois de quedas, a biblioteca não é usada', pular, async () => {
	const c = conversar({ tipo: 'dchu', semAssinatura: true });
	const l = await c.pedir({ ventoinha: null });
	assert.equal(l.fontes.dchu, 'assinatura');
	assert.equal(l.controle, null);
	await c.sair();
	const d = conversar({ tipo: 'dchu' });
	assert.equal((await d.pedir({ ventoinha: null, semNotebook: true })).fontes.dchu, 'desligado');
	assert.deepEqual((await d.sair()).feitos, []);
});
