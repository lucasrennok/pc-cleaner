import fs from 'node:fs';
import path from 'node:path';
import { pastas } from './caminhos.ts';
import { registrarErro } from './log.ts';

/** Grava em um arquivo ao lado e troca no fim, para uma queda de energia nunca deixar o arquivo pela metade. */
export function gravarInteiro(arquivo: string, texto: string) {
	const novo = `${arquivo}.novo`;
	const d = fs.openSync(novo, 'w');
	try {
		fs.writeFileSync(d, texto);
		fs.fsyncSync(d);
	} finally {
		fs.closeSync(d);
	}
	fs.renameSync(novo, arquivo);
}

/** Um arquivo JSON pequeno na pasta de dados do app. */
export function guardado<T>(nome: string, validar: (bruto: unknown) => T) {
	const arquivo = () => path.join(pastas.dados, nome);
	return {
		ler(): T {
			try {
				return validar(JSON.parse(fs.readFileSync(arquivo(), 'utf8')));
			} catch (erro) {
				if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') registrarErro(`ler ${nome}`, erro);
				return validar(null);
			}
		},
		gravar: (valor: T) => gravarInteiro(arquivo(), JSON.stringify(valor, null, '\t')),
		apagar: () => fs.rmSync(arquivo(), { force: true }),
	};
}

export const objeto = (v: unknown) => (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
export const textos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
