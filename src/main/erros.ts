import fs from 'node:fs';
import type { ErroRegistrado } from '../compartilhado/tipos.ts';
import { arquivoErros, arquivoLog } from './caminhos.ts';
import { explicar } from './erros-conhecidos.ts';

const LIMITE = 300;

/** Os erros mais novos primeiro. Os iguais e seguidos viram um só, com a contagem. */
export function listarErros(): ErroRegistrado[] {
	let linhas: string[];
	try {
		linhas = fs.readFileSync(arquivoErros(), 'utf8').split('\n').filter(Boolean).slice(-2000).reverse();
	} catch {
		return [];
	}
	const saida: ErroRegistrado[] = [];
	for (const l of linhas) {
		let e: { quando: number; onde: string; detalhe: string };
		try {
			e = JSON.parse(l) as typeof e;
		} catch {
			continue;
		}
		if (typeof e?.detalhe !== 'string') continue;
		const primeira = e.detalhe.split('\n')[0]!;
		const igual = saida.find((x) => x.onde === e.onde && x.detalhe.split('\n')[0] === primeira);
		if (igual) {
			igual.vezes++;
			continue;
		}
		if (saida.length >= LIMITE) break;
		const x = explicar(e.detalhe);
		saida.push({
			quando: e.quando,
			onde: e.onde,
			titulo: x?.titulo ?? primeira.replace(/^\w*Error: /, ''),
			dica: x?.dica ?? '',
			codigo: x?.codigo ?? '',
			detalhe: e.detalhe,
			vezes: 1,
		});
	}
	return saida;
}

export const limparErros = () => fs.rmSync(arquivoErros(), { force: true });

/** O fim do logs.txt, como está no disco. */
export function lerLogBruto(limite = 200_000): string {
	try {
		const texto = fs.readFileSync(arquivoLog(), 'utf8');
		return texto.length > limite ? texto.slice(texto.indexOf('\n', texto.length - limite) + 1) : texto;
	} catch {
		return '';
	}
}
