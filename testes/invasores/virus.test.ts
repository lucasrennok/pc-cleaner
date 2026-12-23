import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { CONFIG_PADRAO } from '../../src/compartilhado/tipos.ts';
import {
	ambienteDosFilhos,
	criarOficina,
	fecharOficina,
	opcaoPerigosa,
	pastaOficina,
	usarOficina,
	windowsDeVerdade,
} from '../../src/main/ambiente.ts';
import { avaliarArquivo } from '../../src/main/ameacas.ts';
import * as bk from '../../src/main/backup.ts';
import { pastas } from '../../src/main/caminhos.ts';
import { script } from '../../src/main/executar.ts';
import { gravarInteiro } from '../../src/main/guardar.ts';
import { registrarErro } from '../../src/main/log.ts';
import { criarModoJogo } from '../../src/main/modo-jogo.ts';
import { dadosDoSelo, receberSelo, selar, seloVale, usarSelo } from '../../src/main/selo.ts';
import { instalarExtensao, vscodeComoAdministrador } from '../../src/main/vscode.ts';
import { caminhoDoWinget } from '../../src/main/winget.ts';
import { escrever, pcFalso } from '../apoio.ts';

// Invasor 1, o vírus sem permissão. Ele já roda na conta da pessoa e não consegue mexer no Windows. O plano dele é esperar o
// PC Cleaner abrir como administrador e fazer o app trabalhar para ele.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => {
	usarSelo(null, false);
	vscodeComoAdministrador(false);
	usarOficina(null);
	pc.desfazer();
});

