import fs from 'node:fs';
import path from 'node:path';
import type { Extensao } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { CATALOGO } from './catalogo.ts';
import { medir } from './disco.ts';
import type { Manifesto } from './loja-vscode.ts';

const pastaExtensoes = () => path.join(pastas.casa, '.vscode', 'extensions');
export const ID_EXTENSAO = /^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9._-]*$/i;

const lerJson = (arquivo: string): Record<string, unknown> => {
	try {
		return JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
	} catch {
		return {};
	}
};

interface Registro {
	identifier?: { id?: string };
	version?: string;
	relativeLocation?: string;
	metadata?: { installedTimestamp?: number; source?: string };
}

export type ExtensaoLida = Omit<Extensao, 'seguranca' | 'nova'> & { manifesto: Manifesto };

function lerIndice(): Registro[] {
	const indice = path.join(pastaExtensoes(), 'extensions.json');
	if (!fs.existsSync(indice)) return [];
	return (JSON.parse(fs.readFileSync(indice, 'utf8')) as Registro[]).filter((r) => ID_EXTENSAO.test(r.identifier?.id ?? ''));
}
export const temExtensao = (id: string) => lerIndice().some((r) => r.identifier!.id === id);

/** Mede cada extensão. São milhares de arquivos, então roda na outra thread. */
export function lerExtensoes(): ExtensaoLida[] {
	return lerIndice()
		.map((r) => {
			const id = r.identifier!.id!;
			const pasta = path.join(pastaExtensoes(), path.basename(r.relativeLocation ?? `${id}-${r.version}`));
			const pacote = lerJson(path.join(pasta, 'package.json'));
			const textos = lerJson(path.join(pasta, 'package.nls.json'));
			// Algumas extensões guardam os textos em outro arquivo: "%description%"
			const texto = (v: unknown) => {
				const s = typeof v === 'string' ? v : '';
				const t = /^%(.+)%$/.test(s) ? textos[s.slice(1, -1)] : s;
				return typeof t === 'string' ? t : typeof t === 'object' && t !== null && 'message' in t ? String(t.message) : '';
			};
			const [sugestao, motivo] = CATALOGO[id.toLowerCase()] ?? (['avaliar', ''] as const);
			const inicio = Array.isArray(pacote.activationEvents) ? pacote.activationEvents : [];
			return {
				id,
				manifesto: {
					executa: typeof pacote.main === 'string' || typeof pacote.browser === 'string',
					sempre: inicio.includes('*') || inicio.includes('onStartupFinished'),
					deFora: r.metadata?.source === 'vsix',
				},
				nome: texto(pacote.displayName) || id,
				descricao: texto(pacote.description),
				versao: r.version ?? '',
				bytes: medir(pasta).bytes,
				atualizadaEm: r.metadata?.installedTimestamp ?? null,
				sugestao,
				motivo,
			};
		})
		.sort((a, b) => b.bytes - a.bytes);
}
