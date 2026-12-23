import fs from 'node:fs';
import path from 'node:path';
import { pastas } from './caminhos.ts';
import { registrarErro } from './log.ts';

/** Grava em um arquivo ao lado e troca no fim, para uma queda de energia nunca deixar o arquivo pela metade. */
export function gravarInteiro(arquivo: string, texto: string) {
	const novo = `${arquivo}.novo`;
	// Sem isto, um atalho posto aqui antes levaria a gravação para outro arquivo.
	fs.rmSync(novo, { force: true });
	const d = fs.openSync(novo, 'wx');
	try {
		fs.writeFileSync(d, texto);
		fs.fsyncSync(d);
	} finally {
		fs.closeSync(d);
	}
	for (let i = 1; ; i++) {
		try {
			fs.renameSync(novo, arquivo);
			return;
		} catch (erro) {
			// No Windows, o antivírus pode estar lendo o arquivo neste instante.
			if (i >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes((erro as NodeJS.ErrnoException).code ?? '')) throw erro;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * i);
		}
	}
}

/** Lê um arquivo escolhido pela pessoa. Mede e lê o mesmo arquivo aberto, para ele não ser trocado entre as duas coisas. */
export function lerAte(arquivo: string, maximo: number): string {
	const d = fs.openSync(arquivo, 'r');
	try {
		if (fs.fstatSync(d).size > maximo) throw new Error('O arquivo é grande demais');
		return fs.readFileSync(d, 'utf8');
	} finally {
		fs.closeSync(d);
	}
}

/** Cadeado ligado à conta do Windows, para o que é pessoal mas precisa ser lido com as senhas trancadas. */
interface Cadeado {
	fechar(texto: string): string;
	abrir(texto: string): string;
}
let cadeado: Cadeado | null = null;
export const usarCadeado = (c: Cadeado | null) => (cadeado = c);

/** O que `validar` recebe quando o arquivo existe, mas não foi o app que escreveu. */
const RECUSADO = { recusado: true };

/**
 * O mesmo que `guardado`, mas cifrado no disco. Um arquivo antigo, sem cifra, é cifrado na primeira leitura.
 * Com `soCifrado`, um arquivo sem cifra é recusado: é o certo para o que já nasceu cifrado, porque só um intruso escreveria assim.
 */
export function guardadoCifrado<T>(nome: string, validar: (bruto: unknown) => T, soCifrado = false) {
	const cru = guardado(nome, (b) => b);
	const gravar = (valor: T) => cru.gravar(cadeado ? { cifrado: cadeado.fechar(JSON.stringify(valor)) } : valor);
	return {
		ler(): T {
			const b = cru.ler();
			const { cifrado } = objeto(b);
			if (typeof cifrado === 'string') {
				try {
					if (!cadeado) throw new Error('A conta do Windows não abriu o cadeado');
					return validar(JSON.parse(cadeado.abrir(cifrado)));
				} catch (erro) {
					registrarErro(`abrir ${nome}`, erro);
					return validar(soCifrado ? RECUSADO : null);
				}
			}
			if (b !== null && cadeado && soCifrado) {
				registrarErro(`abrir ${nome}`, new Error('O arquivo foi trocado por um que o app não escreveu'));
				return validar(RECUSADO);
			}
			const valor = validar(b);
			if (b !== null && cadeado) gravar(valor);
			return valor;
		},
		gravar,
		apagar: cru.apagar,
	};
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