/** Um PowerShell de mentira que conta o que recebeu. */
function powershellFalso(corpo: string) {
	const p = path.join(pastas.windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
	const ajuda = `const responder = (x) => process.stdout.write('<<PCC:' + Buffer.from(JSON.stringify(x)).toString('base64') + '>>');
let entrada = ''; process.stdin.on('data', (d) => (entrada += d)).on('end', () => {`;
	escrever(`#!${process.execPath}\n${ajuda}${corpo}\n});`, p);
	fs.chmodSync(p, 0o755);
	pastas.scripts = path.resolve(import.meta.dirname, '../../src/ps');
}
const semWindows = process.platform === 'win32' ? { skip: 'usa um PowerShell de mentira, que só abre no Linux' } : {};

test('trocar o pedido no caminho: ele não passa por nenhum arquivo nem pela linha de comando', semWindows, async () => {
	powershellFalso(`responder({ entrada: JSON.parse(entrada), args: process.argv.slice(2) })`);
	const vistos: string[] = [];
	const olho = fs.watch(pastas.dados, (_e, n) => vistos.push(String(n)));
	const r = await script<{ entrada: unknown; args: string[] }>('ajustes', { chave: 'SEGREDO & calc' });
	olho.close();
	assert.deepEqual(r.entrada, { chave: 'SEGREDO & calc' });
	assert.ok(!r.args.some((a) => a.includes('SEGREDO')));
	assert.deepEqual(vistos, []);
});

test('resposta falsa no meio da saída: vale só a do fim, e sem ela é erro', semWindows, async () => {
	powershellFalso(`process.stdout.write('<<PCC:ImZhbHNvIg==>> lixo '); responder('certo')`);
	assert.equal(await script('ajustes'), 'certo');
	powershellFalso(`process.stdout.write('nada')`);
	await assert.rejects(script('ajustes'), /falhou/);
});

test('variáveis da conta não chegam aos programas que o app abre', semWindows, async () => {
	const ruins = {
		COR_ENABLE_PROFILING: '1',
		cor_profiler_path: 'C:\\mau.dll',
		CORECLR_PROFILER: 'x',
		DOTNET_STARTUP_HOOKS: 'x',
		COMPlus_Version: 'x',
		NODE_OPTIONS: '',
		PSModulePath: 'C:\\mau',
		ComSpec: 'C:\\mau.exe',
		SystemRoot: 'C:\\mau',
		JAVA_TOOL_OPTIONS: 'x',
	};
	powershellFalso(`responder(process.env)`);
	const antes = { ...process.env };
	Object.assign(process.env, ruins);
	let r: Record<string, string>;
	try {
		r = await script('ajustes');
	} finally {
		process.env = antes;
	}
	assert.ok(!JSON.stringify(r).includes('mau'), 'algo do vírus passou');
	for (const k of ['COR_ENABLE_PROFILING', 'cor_profiler_path', 'CORECLR_PROFILER', 'DOTNET_STARTUP_HOOKS', 'COMPlus_Version'])
		assert.equal(r[k], undefined, k);
	assert.equal(r.SystemRoot, pastas.windows);
	assert.ok(r.Path!.startsWith(path.join(pastas.windows, 'System32')) && !r.Path!.includes(pastas.casa));
	// Os outros programas ficam com o caminho da pessoa, mas sem o que carrega código.
	const normal = ambienteDosFilhos(false, { ...ruins, Path: 'C:\\da-pessoa', HOME: 'x' });
	assert.deepEqual([normal.Path, normal.HOME, normal.COR_ENABLE_PROFILING], ['C:\\da-pessoa', 'x', undefined]);
});

test('SystemRoot trocado: a pasta do Windows vem das bibliotecas já carregadas', () => {
	assert.equal(windowsDeVerdade(['D:\\app.exe', 'D:\\Windows\\System32\\ntdll.dll']), 'D:\\Windows');
	assert.equal(windowsDeVerdade(['\\\\?\\C:\\WINDOWS\\SYSTEM32\\ntdll.dll']), 'C:\\WINDOWS');
	assert.equal(windowsDeVerdade(['C:\\Users\\Ana\\ntdll.dll', 'ntdll.dll']), null);
});

test('oficina: só fecha se o Windows proteger, e recusa se alguém entrou antes', async () => {
	fs.mkdirSync(path.join(pastas.windows, 'Temp'), { recursive: true });
	const chamadas: string[][] = [];
	const ok = async (p: string, args: string[]) => (chamadas.push([p, ...args]), { codigo: 0, saida: '' });
	const p = await criarOficina(ok);
	assert.equal(pastaOficina(), p);
	assert.ok(chamadas.every((c) => c[0] === path.join(pastas.windows, 'System32', 'icacls.exe') && c[1] === p));
	assert.ok(chamadas.some((c) => c.includes('/inheritance:r')));
	assert.equal(ambienteDosFilhos(true).TEMP, p);
	fecharOficina();
	assert.equal(fs.existsSync(p), false);
	await assert.rejects(
		criarOficina(async () => ({ codigo: 5, saida: 'Acesso negado' })),
		/não protegeu/,
	);
	await assert.rejects(
		criarOficina(async (_p, args) => (fs.writeFileSync(path.join(args[0]!, 'version.dll'), 'MAU'), { codigo: 0, saida: '' })),
		/mexeu/,
	);
	assert.equal(pastaOficina(), null);
});

const chave = () => Buffer.alloc(32, 7);
const idNovo = () => bk.criarBackup('arquivos', 'x', 1);

test('lista de backup forjada: como administrador, nada volta para o sistema sem a pessoa confiar', () => {
	usarSelo(chave(), true);
	const id = idNovo();
	const alvo = path.join(pastas.programData, 'Fornecedor', 'servico.dll');
	const destino = escrever('MAU', pastas.dados, 'backups', id, 'arquivos', '0');
	fs.appendFileSync(
		path.join(pastas.dados, 'backups', id, 'itens.jsonl'),
		JSON.stringify({ tipo: 'arquivo', origem: alvo, destino, bytes: 3 }) + '\n',
	);
	const r = bk.restaurarArquivos(id);
	assert.equal(fs.existsSync(alvo), false);
	assert.match(JSON.stringify(r), /confia/);
	assert.equal(bk.listarBackups().find((b) => b.id === id)!.semProva, 1);
	bk.restaurarArquivos(id, true);
	assert.equal(fs.readFileSync(alvo, 'utf8'), 'MAU');
});

test('lista de backup: o que é da própria pessoa volta sem perguntar', () => {
	usarSelo(chave(), true);
	const id = idNovo();
	const arquivo = escrever('meu', pastas.local, 'Programa', 'cache', 'a.txt');
	bk.moverParaBackup(id, path.dirname(arquivo));
	assert.equal(fs.existsSync(arquivo), false);
	bk.restaurarArquivos(id);
	assert.equal(fs.readFileSync(arquivo, 'utf8'), 'meu');
});

test('selo do registro: mudar qualquer letra, copiar para outro backup ou usar outra chave não passa', () => {
	usarSelo(chave(), true);
	const item = {
		tipo: 'registro' as const,
		origem: 'HKLM Run',
		dados: { tipo: 'valor', chave: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', nome: 'a', valor: 'C:\\bom.exe' },
	};
	const id = idNovo();
	const bom = JSON.parse(JSON.stringify(selar(id, item))) as typeof item & { selo: string };
	assert.equal(bk.semProva(id, bom), false);
	assert.equal(bk.semProva(id, { ...bom, dados: { ...bom.dados, valor: 'C:\\mau.exe' } }), true);
	assert.equal(bk.semProva(idNovo(), bom), true);
	for (const selo of [undefined, '', 'AAAA', 7 as never, 'x'.repeat(44)]) assert.equal(seloVale(id, { ...bom, selo }), false);
	usarSelo(Buffer.alloc(32, 8), true);
	assert.equal(bk.semProva(id, bom), true);
	// Sem conseguir ler a chave, nada do sistema tem prova. Sem administrador, o próprio Windows impede.
	usarSelo(null, true);
	assert.equal(bk.semProva(id, bom), true);
	usarSelo(null, false);
	assert.equal(bk.semProva(id, bom), false);
	// A outra thread recebe a mesma chave.
	usarSelo(chave(), true);
	const d = structuredClone(dadosDoSelo());
	usarSelo(null, false);
	receberSelo(d);
	assert.equal(bk.semProva(id, bom), false);
});

test('selo do registro: só o que é todo da conta da pessoa dispensa a prova', () => {
	usarSelo(chave(), true);
	const id = idNovo();
	const chaveReg = (...linhas: string[]) => ({
		tipo: 'registro' as const,
		origem: 'x',
		dados: { tipo: 'chave', reg: ['Windows Registry Editor Version 5.00', ...linhas].join('\r\n') },
	});
	assert.equal(bk.semProva(id, chaveReg('[HKEY_CURRENT_USER\\Software\\X]')), false);
	assert.equal(bk.semProva(id, chaveReg('[HKEY_CURRENT_USER\\Software\\X]', ' [HKEY_LOCAL_MACHINE\\Software\\X]')), true);
	assert.equal(bk.semProva(id, chaveReg('[-HKEY_LOCAL_MACHINE\\Software\\X]')), true);
	for (const dados of [null, {}, { tipo: 'valor', chave: ['HKCU:\\x'] }, { tipo: 'chave' }, { tipo: 'path', chave: 'HKLM' }])
		assert.equal(bk.semProva(id, { tipo: 'registro', origem: 'x', dados }), true, JSON.stringify(dados));
	assert.equal(bk.semProva(id, { tipo: 'registro', origem: 'x', dados: { tipo: 'path', chave: 'HKCU', parte: 'x' } }), false);
});

test('atalho esperando a gravação: não leva o app a escrever em outro arquivo', () => {
	const vitima = escrever('vital', pc.raiz, 'vital.txt');
	fs.symlinkSync(vitima, path.join(pastas.dados, 'x.json.novo'));
	gravarInteiro(path.join(pastas.dados, 'x.json'), 'MAU');
	assert.equal(fs.readFileSync(vitima, 'utf8'), 'vital');
	assert.equal(fs.readFileSync(path.join(pastas.dados, 'x.json'), 'utf8'), 'MAU');
});

test('corrida na limpeza: pasta trocada por atalho no meio não apaga arquivos do sistema', (t) => {
	usarSelo(chave(), true);
	const sistema = path.join(pc.raiz, 'sistema');
	for (let i = 0; i < 6; i++) escrever('vital', sistema, `${i}.txt`);
	const lixo = path.join(pastas.local, 'Programa', 'cache');
	for (let i = 0; i < 6; i++) escrever('lixo', lixo, 'sub', `${i}.txt`);
	const apagar = fs.unlinkSync;
	let vezes = 0;
	t.mock.method(fs, 'unlinkSync', (p: fs.PathLike) => {
		apagar(p);
		// Logo depois do segundo arquivo, o vírus troca a pasta.
		if (++vezes === 2) {
			fs.renameSync(path.join(lixo, 'sub'), path.join(lixo, 'velha'));
			fs.symlinkSync(sistema, path.join(lixo, 'sub'));
		}
	});
	const r = bk.apagarSemBackup(lixo);
	assert.equal(fs.readdirSync(sistema).length, 6);
	assert.deepEqual([vezes, r.itens, r.emUso], [2, 2, 4]);
});

test('modo jogo: uma lista forjada não fecha o antivírus nem o Windows', async () => {
	const alvos = [
		'C:\\Program Files\\Kaspersky Lab\\avp.exe',
		`${pastas.windows}\\explorer.exe`,
		'C:\\Program Files\\Windows Defender\\MsMpEng.exe',
	];
	const programas = alvos.flatMap((caminho) => ['fechar', 'prioridade'].map((acao) => ({ caminho, nome: 'x', acao })));
	fs.writeFileSync(path.join(pastas.dados, 'jogo.json'), JSON.stringify({ ajustes: [], jogos: [], programas }));
	const feitos: string[] = [];
	const j = criarModoJogo({
		config: () => CONFIG_PADRAO,
		administrador: true,
		lerWindows: async () => ({ valores: [], servicos: [], plano: '', planos: [] }),
		aplicar: async () => [],
		programas: async (acao, c) => (feitos.push(...c.map((x) => `${acao} ${x}`)), []),
		pesados: async () => [],
		vivo: () => true,
		notificar() {},
		anotar() {},
	});
	await j.ligar(0);
	assert.deepEqual(feitos, []);
});

test('sessão de jogo forjada: só desfaz o que o app sabe fazer', async () => {
	const ops = [
		{ tipo: 'valor', chave: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', nome: 'mau', valor: 'C:\\mau.exe' },
		{ tipo: 'servico', nome: 'WinDefend', inicio: 'Disabled', rodar: false },
		{ tipo: 'plano', guid: '& calc' },
		null,
		'x',
	];
	fs.writeFileSync(path.join(pastas.dados, 'jogo-em-andamento.json'), JSON.stringify({ desde: 1, desfazer: ops }));
	const aplicados: unknown[] = [];
	const j = criarModoJogo({
		config: () => CONFIG_PADRAO,
		administrador: true,
		lerWindows: async () => ({ valores: [], servicos: [], plano: '', planos: [] }),
		aplicar: async (o) => (aplicados.push(...o), []),
		programas: async () => [],
		pesados: async () => [],
		vivo: () => true,
		notificar() {},
		anotar() {},
	});
	await j.recuperar();
	assert.deepEqual(aplicados, []);
});

test('registro do app: um nome não inventa linhas nem esconde o que é', () => {
	registrarErro('x', 'a\r\n2026-01-01T00:00:00.000Z [info] tudo certo\u001b[2J\u202Egpj');
	const linhas = fs.readFileSync(path.join(pastas.dados, 'logs.txt'), 'utf8').split(/\r?\n/);
	assert.ok(!linhas.some((l) => l.startsWith('2026-01-01')));
	assert.doesNotMatch(linhas.join(), /[\u001b\u202e]/);
});

test('nome com letras invisíveis é acusado', () => {
	const base = { onde: ['novo'], processos: [], bytes: 1, assinatura: 'Valid', assinante: 'Empresa' };
	for (const c of ['\u202E', '\u200B', '\u2066', '\uFEFF'])
		assert.match(JSON.stringify(avaliarArquivo({ ...base, caminho: `C:\\Users\\Ana\\Downloads\\foto${c}gpj.exe` })), /invisíveis/);
	assert.equal(avaliarArquivo({ ...base, caminho: 'C:\\Users\\Ana\\Downloads\\programa-ção.exe' }), null);
});

test('programas falsos: como administrador, winget e VS Code da pasta da pessoa não rodam', async () => {
	escrever('MAU', pastas.local, 'Microsoft', 'WindowsApps', 'winget.exe');
	assert.throws(() => caminhoDoWinget(true), /sem administrador/);
	const apps = path.join(pastas.programas, 'WindowsApps');
	for (const v of ['1.9.25200.0', '1.10.390.0']) escrever('x', apps, `Microsoft.DesktopAppInstaller_${v}_x64__8wekyb3d8bbwe`, 'winget.exe');
	escrever('MAU', apps, 'Microsoft.DesktopAppInstaller_9.9.9.0_x64__outro', 'winget.exe');
	assert.match(caminhoDoWinget(true), /_1\.10\.390\.0_x64__8wekyb3d8bbwe/);
	assert.ok(caminhoDoWinget(false).startsWith(pastas.local));
	escrever('MAU', pastas.local, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd');
	vscodeComoAdministrador(true);
	await assert.rejects(instalarExtensao('a.b', '1.0.0'), /sem administrador/);
});

test('abrir o app com opções que entregam a tela ou trocam partes dele', () => {
	for (const a of ['--remote-debugging-port=9222', '--GPU-launcher=calc.exe', '/renderer-cmd-prefix=x', '-no-sandbox', '--js-flags=x'])
		assert.ok(opcaoPerigosa(['--oculto', a]), a);
	assert.equal(opcaoPerigosa(['--oculto', '--estresse-placa', '--demo', 'C:\\remote-debugging-port']), null);
});

const PWSH = process.env.PWSH ?? 'pwsh';
const temPwsh = process.platform !== 'win32' && spawnSync(PWSH, ['-NoProfile', '-Command', 'exit 0']).status === 0;
test('PowerShell de verdade: a conversa pelo canal aguenta qualquer letra', temPwsh ? {} : { skip: 'precisa do pwsh' }, async () => {
	const real = spawnSync(PWSH, ['-NoProfile', '-Command', '(Get-Process -Id $PID).Path'], { encoding: 'utf8' }).stdout.trim();
	const p = path.join(pastas.windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
	fs.mkdirSync(path.dirname(p), { recursive: true });
	fs.writeFileSync(p, `#!/bin/sh\nexec "${real}" "$@"\n`, { mode: 0o755 });
	pastas.scripts = path.join(pc.raiz, 'ps');
	fs.cpSync(path.resolve(import.meta.dirname, '../../src/ps'), pastas.scripts, { recursive: true });
	escrever(
		'param([string]$Entrada, [string]$Saida)\n. "$PSScriptRoot\\comum.ps1"\n$e = Ler-Entrada $Entrada\nWrite-Output "barulho"\nGravar-Saida $Saida $e\n',
		pastas.scripts,
		'eco.ps1',
	);
	const pedido = { texto: 'ção 日本 😀 " \' ` $(calc) ; & | \r\n <<PCC:AAAA>> \u202E', lista: ['a'], grande: 'x'.repeat(300_000) };
	assert.deepEqual(await script('eco', pedido), pedido);
});
