import { spawn } from 'node:child_process';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import type { AlvoEstresse } from '../compartilhado/tipos.ts';

/** Um núcleo fica livre para o app conseguir medir e parar a tempo. */
const CONTA = 'let x = 1.1; for (;;) { x = Math.sqrt(x * 1.0000001 + Math.sin(x) * Math.cos(x)) + 1; }';

export function carregar(alvo: AlvoEstresse, janelaDaPlaca: { exe: string; args: string[] }) {
	const threads =
		alvo === 'placa' ? [] : Array.from({ length: Math.max(1, os.cpus().length - 1) }, () => new Worker(CONTA, { eval: true }));
	const janela =
		alvo === 'processador'
			? null
			: spawn(janelaDaPlaca.exe, [...janelaDaPlaca.args, '--estresse-placa', `--pai=${process.pid}`], { stdio: 'ignore' });
	janela?.on('error', () => {});
	return {
		parar() {
			for (const t of threads) void t.terminate();
			janela?.kill();
		},
	};
}
