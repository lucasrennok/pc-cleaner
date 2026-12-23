import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { ambienteDosFilhos } from './ambiente.ts';
import { pastas } from './caminhos.ts';
import { codigosDoPacote, conferirScript } from './integridade.ts';
import type { Movido } from './backup.ts';
import type { ResultadoIsca } from '../compartilhado/tipos.ts';
import type { Medida, Varredura } from './disco.ts';
import type { ExtensaoLida } from './extensoes-lidas.ts';
import { dadosDoSelo } from './selo.ts';
import type { Pedido } from './trabalhador.ts';

interface Respostas {
	medir: Medida[];
	extensoes: ExtensaoLida[];
	vazias: string[];
	varrer: Varredura;
	mover: Movido;
	restaurar: { feitos: number; avisos: string[] };
	excluir: number;
	isca: ResultadoIsca;
}
type RespostaDe<P extends Pedido> = Respostas[P['tipo']];

/** Lê e muda o disco em outra thread. */
export function noTrabalhador<P extends Pedido>(pedido: P, avisar: (texto: string) => void = () => {}): Promise<RespostaDe<P>> {
	return new Promise((resolver, rejeitar) => {
		const w = new Worker(pastas.trabalhador, { workerData: { pedido, pastas, selo: dadosDoSelo() } });
		w.on('message', (m: { progresso?: string; resultado?: RespostaDe<P>; erro?: string }) => {
			if (m.erro) rejeitar(new Error(m.erro));
			if (m.progresso) avisar(m.progresso);
			if (m.resultado !== undefined) resolver(m.resultado);
		});
		w.on('error', rejeitar);
		w.on('exit', (codigo) => codigo !== 0 && rejeitar(new Error(`A operação no disco parou (código ${codigo})`)));
	});
}

export interface Processo {
	fim: Promise<{ codigo: number; saida: string }>;
	/** Encerra o programa e os que ele abriu. */
	parar(): Promise<void>;
}

export interface OpcoesDeProcesso {
	aoFalar?: (texto: string) => void;
	verbatim?: boolean;
	/** Vai pela entrada padrão. */
	entrada?: string;
	/** Só o que é do Windows no caminho e nos módulos. */
	restrito?: boolean;
}
export function iniciar(programa: string, args: string[], o: OpcoesDeProcesso = {}): Processo {
	const p = spawn(programa, args, {
		windowsHide: true,
		windowsVerbatimArguments: o.verbatim === true,
		env: ambienteDosFilhos(o.restrito === true),
		stdio: [o.entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
	});
	p.stdin?.on('error', () => {});
	p.stdin?.end(o.entrada);
	let saida = '';
	const fim = new Promise<{ codigo: number; saida: string }>((resolver, rejeitar) => {
		for (const s of [p.stdout!, p.stderr!]) {
			s.setEncoding('utf8');
			s.on('data', (d: string) => {
				saida += d;
				o.aoFalar?.(d);
			});
		}
		p.on('error', rejeitar);
		p.on('close', (codigo) => resolver({ codigo: codigo ?? -1, saida }));
	});
	return {
		fim,
		async parar() {
			if (p.exitCode !== null || !p.pid) return;
			if (process.platform === 'win32')
				await rodar(path.join(pastas.windows, 'System32', 'taskkill.exe'), ['/PID', String(p.pid), '/T', '/F']).catch(() => {});
			p.kill();
		},
	};
}

export const rodar = (programa: string, args: string[], verbatim = false) => iniciar(programa, args, { verbatim }).fim;

/** O PowerShell 5.1 às vezes grava uma lista como { value: [...], Count: n }. Desfaz isso. */
export function desembrulhar(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(desembrulhar);
	if (typeof v !== 'object' || v === null) return v;
	const o = v as Record<string, unknown>;
	if (Array.isArray(o.value) && typeof o.Count === 'number' && Object.keys(o).length === 2) return o.value.map(desembrulhar);
	return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, desembrulhar(x)]));
}

