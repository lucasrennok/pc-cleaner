import fs from 'node:fs';
import path from 'node:path';
import { pastas } from './caminhos.ts';

// As variáveis de ambiente vêm da conta da pessoa, e um vírus sem permissão nenhuma consegue mudar elas. Com o app aberto
// como administrador, elas não podem decidir qual programa, módulo ou biblioteca os filhos dele carregam.

/** Fazem o .NET, o PowerShell, o Java ou o Node carregar algo de fora. */
const CARREGAM =
	/^(cor_|coreclr_|complus_|dotnet_|psmodulepath$|psmoduleanalysis|__pslockdown|psexecutionpolicy|node_|electron_|java_tool|_java_|jdk_java)/i;
/** Valem o que o Windows diz, e não a pessoa. */
const FIXAS = /^(systemroot|windir|comspec|path|pathext|temp|tmp|programfiles|programfiles\(x86\)|programw6432)$/i;

/**
 * A pasta do Windows, tirada das bibliotecas que o próprio Windows já carregou no app. A variável SystemRoot pode ter sido
 * trocada para uma pasta com programas falsos.
 */
export function windowsDeVerdade(carregadas: string[]): string | null {
	for (const c of carregadas) {
		const m = /^(?:\\\\\?\\)?([a-z]:\\.+)\\system32\\ntdll\.dll$/i.exec(c);
		if (m) return m[1]!;
	}
	return null;
}
export function bibliotecasCarregadas(): string[] {
	try {
		(process.report as { excludeNetwork?: boolean }).excludeNetwork = true;
		return (process.report.getReport() as { sharedObjects?: string[] }).sharedObjects ?? [];
	} catch {
		return [];
	}
}
/** Põe nos lugares certos o que o app usa para achar programas do Windows. */
export function firmarPastas(carregadas = bibliotecasCarregadas()) {
	const windows = windowsDeVerdade(carregadas);
	if (!windows) return;
	const disco = path.win32.parse(windows).root;
	pastas.windows = windows;
	pastas.programas = path.win32.join(disco, 'Program Files');
	pastas.programas86 = path.win32.join(disco, 'Program Files (x86)');
}

let oficina: string | null = null;
/** Pasta de trabalho que só administradores mudam. Null sem administrador, quando não há o que proteger. */
export const pastaOficina = () => oficina;
export const usarOficina = (p: string | null) => (oficina = p);

type Rodar = (programa: string, args: string[]) => Promise<{ codigo: number; saida: string }>;
/**
 * Na pasta de temporários comum, um vírus poderia trocar uma biblioteca ou um arquivo entre a hora de gravar e a de usar.
 * Aqui o nome é sorteado, a permissão é só de administradores e, se algo entrou antes de fechar, ela não é usada.
 */
export async function criarOficina(rodar: Rodar): Promise<string> {
	const p = fs.mkdtempSync(path.join(pastas.windows, 'Temp', 'pc-cleaner-'));
	const icacls = path.join(pastas.windows, 'System32', 'icacls.exe');
	for (const args of [
		[p, '/setowner', '*S-1-5-32-544', '/q'],
		[p, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', '/q'],
		[p, '/setintegritylevel', '(OI)(CI)H', '/q'],
	]) {
		const { codigo, saida } = await rodar(icacls, args);
		if (codigo !== 0) throw new Error(`O Windows não protegeu a pasta de trabalho: ${saida.trim().slice(0, 300)}`);
	}
	if (fs.lstatSync(p).isSymbolicLink() || fs.readdirSync(p).length)
		throw new Error('Alguém mexeu na pasta de trabalho antes de ela fechar');
	return (oficina = p);
}
export function fecharOficina() {
	if (oficina) fs.rmSync(oficina, { recursive: true, force: true, maxRetries: 2 });
	oficina = null;
}

/** `restrito` é para os scripts do app: só o que é do Windows no caminho e nos módulos. */
export function ambienteDosFilhos(restrito: boolean, daPessoa: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const s32 = path.join(pastas.windows, 'System32');
	const doPs = path.join(s32, 'WindowsPowerShell', 'v1.0');
	const env: NodeJS.ProcessEnv = {};
	for (const [k, v] of Object.entries(daPessoa)) if (!CARREGAM.test(k) && !(FIXAS.test(k) && !/^(path|temp|tmp)$/i.test(k))) env[k] = v;
	Object.assign(env, {
		SystemRoot: pastas.windows,
		windir: pastas.windows,
		ComSpec: path.join(s32, 'cmd.exe'),
		PATHEXT: '.COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC',
		ProgramFiles: pastas.programas,
		'ProgramFiles(x86)': pastas.programas86,
		ProgramW6432: pastas.programas,
	});
	if (!restrito) return env;
	for (const k of Object.keys(env)) if (/^(path|temp|tmp)$/i.test(k)) delete env[k];
	const temp = oficina ?? pastas.temp;
	return {
		...env,
		Path: [s32, pastas.windows, path.join(s32, 'Wbem'), doPs].join(';'),
		// Fora do Windows só rodam os testes, com um PowerShell falso.
		...(process.platform === 'win32' ? {} : { PATH: daPessoa.PATH }),
		PSModulePath: path.join(doPs, 'Modules'),
		TEMP: temp,
		TMP: temp,
	};
}

/** Opções do Chromium que abrem a tela por fora ou rodam outro programa no lugar de uma parte do app. */
const PERIGOSAS = [
	'remote-debugging-port',
	'remote-debugging-pipe',
	'remote-allow-origins',
	'gpu-launcher',
	'renderer-cmd-prefix',
	'utility-cmd-prefix',
	'browser-subprocess-path',
	'ppapi-plugin-launcher',
	'load-extension',
	'disable-web-security',
	'no-sandbox',
	'js-flags',
	'user-data-dir',
	'log-net-log',
	'log-file',
];
/** A opção perigosa com que alguém abriu o app, ou null. */
export const opcaoPerigosa = (args: string[]) =>
	PERIGOSAS.find((p) =>
		args.some(
			(a) =>
				a
					.toLowerCase()
					.replace(/^(--?|\/)/, '\0')
					.split('=')[0] === `\0${p}`,
		),
	) ?? null;
