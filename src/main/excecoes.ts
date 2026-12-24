import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { Ameaca, Excecao } from '../compartilhado/tipos.ts';
import { listaComSelo } from './confianca.ts';
import { Esperado } from './log.ts';

// O que a pessoa marcou como falso positivo. A confiança vale para o conteúdo exato do arquivo e para os sinais
// que ela viu: se o arquivo mudar, ou se aparecer um sinal novo, ele volta para a lista. Um rootkit que troque um
// arquivo confiável por outro com o mesmo nome não passa.

const lista = listaComSelo<Excecao>('excecoes.json', (e) =>
	typeof e.caminho === 'string' &&
	typeof e.codigo === 'string' &&
	/^[0-9a-f]{64}$/.test(e.codigo) &&
	Array.isArray(e.motivos) &&
	e.motivos.every((m) => typeof m === 'string') &&
	typeof e.quando === 'number'
		? {
				caminho: e.caminho,
				codigo: e.codigo,
				motivos: e.motivos,
				quando: e.quando,
				nota: typeof e.nota === 'string' ? e.nota : '',
			}
		: null,
);

export async function codigoDoArquivo(caminho: string): Promise<string> {
	const h = createHash('sha256');
	for await (const parte of fs.createReadStream(caminho)) h.update(parte as Buffer);
	return h.digest('hex');
}

export const listarExcecoes = () => lista.ler();
const mesmo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function confiar(a: Pick<Ameaca, 'caminho' | 'motivos'>, nota = '') {
	const nova: Excecao = {
		caminho: a.caminho,
		codigo: await codigoDoArquivo(a.caminho),
		motivos: a.motivos,
		quando: Date.now(),
		nota: nota.trim().slice(0, 500),
	};
	lista.por((x) => mesmo(x.caminho, a.caminho), nova);
}

/** A pessoa viu o item sem selo e disse que é dela. Vale para o arquivo como está agora. */
export async function confirmarExcecao(caminho: string) {
	const e = lista.ler().find((x) => mesmo(x.caminho, caminho));
	if (!e) throw new Esperado('Esse item não está mais na lista');
	await confiar(e, e.nota);
}

export const deixarDeConfiar = (caminho: string) => lista.tirar((x) => mesmo(x.caminho, caminho));

const MUDOU = 'Mudou desde que você marcou como falso positivo';

/** Tira da lista o que a pessoa já conferiu. O que mudou volta, com o motivo. */
export async function semConhecidos(itens: Ameaca[]): Promise<Ameaca[]> {
	const excecoes = lista.validos();
	if (!excecoes.length) return itens;
	const saida: Ameaca[] = [];
	for (const i of itens) {
		const e = excecoes.find((x) => mesmo(x.caminho, i.caminho));
		if (!e) {
			saida.push(i);
			continue;
		}
		const igual = (await codigoDoArquivo(i.caminho).catch(() => '')) === e.codigo;
		if (!igual) saida.push({ ...i, nivel: 'alto', motivos: [MUDOU, ...i.motivos] });
		else if (i.motivos.some((m) => !e.motivos.includes(m))) saida.push(i);
	}
	return saida;
}