export const powershell = () => path.join(pastas.windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** Caminho de um script de src/ps, já conferido. O comum.ps1 é usado pelos outros, então vale para os dois. */
export function caminhoDoScript(nome: string): string {
	const codigos = codigosDoPacote();
	const arquivo = path.join(pastas.scripts, `${nome}.ps1`);
	conferirScript(arquivo, nome, codigos);
	// Os que são chamados de dentro dele também contam.
	for (const n of nome === 'sensores' ? ['marcas'] : ['comum']) conferirScript(path.join(pastas.scripts, `${n}.ps1`), n, codigos);
	return arquivo;
}

const MIN = 60_000;
/** Só os que leem. Um que muda o PC, ou que espera a pessoa em uma janela, nunca é interrompido no meio. */
const PRAZO: Record<string, number> = { 'windows-update': 20 * MIN, drivers: 20 * MIN, ameacas: 15 * MIN, vigiados: 15 * MIN };
/** O que estes abrem herda o ambiente, e um instalador precisa do normal. */
const ABRE_PROGRAMAS = new Set(['desinstalar', 'programas-jogo', 'reabrir-admin']);
const SEM_PRAZO = new Set([
	'ajustes',
	'desinstalar',
	'encerrar',
	'firewall-aplicar',
	'placa-jogo',
	'ponto-restauracao',
	'programas-jogo',
	'reabrir-admin',
	'registro-aplicar',
	'selo',
]);
export const prazoDe = (nome: string) => (SEM_PRAZO.has(nome) ? null : (PRAZO[nome] ?? 5 * MIN));

/** O comum.ps1 escreve a resposta assim, para o que outro comando disser no meio não atrapalhar. */
const RESPOSTA = /<<PCC:([A-Za-z0-9+/=]*)>>/g;

/**
 * Roda um dos scripts de src/ps. A entrada e a saída são JSON pelos canais do próprio processo. Não passam pela linha de
 * comando, para nomes nunca serem lidos como comando, nem por arquivos, que outro programa poderia trocar no caminho.
 */
export async function script<T>(nome: string, entrada: unknown = null): Promise<T> {
	const p = iniciar(
		powershell(),
		['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', caminhoDoScript(nome), '-Entrada', 'canal', '-Saida', 'canal'],
		{ entrada: JSON.stringify(entrada), restrito: !ABRE_PROGRAMAS.has(nome) },
	);
	const prazo = prazoDe(nome);
	let passou = false;
	// Uma parte do Windows pode travar e nunca responder. Sem isto, a análise ficaria rodando para sempre.
	const relogio =
		prazo === null
			? undefined
			: setTimeout(() => {
					passou = true;
					void p.parar();
				}, prazo);
	try {
		const { codigo, saida } = await p.fim;
		if (passou) throw new Error(`O Windows demorou demais para responder (${nome}). Tente de novo ou reinicie o PC.`);
		const resposta = [...saida.matchAll(RESPOSTA)].at(-1)?.[1];
		if (resposta === undefined) throw new Error(`O script ${nome} falhou (código ${codigo}): ${saida.trim().slice(0, 1000)}`);
		return desembrulhar(JSON.parse(Buffer.from(resposta, 'base64').toString('utf8'))) as T;
	} finally {
		clearTimeout(relogio);
	}
}

/** Versões antigas passavam os dados por arquivos, que podem ter ficado para trás. */
export function limparPassagem() {
	try {
		for (const n of fs.readdirSync(pastas.dados))
			if (/^(tmp-[0-9a-f-]{36}-(entrada|saida)\.json|fps-[0-9a-f-]{36}\.csv)$/.test(n))
				fs.rmSync(path.join(pastas.dados, n), { force: true });
	} catch {
		// Fica para a próxima vez.
	}
}

/** Nomes dos programas abertos agora, em minúsculas (chrome.exe, code.exe...). */
export async function processosAbertos(): Promise<Set<string>> {
	const { codigo, saida } = await rodar(path.join(pastas.windows, 'System32', 'tasklist.exe'), ['/fo', 'csv', '/nh']);
	if (codigo !== 0) throw new Error('Não deu para ver quais programas estão abertos');
	return new Set([...saida.matchAll(/^"([^"]+)"/gm)].map((m) => m[1]!.toLowerCase()));
}
