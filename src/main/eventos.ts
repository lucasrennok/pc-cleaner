import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AbaDestino, Evento, NovoEvento } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { gravarInteiro } from './guardar.ts';
import { registrarErro } from './log.ts';

// As notificações do app. Ficam até a pessoa apagar, com um teto para o arquivo não crescer para sempre.

const LIMITE = 2000;
const arquivo = () => path.join(pastas.dados, 'eventos.jsonl');

/** Para onde a notificação leva quando ela mesma não diz. */
const DESTINO: Record<Evento['tipo'], AbaDestino | null> = {
	usb: 'usb',
	navegador: 'navegadores',
	programa: 'programas',
	inicializacao: 'inicializacao',
	arquivo: 'ameacas',
	rede: 'rede',
	ataque: 'firewall',
	atualizacao: 'atualizacoes',
	app: null,
	jogo: 'otimizacao',
	temperatura: 'temperaturas',
	defesa: 'seguranca',
	espiao: 'seguranca',
	vazamento: 'senhas',
	backup: 'backups',
	integridade: 'integridade',
	disco: 'hardware',
};

let memoria: { arquivo: string; lista: Evento[] } | null = null;

/** Do mais novo para o mais antigo. */
export function lerEventos(): Evento[] {
	if (memoria?.arquivo === arquivo()) return memoria.lista;
	let lista: Evento[] = [];
	try {
		lista = fs
			.readFileSync(arquivo(), 'utf8')
			.split('\n')
			.filter(Boolean)
			.flatMap((l) => {
				try {
					const e = JSON.parse(l) as Partial<Evento> & Pick<Evento, 'quando' | 'tipo' | 'gravidade' | 'titulo' | 'detalhe'>;
					return [
						{
							...e,
							// Versões antigas do app não guardavam estes campos.
							id: e.id ?? createHash('sha1').update(l).digest('hex').slice(0, 16),
							lida: e.lida === true,
							aba: e.aba ?? DESTINO[e.tipo] ?? null,
							alvo: e.alvo ?? '',
						},
					];
				} catch {
					return [];
				}
			})
			.reverse();
	} catch {
		// Ainda não há nenhuma.
	}
	memoria = { arquivo: arquivo(), lista };
	return lista;
}

function gravar(lista: Evento[]) {
	memoria = { arquivo: arquivo(), lista };
	gravarInteiro(
		arquivo(),
		[...lista]
			.reverse()
			.map((x) => JSON.stringify(x) + '\n')
			.join(''),
	);
}

export function anotarEvento(e: NovoEvento): Evento {
	const evento: Evento = { id: randomUUID(), quando: Date.now(), lida: false, aba: DESTINO[e.tipo], alvo: '', ...e };
	try {
		const lista = [evento, ...lerEventos()];
		if (lista.length > LIMITE + 200) gravar(lista.slice(0, LIMITE));
		else {
			fs.appendFileSync(arquivo(), JSON.stringify(evento) + '\n');
			memoria = { arquivo: arquivo(), lista };
		}
	} catch (erro) {
		registrarErro('gravar notificação', erro);
	}
	return evento;
}

export function marcarEventos(ids: string[], lida: boolean) {
	const quais = new Set(ids);
	gravar(lerEventos().map((e) => (quais.has(e.id) ? { ...e, lida } : e)));
}

export function apagarEventos(ids: string[]) {
	const quais = new Set(ids);
	gravar(lerEventos().filter((e) => !quais.has(e.id)));
}
