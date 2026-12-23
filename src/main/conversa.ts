import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { ambienteDosFilhos } from './ambiente.ts';
import { caminhoDoScript, powershell } from './executar.ts';
import { registrarErro } from './log.ts';

// Scripts que ficam abertos e conversam por linhas JSON. Abrir um PowerShell por leitura gastaria mais que a leitura.

const abrir = (nome: string) =>
	spawn(powershell(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', caminhoDoScript(nome)], {
		windowsHide: true,
		env: ambienteDosFilhos(true),
		stdio: ['pipe', 'pipe', 'pipe'],
	});

export interface Conversa {
	pedir(pedido: unknown): Promise<unknown>;
	/** Fecha a entrada e espera o script desfazer o que fez. */
	fechar(): Promise<void>;
}

export function conversar(nome: string, aoLer?: (linha: unknown) => void, aoSair?: () => void): Conversa {
	const p = abrir(nome);
	let esperando: { ok(v: unknown): void; falha(e: Error): void } | null = null;
	let erros = '';
	let fechado = false;
	let respondeu = false;
	p.stderr.setEncoding('utf8');
	p.stderr.on('data', (d) => (erros = (erros + d).slice(-2000)));
	p.stdin.on('error', () => {});
	createInterface({ input: p.stdout }).on('line', (l) => {
		try {
			const v = JSON.parse(l) as unknown;
			respondeu = true;
			if (aoLer) aoLer(v);
			else esperando?.ok(v);
		} catch (erro) {
			registrarErro(`resposta de ${nome}`, erro);
		}
	});
	const acabou = new Promise<void>((ok) => {
		const fim = (motivo: string) => {
			if (fechado) return;
			fechado = true;
			if (erros.trim()) registrarErro(`script ${nome}`, erros.trim());
			esperando?.falha(new Error(motivo));
			ok();
			aoSair?.();
		};
		p.on('error', (e) => fim(e.message));
		p.on('close', () => fim(`O script ${nome} parou`));
	});
	return {
		pedir(pedido) {
			if (fechado) return Promise.reject(new Error(`O script ${nome} parou`));
			return new Promise((ok, falha) => {
				// A primeira resposta demora mais, porque o PowerShell ainda está abrindo. Depois, um teste de estresse não
				// pode ficar meio minuto sem ninguém olhando a temperatura.
				const t = setTimeout(() => falha(new Error('Os sensores não responderam a tempo')), respondeu ? 10_000 : 30_000);
				esperando = {
					ok: (v) => (clearTimeout(t), ok(v)),
					falha: (e) => (clearTimeout(t), falha(e)),
				};
				p.stdin.write(JSON.stringify(pedido) + '\n');
			});
		},
		async fechar() {
			p.stdin.end();
			await Promise.race([acabou, new Promise((ok) => setTimeout(ok, 6000))]);
			if (!fechado) p.kill();
		},
	};
}

/** Manda um texto pela entrada padrão, sem passar por arquivo nem pela linha de comando. */
export function enviarTexto(nome: string, texto: string): Promise<void> {
	return new Promise((ok, falha) => {
		const p = abrir(nome);
		p.on('error', falha);
		p.stdin.on('error', () => {});
		p.stdout.resume();
		p.stderr.resume();
		p.on('close', (c) => (c === 0 ? ok() : falha(new Error('O Windows não deixou copiar. Tente de novo.'))));
		p.stdin.end(texto);
	});
}
