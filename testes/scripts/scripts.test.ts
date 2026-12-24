import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { PrivacidadeBruta } from '../../src/main/espioes.ts';
import type { AparelhosBrutos } from '../../src/main/origens.ts';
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
	fs.writeFileSync(
		path.join(sistema, 'powercfg.exe'),
		'#!/bin/sh\nif [ "$1" = /query ]; then printf "Indice AC: 0x00000002\\nIndice DC: 0x00000003\\n"; else echo "GUID: 381b4222-f694-41f0-9685-ff5bb260df2e"; fi\n',
		{ mode: 0o755 },
	);
});
// Se um teste falha no meio, o leitor dele não pode ficar aberto e prender os outros.
const leitores: ChildProcess[] = [];
after(() => {
	for (const p of leitores) p.kill('SIGKILL');
	fs.rmSync(pasta, { recursive: true, force: true });
});

interface Mundo {
	vizinhos: Record<string, unknown>[];
	placas: Record<string, unknown>[];
	discos: Record<string, unknown>[];
	particoes: Record<string, unknown>[];
	assinados: Record<string, string>;
	processos: Record<string, unknown>[];
	rotas: Record<string, unknown>[];
	registro: Record<string, Record<string, unknown>>;
	servicos: Record<string, { inicio: string; rodando: boolean }>;
	regras: Record<string, { DisplayName: string; alvo?: string; Enabled?: string }>;
	clevo: Record<string, unknown>;
	cim?: Record<string, Record<string, unknown>[]>;
	feitos: string[];
	semAdmin?: boolean;
	pontos?: string[];
	semRestauracao?: string;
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
		cim: { Win32_OptionalFeature: [{ Name: 'VirtualMachinePlatform', InstallState: 1 }] },
		placas: [{ PhysicalMediaType: 'Native 802.11' }],
	};
	const { r: lido } = rodar<EstadoWindows>('ajustes', { acao: 'ler', ...paraLer }, antes);
	assert.equal(lido.wifi, 2, 'o valor na tomada, e não o da bateria');
	assert.deepEqual(lido.recursos, [{ nome: 'VirtualMachinePlatform', ligado: true }]);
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
	assert.equal(meio.r.length, ops.length, 'uma resposta por operação, e nada no meio');
	assert.equal(meio.w.registro['HKCU:\\Control Panel\\Mouse']!.MouseSpeed, '0');
	assert.equal(meio.w.cim!.Win32_OptionalFeature![0]!.InstallState, 2);
	assert.deepEqual(meio.w.servicos.DiagTrack, { inicio: 'Disabled', rodando: false });
	assert.deepEqual(meio.w.servicos.WinDefend, antes.servicos!.WinDefend);
	const fim = rodar<Resposta>('ajustes', { acao: 'aplicar', ops: volta }, meio.w);
	assert.ok(fim.r.every((x) => x.ok));
	assert.deepEqual(fim.w.servicos, antes.servicos);
	assert.equal(fim.w.cim!.Win32_OptionalFeature![0]!.InstallState, 1);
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

