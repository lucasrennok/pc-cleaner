import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pastas } from './caminhos.ts';
import { guardado, guardadoCifrado, objeto } from './guardar.ts';

// As listas do que a pessoa disse conhecer são arquivos na conta dela. Um vírus que se escrevesse ali sumiria dos avisos.
// Por isso cada item leva um selo, feito com uma chave cifrada pela conta do Windows. Item sem selo certo não vale.

const NOME = 'chave-das-listas.json';
const guarda = guardadoCifrado(NOME, (b): string => (typeof b === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(b) ? b : ''), true);
let memoria: { arquivo: string; chave: Buffer } | null = null;

/** Falso só antes da primeira vez, quando os itens que existem são de uma versão antiga do app. */
export const temChave = () => fs.existsSync(path.join(pastas.dados, NOME));

function chave(): Buffer {
	const arquivo = path.join(pastas.dados, NOME);
	if (memoria?.arquivo === arquivo) return memoria.chave;
	let texto = temChave() ? guarda.ler() : '';
	if (!texto) {
		texto = randomBytes(32).toString('base64');
		guarda.gravar(texto);
	}
	memoria = { arquivo, chave: Buffer.from(texto, 'base64') };
	return memoria.chave;
}
/** Cria a chave se ainda não existe. */
export const garantirChave = () => void chave();
export const esquecerChave = () => (memoria = null);

const conta = (lista: string, item: object) =>
	createHmac('sha256', chave())
		.update(`${lista}\n${JSON.stringify(item)}`)
		.digest();

function semSelo<T extends object>(item: T): T {
	const copia = { ...item } as T & { selo?: string };
	delete copia.selo;
	return copia;
}

/** `lista` entra na conta para um item não poder ser levado de uma lista para outra. */
export function comSelo<T extends object>(lista: string, item: T): T & { selo: string } {
	const resto = semSelo(item);
	return { ...resto, selo: conta(lista, resto).toString('base64') };
}
export function seloCerto(lista: string, item: object): boolean {
	const { selo, ...resto } = item as { selo?: unknown };
	if (typeof selo !== 'string') return false;
	const a = Buffer.from(selo, 'base64');
	const b = conta(lista, resto);
	return a.length === b.length && timingSafeEqual(a, b);
}

export interface ComSituacao {
	/** Sem isto, foi a pessoa que pôs. Antiga: de antes do selo. Intrusa: apareceu sem ninguém clicar no app. */
	situacao?: 'antiga' | 'intrusa';
}
/** Uma lista em que só vale o que passou pelo app. `limpar` aceita qualquer coisa e devolve só os campos conhecidos, ou null. */
export function listaComSelo<T extends ComSituacao>(arquivo: string, limpar: (bruto: Record<string, unknown>) => T | null) {
	type Guardado = T & { selo?: string };
	const g = guardado(arquivo, (b): Guardado[] =>
		(Array.isArray(b) ? b : []).flatMap((x) => {
			const o = objeto(x);
			const item = limpar(o);
			if (!item) return [];
			if (o.situacao === 'antiga') item.situacao = 'antiga';
			return [typeof o.selo === 'string' ? { ...item, selo: o.selo } : item];
		}),
	);
	function ler(): T[] {
		let itens = g.ler();
		if (itens.length && !temChave()) {
			// Primeira vez com selo: o app não tem como saber quem pôs estes, então pede para a pessoa confirmar.
			itens = itens.map((e) => comSelo<T>(arquivo, { ...e, situacao: 'antiga' }));
			g.gravar(itens);
		}
		return itens.map((e) => {
			const certo = seloCerto(arquivo, e);
			const resto = semSelo(e);
			return (certo ? resto : { ...resto, situacao: 'intrusa' }) as T;
		});
	}
	return {
		ler,
		/** Só estes valem. */
		validos: () => ler().filter((e) => !e.situacao),
		/** Troca o que `sai` disser por um item novo, com selo. Os outros ficam como estavam. */
		por(sai: (e: T) => boolean, item: T) {
			ler();
			g.gravar([...g.ler().filter((e) => !sai(e)), comSelo<T>(arquivo, item)]);
		},
		tirar: (sai: (e: T) => boolean) => g.gravar(g.ler().filter((e) => !sai(e))),
	};
}
