import { createHmac, timingSafeEqual } from 'node:crypto';

// A lista de cada backup é um arquivo na conta da pessoa, que um vírus sem permissão consegue mudar. Restaurada como
// administrador, uma lista forjada gravaria um programa ou uma entrada do registro onde o vírus não consegue. Por isso cada
// linha escrita como administrador leva um selo, feito com uma chave que só administradores leem.

let chave: Buffer | null = null;
let administrador = false;
export const comoAdministrador = () => administrador;
export const usarSelo = (c: Buffer | null, admin: boolean) => {
	chave = c;
	administrador = admin;
};
/** Para a outra thread, que não vê estas variáveis. */
export const dadosDoSelo = () => ({ chave: chave && chave.toString('base64'), administrador });
export const receberSelo = (d: ReturnType<typeof dadosDoSelo> | undefined) =>
	usarSelo(d?.chave ? Buffer.from(d.chave, 'base64') : null, d?.administrador === true);

const conta = (id: string, item: object) =>
	createHmac('sha256', chave!)
		.update(`${id}\n${JSON.stringify(item)}`)
		.digest();

export const selar = <T extends object>(id: string, item: T): T & { selo?: string } =>
	chave ? { ...item, selo: conta(id, item).toString('base64') } : item;

/** Sem administrador, o próprio Windows já impede de mexer onde não deve. */
export function seloVale(id: string, item: { selo?: unknown }): boolean {
	if (!administrador) return true;
	const { selo, ...resto } = item;
	if (!chave || typeof selo !== 'string') return false;
	const a = Buffer.from(selo, 'base64');
	const b = conta(id, resto);
	return a.length === b.length && timingSafeEqual(a, b);
}
