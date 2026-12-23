import fs from 'node:fs';
import { semDisfarce } from '../compartilhado/formato.ts';
import { arquivoErros, arquivoLog } from './caminhos.ts';
import { explicar } from './erros-conhecidos.ts';

const LIMITE = 2 * 1024 * 1024;

/** Não é defeito: é um recado para a pessoa, como "espere terminar". Fica fora da aba Erros. */
export class Esperado extends Error {}

function acrescentar(arquivo: string, linha: string) {
	try {
		const d = fs.openSync(arquivo, 'a');
		let cheio = false;
		try {
			fs.writeSync(d, linha);
			cheio = fs.fstatSync(d).size > LIMITE;
		} finally {
			fs.closeSync(d);
		}
		if (cheio) fs.renameSync(arquivo, `${arquivo}.antigo`);
	} catch {
		// Sem onde registrar: não derruba o app por causa do log.
	}
}
/** Quem escolhe o nome de um arquivo não pode escrever uma linha falsa no registro. */
const umaEntrada = (t: string) => semDisfarce(t).replace(/\r?\n|\r/g, '\r\n    ');
const escrever = (nivel: string, mensagem: string) =>
	acrescentar(arquivoLog(), `${new Date().toISOString()} [${nivel}] ${umaEntrada(mensagem)}\r\n`);

/** A mensagem com a causa escondida atrás dela, que é onde costuma estar o motivo de verdade. */
export function bruto(erro: unknown): string {
	if (!(erro instanceof Error)) return String(erro);
	const causa = erro.cause ? `\nCausa: ${bruto(erro.cause)}` : '';
	const codigo = (erro as NodeJS.ErrnoException).code;
	return `${erro.stack ?? erro.message}${codigo ? `\nCódigo: ${codigo}` : ''}${causa}`;
}

/** Texto para mostrar: a explicação, quando o erro é conhecido, ou a própria mensagem. */
export function textoDoErro(erro: unknown): string {
	const mensagem = erro instanceof Error ? erro.message : String(erro);
	if (erro instanceof Esperado) return mensagem;
	const e = explicar(bruto(erro));
	return e ? `${e.titulo}. ${e.dica}${e.codigo ? ` (${e.codigo})` : ''}` : mensagem;
}

export const registrarInfo = (mensagem: string) => escrever('info', mensagem);

export function registrarErro(onde: string, erro: unknown) {
	const detalhe = bruto(erro);
	if (erro instanceof Esperado) {
		escrever('info', `${onde}: ${erro.message}`);
		return;
	}
	escrever('erro', `${onde}: ${detalhe}`);
	acrescentar(arquivoErros(), JSON.stringify({ quando: Date.now(), onde, detalhe: detalhe.slice(0, 8000) }) + '\n');
}
