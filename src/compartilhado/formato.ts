const UNIDADES = ['B', 'KB', 'MB', 'GB', 'TB'];

export function tamanho(bytes: number): string {
	let valor = bytes;
	let u = 0;
	while (valor >= 1024 && u < UNIDADES.length - 1) {
		valor /= 1024;
		u++;
	}
	return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: valor < 10 && u > 1 ? 1 : 0 })} ${UNIDADES[u]}`;
}

export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** "2026-12-23" no fuso da pessoa. O toISOString usa o de Londres, e à noite no Brasil já seria amanhã. */
export function diaDe(d: Date): string {
	const n = (v: number) => String(v).padStart(2, '0');
	return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}`;
}

/** Letras invisíveis que mudam a ordem do texto. Com elas, "fotogpj.exe" aparece como "fotoexe.jpg". */
export const DISFARCE = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;
/** O texto como ele é de verdade, com um sinal no lugar de cada letra invisível. */
export const semDisfarce = (t: string) => t.replace(DISFARCE, '\u25a1').replace(CONTROLE, '\u25a1');
