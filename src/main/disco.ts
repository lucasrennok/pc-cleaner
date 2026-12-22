import fs from 'node:fs';
import path from 'node:path';

// Leitura de disco. Nunca entra em links e atalhos de pasta, para não contar nem mexer no que está em outro lugar.

export interface Medida {
	bytes: number;
	arquivos: number;
	ultimaMudanca: number | null;
}

function listar(pasta: string): fs.Dirent[] | null {
	try {
		return fs.readdirSync(pasta, { withFileTypes: true });
	} catch {
		return null;
	}
}

/** Soma o que há em uma pasta. Com `antesDe`, conta só os arquivos mais antigos que a data. */
export function medir(caminho: string, antesDe = Infinity): Medida {
	const m: Medida = { bytes: 0, arquivos: 0, ultimaMudanca: null };
	const contar = (st: fs.Stats) => {
		if (st.mtimeMs >= antesDe) return;
		m.bytes += st.size;
		m.arquivos++;
		m.ultimaMudanca = Math.max(m.ultimaMudanca ?? 0, st.mtimeMs);
	};
	try {
		const st = fs.lstatSync(caminho);
		if (st.isSymbolicLink()) return m;
		if (st.isFile()) {
			contar(st);
			return m;
		}
	} catch {
		return m;
	}
	const pilha = [caminho];
	while (pilha.length) {
		const pasta = pilha.pop()!;
		for (const e of listar(pasta) ?? []) {
			const p = path.join(pasta, e.name);
			if (e.isSymbolicLink()) continue;
			if (e.isDirectory()) pilha.push(p);
			else {
				try {
					contar(fs.lstatSync(p));
				} catch {
					// Sumiu ou está sem acesso: não entra na conta.
				}
			}
		}
	}
	return m;
}

/** Verdadeiro só quando dá para ler tudo e não há nenhum arquivo nem link dentro. */
export function estaVazia(pasta: string, nivel = 0): boolean {
	if (nivel > 40) return false;
	const itens = listar(pasta);
	return itens !== null && itens.every((e) => e.isDirectory() && !e.isSymbolicLink() && estaVazia(path.join(pasta, e.name), nivel + 1));
}

export function subpastas(pasta: string): string[] {
	return (listar(pasta) ?? []).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => path.join(pasta, e.name));
}

export interface Varredura {
	pastas: { caminho: string; bytes: number }[];
	arquivos: { caminho: string; bytes: number; mudadoEm: number }[];
	semAcesso: { caminho: string; motivo: string }[];
}

const MOTIVO: Record<string, string> = {
	EPERM: 'Protegida pelo Windows',
	EACCES: 'Protegida pelo Windows',
	EBUSY: 'Em uso por outro programa',
	ENOENT: 'Sumiu durante a leitura',
};
const porque = (erro: unknown) => MOTIVO[(erro as NodeJS.ErrnoException).code ?? ''] ?? 'O Windows não deixou ler';

/** Percorre um disco e guarda as pastas e os arquivos que passam do tamanho mínimo. */
export function varrer(raiz: string, minimoPasta: number, minimoArquivo: number, avisar: (texto: string) => void): Varredura {
	const v: Varredura = { pastas: [], arquivos: [], semAcesso: [] };
	let ultimoAviso = 0;
	const entrar = (pasta: string): number => {
		let itens: fs.Dirent[];
		try {
			itens = fs.readdirSync(pasta, { withFileTypes: true });
		} catch (erro) {
			v.semAcesso.push({ caminho: pasta, motivo: porque(erro) });
			return 0;
		}
		if (Date.now() - ultimoAviso > 200) {
			ultimoAviso = Date.now();
			avisar(pasta);
		}
		let total = 0;
		for (const e of itens) {
			const p = path.join(pasta, e.name);
			if (e.isSymbolicLink()) continue;
			if (e.isDirectory()) {
				total += entrar(p);
				continue;
			}
			try {
				const st = fs.lstatSync(p);
				total += st.size;
				if (st.size >= minimoArquivo) v.arquivos.push({ caminho: p, bytes: st.size, mudadoEm: st.mtimeMs });
			} catch (erro) {
				v.semAcesso.push({ caminho: p, motivo: porque(erro) });
			}
		}
		if (total >= minimoPasta) v.pastas.push({ caminho: pasta, bytes: total });
		return total;
	};
	entrar(raiz);
	v.pastas.sort((a, b) => b.bytes - a.bytes);
	v.arquivos.sort((a, b) => b.bytes - a.bytes);
	return v;
}
