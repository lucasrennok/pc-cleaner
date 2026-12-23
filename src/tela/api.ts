import type { Api, Progresso } from '../compartilhado/tipos.ts';

interface Ponte {
	chamar(metodo: string, ...args: unknown[]): Promise<{ ok: true; valor: unknown } | { ok: false; erro: string }>;
	aoIr(ouvir: () => void): () => void;
	aoMudarConfig(ouvir: () => void): () => void;
	aoProgredir(ouvir: (p: Progresso) => void): () => void;
}
declare global {
	interface Window {
		ponte: Ponte;
	}
}

export const api = new Proxy({} as Api, {
	get:
		(_alvo, metodo: string) =>
		async (...args: unknown[]) => {
			const r = await window.ponte.chamar(metodo, ...args);
			if (!r.ok) throw new Error(r.erro);
			return r.valor;
		},
});

export const aoIr = (ouvir: () => void) => window.ponte.aoIr(ouvir);
export const aoMudarConfig = (ouvir: () => void) => window.ponte.aoMudarConfig(ouvir);
export const aoProgredir = (ouvir: (p: Progresso) => void) => window.ponte.aoProgredir(ouvir);
