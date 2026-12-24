import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pastas } from '../src/main/caminhos.ts';

/** Monta um "Windows" falso em uma pasta temporária e aponta o app para ele. */
export function pcFalso() {
	const raiz = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-teste-')));
	const casa = path.join(raiz, 'Users', 'Ana');
	Object.assign(pastas, {
		casa,
		local: path.join(casa, 'AppData', 'Local'),
		roaming: path.join(casa, 'AppData', 'Roaming'),
		localLow: path.join(casa, 'AppData', 'LocalLow'),
		programData: path.join(raiz, 'ProgramData'),
		windows: path.join(raiz, 'Windows'),
		programas: path.join(raiz, 'Program Files'),
		programas86: path.join(raiz, 'Program Files (x86)'),
		dados: path.join(casa, 'AppData', 'Local', 'PC Cleaner'),
		documentos: path.join(casa, 'Documents'),
		baixados: path.join(casa, 'Downloads'),
		mesa: path.join(casa, 'Desktop'),
	});
	for (const p of [pastas.local, pastas.roaming, pastas.localLow, pastas.dados]) fs.mkdirSync(p, { recursive: true });
	return { raiz, desfazer: () => fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5 }) };
}

export function escrever(texto: string, ...partes: string[]) {
	const arquivo = path.join(...partes);
	fs.mkdirSync(path.dirname(arquivo), { recursive: true });
	fs.writeFileSync(arquivo, texto);
	return arquivo;
}