function conversar(clevo: Record<string, unknown>, mais: Record<string, unknown> = {}) {
	const estado = path.join(pasta, `clevo-${Math.random()}.json`);
	const inicial = `${estado}.inicial`;
	fs.writeFileSync(inicial, JSON.stringify({ clevo, ...mais }));
	const p = spawn(PWSH, ['-NoProfile', '-File', falso, '-Script', arquivoScript('sensores'), '-Estado', estado, '-Inicial', inicial]);
	leitores.push(p);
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
				ajuste: string | null;
				pc: { fabricante: string; notebook: boolean; clevo: boolean };
			};
		},
		async sair(matar = false) {
			if (matar) p.stdin.destroy();
			else p.stdin.end();
			await new Promise((ok) => p.on('close', ok));
			const w = JSON.parse(fs.readFileSync(estado, 'utf8')) as Mundo;
			return { ...w.clevo, ...(w as unknown as { marca?: object }).marca, feitos: w.feitos } as Record<string, unknown> & {
				feitos: string[];
			};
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

const marcas = [
	['asus', 'ASUSTeK COMPUTER INC.', 'percentual', 64, 51],
	['dell', 'Alienware', 'percentual', 66, 58],
	['lenovo', 'LENOVO', 'maximo', 67, 54],
	['hp', 'HP', 'maximo', null, null],
	['acer', 'Acer', 'percentual', 63, 52],
] as const;
for (const [tipo, fabricante, ajuste, processador, placa] of marcas)
	test(`ventoinha ${tipo}: lê, acelera e devolve ao sair, mesmo se o app morrer`, pular, async () => {
		const c = conversar(
			{},
			{
				marca: { tipo },
				cim: {
					Win32_ComputerSystem: [{ Manufacturer: fabricante, Model: 'X', PCSystemType: 2 }],
					hpqBIntM: tipo === 'hp' ? [{ a: 1 }] : [],
				},
			},
		);
		const l = await c.pedir({ ventoinha: null });
		assert.deepEqual([l.controle, l.ajuste, l.erro], [tipo, ajuste, null]);
		assert.equal(l.temperaturas.clevo, processador);
		assert.equal(l.placa?.temp ?? null, placa);
		const antes = l.ventoinhas[0]!.rpm;
		assert.ok(antes > 1000 && antes < 3000, String(antes));
		const rapido = await c.pedir({ ventoinha: 100 });
		assert.equal(rapido.erro, null);
		assert.ok(rapido.ventoinhas[0]!.rpm > antes * 1.5, JSON.stringify(rapido.ventoinhas));
		// O mesmo pedido não é mandado de novo a cada leitura.
		await c.pedir({ ventoinha: 100 });
		if (ajuste === 'percentual') assert.ok((await c.pedir({ ventoinha: 0 })).ventoinhas[0]!.rpm > 1000);
		const fim = await c.sair(true);
		const ultimo = fim.feitos.at(-1);
		if (tipo === 'asus') {
			assert.equal(ultimo, '00120075:2,0,0,0');
			// Nunca abaixo de 30%, e 100% em 90 graus fica por conta do notebook.
			for (const f of fim.feitos.filter((x) => /^0011002[45]/.test(x))) {
				const b = f.split(':')[1]!.split(',').map(Number);
				assert.ok(b.slice(8).every((x) => x >= 30 && x <= 100) && b[14] === 100 && b[15] === 100, f);
			}
			assert.equal(fim.feitos.filter((x) => x.endsWith('100,100,100,100,100,100,100,100') && x.startsWith('00110024')).length, 1);
		}
		if (tipo === 'dell') assert.deepEqual([fim.modo, fim.v50, fim.v51], [0xa0, 0, 0]);
		if (tipo === 'lenovo') assert.deepEqual([ultimo, fim.cheio], ['lenovo 0', false]);
		if (tipo === 'hp') assert.deepEqual([ultimo, fim.cheio], ['hp 0', false]);
		if (tipo === 'acer') assert.deepEqual([ultimo, fim.manual], [`acer modo ${0x410009}`, false]);
	});

test('ventoinha: marca que recusa o comando avisa e volta ao automático; marca desconhecida só informa', pular, async () => {
	const pc = (Manufacturer: string, PCSystemType = 2) => ({ cim: { Win32_ComputerSystem: [{ Manufacturer, Model: 'X', PCSystemType }] } });
	const c = conversar({}, { marca: { tipo: 'dell', recusa: true }, ...pc('Dell Inc.') });
	assert.equal((await c.pedir({ ventoinha: null })).controle, 'dell');
	assert.match((await c.pedir({ ventoinha: 80 })).erro!, /recusou/);
	await c.sair();
	const d = conversar({}, pc('Positivo'));
	const l = await d.pedir({ ventoinha: 90 });
	assert.deepEqual([l.controle, l.ajuste, l.pc.notebook, l.pc.clevo], [null, null, true, false]);
	await d.sair();
	const mesa = conversar({}, { marca: { tipo: 'dell' }, ...pc('Dell Inc.', 1) });
	const m = await mesa.pedir({ ventoinha: null });
	assert.deepEqual([m.controle, m.pc.notebook], [null, false]);
	await mesa.sair();
});

test('inicialização: ativar e desativar mantém o item, do jeito que o Gerenciador de Tarefas entende', pular, () => {
	const chave = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
	const item = (ativar: boolean, k = chave) => ({ chave: k, nome: 'Steam', ativar });
	const a = rodar<Resposta>('registro-aplicar', { acao: 'alternar', itens: [item(false), item(true, 'HKCU:\\Outra')] });
	assert.deepEqual(
		a.r.map((x) => x.ok),
		[true, false],
	);
	const desligado = a.w.registro[chave]!.Steam as number[];
	assert.deepEqual([desligado.length, desligado[0]], [12, 3]);
	assert.ok(desligado.slice(4).some((x) => x > 0));
	const b = rodar<Resposta>('registro-aplicar', { acao: 'alternar', itens: [item(true)] }, a.w);
	assert.equal((b.w.registro[chave]!.Steam as number[])[0], 2);
});

test('firewall: excluir regra de outro programa guarda ela inteira, e voltar a internet tira só os cortes do app', pular, () => {
	const chaveRegras = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\SharedAccess\\Parameters\\FirewallPolicy\\FirewallRules';
	const texto = 'v2.31|Action=Allow|Active=TRUE|Dir=In|App=C:\\Jogo\\jogo.exe|Name=Jogo|';
	const mundo = { registro: { [chaveRegras]: { jogo1: texto } }, regras: { jogo1: { DisplayName: 'Jogo' } } };
	const { r, w } = rodar<(Resposta[number] & { dados: unknown })[]>(
		'registro-aplicar',
		{ acao: 'remover', itens: [{ tipo: 'firewall', chave: 'jogo1', nome: 'Jogo', forcar: true }] },
		mundo,
	);
	assert.deepEqual(r[0]!.dados, { tipo: 'firewall', nome: 'jogo1', regra: texto });
	assert.ok(!w.regras.jogo1);

	const regras = {
		'PCCleaner-a': { DisplayName: 'x' },
		'PCCleaner-b': { DisplayName: 'x' },
		'PCCleaner-c': { DisplayName: 'y' },
		Discord: { DisplayName: 'd' },
	};
	const v = rodar<Resposta>(
		'firewall-aplicar',
		[
			{ acao: 'liberarPrograma', nomes: ['PCCleaner-a', 'PCCleaner-b'] },
			{ acao: 'liberarPrograma', nomes: ['Discord'] },
		],
		{ regras },
	);
	assert.deepEqual(
		v.r.map((x) => x.ok),
		[true, false],
	);
	assert.deepEqual(Object.keys(v.w.regras).sort(), ['Discord', 'PCCleaner-c']);
});

test('privacidade completa: acha quem lê o teclado escondido, e deixa em paz quem tem janela ou assinatura', pular, () => {
	const criar = (nome: string, conteudo: string) => {
		const f = path.join(pasta, nome);
		fs.writeFileSync(f, conteudo);
		return f;
	};
	const captura = 'MZ....SetWindowsHookExW....GetAsyncKeyState';
	const espiao = criar('espiao.exe', captura);
	const jogo = criar('jogo.exe', captura);
	const bom = criar('bom.exe', captura);
	const quieto = criar('quieto.exe', 'MZ nada');
	const gancho = criar('gancho.dll', 'x');
	const py = criar('log.pyw', 'from pynput import keyboard');
	const outro = criar('site.py', 'print(1)');
	const p = (Path: string, MainWindowHandle = 0, Modules: string[] = []) => ({
		Path,
		MainWindowHandle,
		Modules: Modules.map((FileName) => ({ FileName })),
	});
	const mundo = {
		processos: [
			p(espiao),
			p(jogo, 5),
			p(bom),
			p(quieto),
			p('/a/1.exe', 1, [gancho]),
			p('/b/2.exe', 1, [gancho]),
			p('/c/3.exe', 1, [gancho]),
		],
		assinados: { 'bom.exe': 'Empresa' },
		cim: {
			Win32_Process: [
				{ ProcessId: 1, Name: 'pythonw.exe', CommandLine: `pythonw.exe "${py}"` },
				{ ProcessId: 2, Name: 'python.exe', CommandLine: `python ${outro}` },
			],
		},
	};
	const { r } = rodar<PrivacidadeBruta>('privacidade', { completo: true }, mundo);
	assert.deepEqual(
		r.capturas!.map((x) => [x.caminho, x.funcoes]),
		[[espiao, ['SetWindowsHookEx', 'GetAsyncKeyState']]],
	);
	assert.deepEqual(r.scripts, [{ caminho: py, programa: 'pythonw.exe' }]);
	assert.deepEqual(
		r.injetadas!.map((x) => [x.caminho, x.programas]),
		[[gancho, 3]],
	);
	const curta = rodar<PrivacidadeBruta>('privacidade', { completo: false }, mundo).r;
	assert.deepEqual([curta.capturas, curta.scripts, curta.injetadas, curta.completo], [[], [], [], false]);
	const donos = rodar<{ caminho: string; assinatura: { situacao: string; dono: string } }[]>(
		'privacidade',
		{ assinaturas: [bom] },
		mundo,
	).r;
	assert.deepEqual(donos, [{ caminho: bom, assinatura: { situacao: 'Valid', dono: 'Empresa' } }]);
});

test('aparelhos: diz quem respondeu, o MAC e o roteador, sem travar com endereço estranho', pular, () => {
	const { r } = rodar<AparelhosBrutos>(
		'aparelhos',
		{ locais: ['127.0.0.1', '; Remove-Item C:\\'], nomes: ['127.0.0.1'] },
		{
			vizinhos: [
				{ IPAddress: '192.168.0.1', LinkLayerAddress: 'F0-B4-29-01-02-03', State: 'Reachable' },
				{ IPAddress: '192.168.0.9', LinkLayerAddress: '00-00-00-00-00-00', State: 'Unreachable' },
				{ IPAddress: '224.0.0.1', LinkLayerAddress: '', State: 'Permanent' },
			],
			rotas: [{ NextHop: '192.168.0.1', RouteMetric: 0, InterfaceMetric: 25 }],
		},
	);
	assert.equal(r.roteador, '192.168.0.1');
	assert.deepEqual(r.vizinhos, [{ ip: '192.168.0.1', mac: 'F0-B4-29-01-02-03' }]);
	assert.deepEqual(r.upnp, []);
	assert.deepEqual(
		r.nomes.map((n) => n.ip),
		['127.0.0.1'],
	);
});

test('aparelhos: varrendo, só procura o nome de quem existe na própria rede', pular, () => {
	const { r } = rodar<AparelhosBrutos>(
		'aparelhos',
		{ locais: ['127.0.0.1', '127.0.0.2'], varrer: true, nomes: [] },
		{
			vizinhos: [
				{ IPAddress: '127.0.0.1', LinkLayerAddress: 'F0-B4-29-01-02-03', State: 'Stale' },
				{ IPAddress: '203.0.113.9', LinkLayerAddress: 'F0-B4-29-01-02-04', State: 'Reachable' },
			],
		},
	);
	assert.equal(r.vizinhos.length, 2);
	assert.ok(r.nomes.every((n) => n.ip === '127.0.0.1'));
});

test('vigiados: diz os drivers em uso, quem assina e o modo de teste', pular, () => {
	const controle = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control';
	type Leitura = { drivers: string[]; assinaturas: unknown[]; secureBoot: boolean | null; modoDeTeste: boolean };
	const mundo: Partial<Mundo> = {
		registro: {
			[controle]: { SystemStartOptions: ' TESTSIGNING  NOEXECUTE=OPTIN' },
			[`${controle}\\SecureBoot\\State`]: { UEFISecureBootEnabled: 1 },
		},
		cim: {
			Win32_SystemDriver: [
				{ State: 'Running', PathName: 'C:\\Drivers\\vivo.sys' },
				{ State: 'Stopped', PathName: 'C:\\Drivers\\parado.sys' },
			],
		},
		assinados: { 'bom.sys': 'Empresa' },
	};
	const { r } = rodar<Leitura>('vigiados', { assinar: [] }, mundo);
	assert.deepEqual([r.drivers, r.assinaturas, r.secureBoot, r.modoDeTeste], [['C:\\Drivers\\vivo.sys'], [], true, true]);
	const dois = rodar<Leitura>('vigiados', { assinar: ['/x/bom.sys', '/x/ruim.sys'] }, { ...mundo, registro: {} }).r;
	assert.deepEqual(dois.assinaturas, [
		{ caminho: '/x/bom.sys', situacao: 'Valid', dono: 'Empresa' },
		{ caminho: '/x/ruim.sys', situacao: 'NotSigned', dono: '' },
	]);
	assert.deepEqual([dois.drivers, dois.secureBoot, dois.modoDeTeste], [[], null, false]);
});

test('placa por jogo: grava, apaga e recusa o que não é programa', pular, () => {
	const chave = 'HKCU:\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
	const jogo = 'D:\\Jogos\\jogo.exe';
	const mundo: Partial<Mundo> = { registro: {}, cim: { Win32_VideoController: [{ Name: 'Intel' }, { Name: 'NVIDIA' }] } };
	const um = rodar<{ ok: boolean }>('placa-jogo', { acao: 'gravar', caminho: jogo, valor: 'GpuPreference=2;' }, mundo);
	assert.deepEqual([um.r.ok, um.w.registro[chave]], [true, { [jogo]: 'GpuPreference=2;' }]);
	const lido = rodar<{ placas: string[]; escolhas: unknown[] }>('placa-jogo', { acao: 'ler' }, um.w).r;
	assert.deepEqual(lido, { placas: ['Intel', 'NVIDIA'], escolhas: [{ caminho: jogo, valor: 'GpuPreference=2;' }] });
	assert.deepEqual(rodar('placa-jogo', { acao: 'gravar', caminho: jogo, valor: null }, um.w).w.registro[chave], {});
	const comColchetes = 'D:\\Jogos\\Foo [v1]\\foo.exe';
	const dois = rodar('placa-jogo', { acao: 'gravar', caminho: comColchetes, valor: 'x' }, mundo).w;
	assert.equal(dois.registro[chave]![comColchetes], 'x');
	assert.equal(
		rodar('placa-jogo', { acao: 'gravar', caminho: comColchetes, valor: null }, dois).w.registro[chave]![comColchetes],
		undefined,
	);
	assert.equal(
		rodar<{ ok: boolean }>('placa-jogo', { acao: 'gravar', caminho: 'DirectXUserGlobalSettings', valor: 'x' }, um.w).r.ok,
		false,
	);
});

test('estabilidade: lê a memória virtual, os discos e quem está aberto', pular, () => {
	const mundo: Partial<Mundo> = {
		processos: [{ ProcessName: 'Medal' }, { ProcessName: 'Medal' }],
		cim: {
			Win32_ComputerSystem: [{ AutomaticManagedPagefile: false }],
			Win32_LogicalDisk: [
				{ DeviceID: 'D:', DriveType: 3, Size: 100, FreeSpace: 5 },
				{ DeviceID: 'E:', DriveType: 5, Size: 100, FreeSpace: 0 },
			],
		},
		discos: [{ DeviceId: '1', MediaType: 'HDD' }],
		particoes: [{ DriveLetter: 'D', DiskNumber: 1 }],
	};
	assert.deepEqual(rodar('estabilidade', null, mundo).r, {
		abertos: ['Medal'],
		memoriaVirtual: false,
		discos: [{ letra: 'D:', livre: 5, total: 100, tipo: 'HDD' }],
	});
	assert.deepEqual(rodar('estabilidade', { soAbertos: true }, mundo).r, { abertos: ['Medal'], memoriaVirtual: null, discos: [] });
});

test('um nome com * ou [ ] não leva os vizinhos junto', pular, () => {
	const RUN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
	const { r, w } = rodar<Resposta>(
		'registro-aplicar',
		{
			acao: 'remover',
			itens: [
				{ tipo: 'inicializacao', chave: RUN, nome: '*', forcar: true },
				{ tipo: 'inicializacao', chave: RUN, nome: 'Jogo [beta]', forcar: true },
			],
		},
		{ registro: { [RUN]: { '*': 'C:\\x.exe', 'Jogo [beta]': 'C:\\y.exe', Steam: 'C:\\steam.exe', 'Jogo b': 'C:\\z.exe' } } },
	);
	assert.deepEqual(
		r.map((x) => x.ok),
		[true, true],
	);
	assert.deepEqual(Object.keys(w.registro[RUN]!).sort(), ['Jogo b', 'Steam']);

	// O Windows põe o caminho do programa no nome da regra, e pastas de jogos costumam ter colchetes.
	const nome = 'TCP Query User{1}D:\\jogos\\Foo [v1]\\foo.exe';
	const fw = rodar<Resposta>(
		'firewall-aplicar',
		[
			{ acao: 'desligar', nome },
			{ acao: 'desligar', nome: '*' },
			{ acao: 'apagar', nome: 'PCCleaner-*' },
		],
		{ regras: { [nome]: { DisplayName: 'Foo' }, outra: { DisplayName: 'Outra' }, 'PCCleaner-1': { DisplayName: 'x' } } },
	);
	assert.deepEqual(
		fw.r.map((x) => x.ok),
		[true, false, false],
	);
	assert.equal(fw.w.regras[nome]!.Enabled, 'False');
	assert.equal(fw.w.regras.outra!.Enabled, undefined);
	assert.ok(fw.w.regras['PCCleaner-1']);
});

test('saúde dos discos: conta o que o disco disse, sem mostrar o número de série', pular, () => {
	const { r } = rodar<Record<string, unknown>[]>('saude-discos', null, {
		discos: [
			{
				DeviceId: '0',
				FriendlyName: 'SSD A',
				UniqueId: 'u1',
				SerialNumber: 'SERIE-SECRETA',
				MediaType: 'SSD',
				HealthStatus: 'Healthy',
				contador: { Wear: 7, ReadErrorsUncorrected: 0 },
			},
			{ DeviceId: '1', FriendlyName: 'HD B', UniqueId: 'u2', SerialNumber: '2', MediaType: 'HDD', HealthStatus: 'Warning' },
		],
		cim: {
			MSStorageDriver_FailurePredictStatus: [
				{ PredictFailure: true, InstanceName: 'SCSI\\DISK&VEN_B\\1_0' },
				{ PredictFailure: false, InstanceName: 'SCSI\\DISK&VEN_A\\1_0' },
			],
			Win32_DiskDrive: [
				{ Index: 0, PNPDeviceID: 'SCSI\\DISK&VEN_A\\1' },
				{ Index: 1, PNPDeviceID: 'SCSI\\DISK&VEN_B\\1' },
			],
		},
	});
	assert.deepEqual(
		r.map((d) => [d.nome, d.saude, d.desgaste, d.prevista]),
		[
			['SSD A', 'Healthy', 7, false],
			['HD B', 'Warning', null, true],
		],
	);
	assert.match(String(r[0]!.id), /^[0-9A-F]{16}$/);
	assert.ok(!JSON.stringify(r).includes('SECRETA'));
});

test('ponto de restauração: um por dia, e avisa se o Windows não criou', pular, () => {
	type R = { situacao: string; erro: string | null };
	const novo = rodar<R>('ponto-restauracao', null, {});
	assert.deepEqual([novo.r.situacao, novo.w.feitos], ['criado', ['ponto PC Cleaner']]);
	const hoje = `${new Date(Date.now() - 3_600_000).toISOString().replace(/\D/g, '').slice(0, 14)}.000000-000`;
	const recente = rodar<R>('ponto-restauracao', null, { pontos: ['20200101000000.000000-000', hoje] });
	assert.deepEqual([recente.r.situacao, recente.w.feitos], ['recente', []]);
	assert.equal(
		rodar<R>('ponto-restauracao', null, { semRestauracao: 'calado', pontos: ['20200101000000.000000-000'] }).r.situacao,
		'desligado',
	);
	assert.deepEqual(rodar<R>('ponto-restauracao', null, { semRestauracao: 'erro' }).r, { situacao: 'desligado', erro: 'Servico desligado' });
});

test('desinstalar: como administrador, um comando guardado na conta da pessoa não roda', pular, () => {
	const chave = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Falso';
	const { r } = rodar<{ ok: boolean; erro: string }>(
		'desinstalar',
		{ chave, administrador: true },
		{ registro: { [chave]: { UninstallString: '/bin/false.exe' } } },
	);
	assert.equal(r.ok, false);
	assert.match(r.erro, /sem administrador/);
});

const usbNoWindows = (mais: Record<string, unknown>[] = []) => ({
	registro: Object.fromEntries(
		[
			['USB\\VID_0781&PID_5581\\SERIE', '{A}'],
			['USBSTOR\\DISK&VEN_X\\SERIE&0', '{A}'],
			['USB\\VID_1111&PID_2222\\5&1', '{00000000-0000-0000-FFFF-FFFFFFFFFFFF}'],
			['SCSI\\DISK&VEN_INTERNO\\1', '{B}'],
		].map(([id, c]) => [`HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\${id}`, { ContainerID: c! }]),
	),
	cim: {
		Win32_PnPEntity: [
			{ PNPDeviceID: 'USB\\VID_0781&PID_5581\\SERIE', PNPClass: 'USB', Name: 'Armazenamento em massa', Manufacturer: 'x' },
			{ PNPDeviceID: 'USBSTOR\\DISK&VEN_X\\SERIE&0', PNPClass: 'DiskDrive', Name: 'Pendrive X', Manufacturer: 'x' },
			{ PNPDeviceID: 'USB\\VID_1111&PID_2222\\5&1', PNPClass: 'Camera', Name: 'Câmera do notebook' },
			{ PNPDeviceID: 'SCSI\\DISK&VEN_INTERNO\\1', PNPClass: 'DiskDrive', Name: 'SSD do Windows' },
			...mais,
		],
		Win32_DiskDrive: [
			{ Index: 0, PNPDeviceID: 'SCSI\\DISK&VEN_INTERNO\\1', Size: 1000 },
			{ Index: 1, PNPDeviceID: 'USBSTOR\\DISK&VEN_X\\SERIE&0', Size: 32000 },
		],
	},
});
test('USB: junta as partes, acha a letra e deixa de fora o que é do próprio PC', pular, () => {
	const { r } = rodar<{ aparelhos: { container: string; partes: unknown[] }[]; discos: Record<string, unknown>[] }>('usb', null, {
		...usbNoWindows(),
		particoes: [
			{ DiskNumber: 0, DriveLetter: 'C', IsBoot: true },
			{ DiskNumber: 1, DriveLetter: 'E' },
		],
	});
	assert.deepEqual(
		r.aparelhos.map((a) => [a.container, a.partes.length]),
		[['{A}', 2]],
	);
	assert.deepEqual(r.discos, [{ id: 'USBSTOR\\DISK&VEN_X\\SERIE&0', container: '{A}', letras: ['E:'], bytes: 32000, sistema: false }]);
});

test('USB: trava e destrava só disco do USB, e nunca o do Windows', pular, () => {
	const travar = (disco: string, sim: boolean, particoes: Record<string, unknown>[] = [{ DiskNumber: 1, DriveLetter: 'E' }]) =>
		rodar<{ ok: boolean; erro: string | null }>('usb-travar', { disco, travar: sim }, { ...usbNoWindows(), particoes });
	const pendrive = 'USBSTOR\\DISK&VEN_X\\SERIE&0';
	const sim = travar(pendrive, true);
	assert.deepEqual([sim.r.ok, sim.w.feitos], [true, [`desligou ${pendrive}`]]);
	assert.deepEqual(travar(pendrive, false).w.feitos, [`ligou ${pendrive}`]);
	for (const [disco, particoes] of [
		[pendrive, [{ DiskNumber: 1, IsSystem: true }]],
		['SCSI\\DISK&VEN_INTERNO\\1', []],
		['USB\\VID_0781&PID_5581\\SERIE', []],
		['HID\\TECLADO\\1', []],
		['USBSTOR\\*', []],
		['USBSTOR\\DISK&VEN_X\\SUMIU', []],
	] as [string, Record<string, unknown>[]][]) {
		const x = travar(disco, true, particoes);
		assert.equal(x.r.ok, false, disco);
		assert.deepEqual(x.w.feitos, [], disco);
	}
});

test('devolver: recria a chave que sumiu, sem apagar a que ainda existe', pular, () => {
	const RUN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
	const APROVADOS = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
	const pedido = {
		acao: 'devolver',
		itens: [
			{ tipo: 'valor', chave: RUN, nome: 'Jogo [beta]', formato: 'String', valor: 'C:\\y.exe' },
			{ tipo: 'aprovacao', chave: APROVADOS, nome: 'Jogo [beta]', valor: 'AwAAAA==' },
		],
	};
	const sumiu = rodar<Resposta>('registro-aplicar', pedido, { registro: {} });
	assert.deepEqual(
		[sumiu.r.map((x) => x.ok), sumiu.w.registro[RUN]],
		[[true, true], { 'Jogo [beta]': 'C:\\y.exe' }],
		JSON.stringify(sumiu.r),
	);
	assert.ok(sumiu.w.registro[APROVADOS]!['Jogo [beta]']);
	const existe = rodar<Resposta>('registro-aplicar', pedido, { registro: { [RUN]: { Steam: 'x' }, [APROVADOS]: { Steam: 'x' } } });
	assert.deepEqual(Object.keys(existe.w.registro[RUN]!).sort(), ['Jogo [beta]', 'Steam']);
	assert.deepEqual(Object.keys(existe.w.registro[APROVADOS]!).sort(), ['Jogo [beta]', 'Steam']);
});

test('retrato: serviço do Windows sem caminho não aparece, e um escondido em outra pasta Windows aparece', pular, () => {
	const servicos = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services';
	const { r } = rodar<{ servicos: string[]; programas: string[]; datas: unknown }>('retrato', null, {
		registro: {
			[`${servicos}\\LSM`]: { ImagePath: '%SystemRoot%\\System32\\svchost.exe -k DcomLaunch' },
			[`${servicos}\\Estranho`]: { ImagePath: 'C:\\Temp\\x.exe' },
			'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\a': { DisplayName: 'Com data', InstallDate: '20261223' },
			'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\b': { DisplayName: 'Sem data' },
		},
		cim: {
			Win32_Service: [
				{ Name: 'LSM', DisplayName: 'LSM' },
				{ Name: 'Estranho', DisplayName: 'Estranho' },
				{ Name: 'a', DisplayName: 'Do Windows', PathName: '\\SystemRoot\\System32\\a.exe' },
				{ Name: 'b', DisplayName: 'Escondido', PathName: '"C:\\ProgramData\\Outro\\Windows\\b.exe"' },
				{ Name: 'c', DisplayName: 'Volta', PathName: '\\SystemRoot\\..\\Temp\\c.exe' },
				{ Name: 'd', DisplayName: 'Sem nada' },
			],
		},
	});
	assert.deepEqual(r.servicos, ['Estranho', 'Escondido', 'Volta']);
	assert.deepEqual([...r.programas].sort(), ['Com data', 'Sem data']);
	assert.deepEqual([r.datas].flat(), [{ nome: 'Com data', data: '20261223' }]);
});
