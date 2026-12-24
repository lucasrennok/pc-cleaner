import fs from 'node:fs';
import path from 'node:path';
import { pastas } from './caminhos.ts';
import { Esperado } from './log.ts';
import { compararVersoes, lerNumeros } from './versao.ts';

const PASTA = /^Microsoft\.DesktopAppInstaller_(\d+\.\d+\.\d+)\.\d+_(x64|arm64|x86)__8wekyb3d8bbwe$/i;

/**
 * O atalho comum do winget fica na conta da pessoa, onde qualquer programa pode pôr outro no lugar. Como administrador, o app
 * usa o original, em uma pasta que só o Windows muda.
 */
export function caminhoDoWinget(administrador: boolean): string {
	if (!administrador) return path.join(pastas.local, 'Microsoft', 'WindowsApps', 'winget.exe');
	const base = path.join(pastas.programas, 'WindowsApps');
	let nomes: string[] = [];
	try {
		nomes = fs.readdirSync(base);
	} catch {
		// Alguns PCs não deixam nem o administrador listar.
	}
	const achado = nomes
		.flatMap((n) => {
			const v = lerNumeros(PASTA.exec(n)?.[1] ?? '');
			const exe = path.join(base, n, 'winget.exe');
			return v && fs.existsSync(exe) ? [{ v, exe }] : [];
		})
		.sort((a, b) => compararVersoes(b.v, a.v))[0];
	if (!achado) throw new Esperado('Não achei o winget original do Windows. Abra o PC Cleaner sem administrador para atualizar programas.');
	return achado.exe;
}
