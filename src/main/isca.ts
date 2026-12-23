import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ResultadoIsca } from '../compartilhado/tipos.ts';

// O teste da isca: a pessoa digita uma palavra sorteada, e o app procura essa palavra nos arquivos mudados desde então.
// Só um programa que estava gravando o teclado teria ela guardada. Um keylogger que cifra o que grava, ou que só manda
// pela internet, não aparece.

export const criarPalavra = () => Array.from({ length: 14 }, () => 'abcdefghjkmnpqrstuvwxyz'[randomInt(23)]).join('');

/** O próprio Windows aprende com o que se digita, e guarda aqui. */
const DO_WINDOWS = /[\\/]microsoft[\\/](inputpersonalization|input|spelling)[\\/]/i;
const PARTE = 4 * 1024 * 1024;

/** Alguns gravam uma tecla por linha, ou com sinais em volta. Entre as letras podem vir até 40 outros caracteres. */
export function temPalavra(texto: string, palavra: string): boolean {
	const t = texto.toLowerCase();
	if (t.includes(palavra)) return true;
	for (let i = t.indexOf(palavra[0]!); i >= 0; i = t.indexOf(palavra[0]!, i + 1)) {
		let k = 1;
		let pulou = 0;
		for (let j = i + 1; j < t.length && k < palavra.length; j++) {
			const c = t[j]!;
			if (c === palavra[k]) {
				k++;
				pulou = 0;
			} else if ((c >= 'a' && c <= 'z') || ++pulou > 40) break;
		}
		if (k === palavra.length) return true;
	}
	return false;
}

/** Em UTF-16, há um zero entre as letras. */
const lerTexto = (b: Buffer) => b.toString('latin1').replaceAll('\0', '');

const mudouDepois = (arquivo: string, desde: number) => fs.lstatSync(arquivo).mtimeMs >= desde;

export function procurarIsca(f: {
	palavra: string;
	desde: number;
	pastas: string[];
	fora: string[];
	limite?: number;
	avisar?: (texto: string) => void;
}): ResultadoIsca {
	const r: ResultadoIsca = { achados: [], lidos: 0, terminou: true };
	const fim = Date.now() + (f.limite ?? 90_000);
	const fora = f.fora.map((p) => p.toLowerCase());
	const pilha = [...f.pastas];
	let aviso = 0;
	while (pilha.length) {
		if (Date.now() > fim) return { ...r, terminou: false };
		const pasta = pilha.pop()!;
		if (fora.includes(pasta.toLowerCase())) continue;
		if (Date.now() - aviso > 200) {
			aviso = Date.now();
			f.avisar?.(pasta);
		}
		let itens: fs.Dirent[];
		try {
			itens = fs.readdirSync(pasta, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const e of itens) {
			const p = path.join(pasta, e.name);
			if (e.isSymbolicLink()) continue;
			if (e.isDirectory()) {
				pilha.push(p);
				continue;
			}
			try {
				// Abrir todos os arquivos do PC demoraria demais, então a data já descarta quase todos.
				if (DO_WINDOWS.test(p) || !mudouDepois(p, f.desde)) continue;
				const d = fs.openSync(p, 'r');
				let b: Buffer;
				try {
					// O tamanho vem do arquivo já aberto, que pode ter crescido ou sido trocado desde a data.
					const st = fs.fstatSync(d);
					if (!st.isFile() || !st.size) continue;
					// O que acabou de ser gravado fica no fim do arquivo.
					b = Buffer.alloc(Math.min(st.size, PARTE));
					fs.readSync(d, b, 0, b.length, st.size - b.length);
				} finally {
					fs.closeSync(d);
				}
				r.lidos++;
				if (temPalavra(lerTexto(b), f.palavra)) r.achados.push(p);
			} catch {
				// Em uso ou sem acesso.
			}
		}
	}
	return r;
}
