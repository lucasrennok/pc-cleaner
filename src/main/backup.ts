import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Backup, DetalheBackup, TipoBackup } from '../compartilhado/tipos.ts';
import { pastaBackups, pastas } from './caminhos.ts';
import { medir } from './disco.ts';
import { Esperado, registrarErro, textoDoErro } from './log.ts';
import { comoAdministrador, seloVale, selar } from './selo.ts';
import { lugarReal, lugarRealDoItem, motivoProtegidoDeVerdade } from './protecao.ts';

// Um backup é uma pasta com:
//   ficha.json      título, data e validade
//   itens.jsonl     uma linha por item, gravada ANTES de mexer nele
//   arquivos/       os arquivos, renomeados para números
// Arquivos de outros discos ficam em <disco>\.pc-cleaner-backups\<id>, porque mover dentro do mesmo
// disco é instantâneo e não gasta espaço extra.

export type Item = { selo?: string } & (
	| { tipo: 'arquivo'; origem: string; destino: string; bytes: number }
	| { tipo: 'registro'; origem: string; dados: unknown }
	| { tipo: 'extensao'; origem: string; versao: string }
	| { tipo: 'programa'; origem: string; versao: string; empresa: string }
);

interface Ficha {
	id: string;
	tipo: TipoBackup;
	titulo: string;
	criadoEm: number;
	venceEm: number;
}

const ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const DIA = 86_400_000;

function pastaDo(id: string) {
	if (!ID.test(id)) throw new Error('Backup inválido');
	return path.join(pastaBackups(), id);
}

const arqFicha = (id: string) => path.join(pastaDo(id), 'ficha.json');
const arqItens = (id: string) => path.join(pastaDo(id), 'itens.jsonl');

export function criarBackup(tipo: TipoBackup, titulo: string, dias: number): string {
	const agora = new Date();
	const n = (v: number) => String(v).padStart(2, '0');
	const data = `${agora.getFullYear()}${n(agora.getMonth() + 1)}${n(agora.getDate())}`;
	const hora = `${n(agora.getHours())}${n(agora.getMinutes())}${n(agora.getSeconds())}`;
	const id = `${data}-${hora}-${randomBytes(3).toString('hex')}`;
	fs.mkdirSync(pastaDo(id), { recursive: true });
	const ficha: Ficha = { id, tipo, titulo, criadoEm: agora.getTime(), venceEm: agora.getTime() + dias * DIA };
	fs.writeFileSync(arqFicha(id), JSON.stringify(ficha));
	fs.writeFileSync(arqItens(id), '');
	return id;
}

export const anotar = (id: string, item: Item) => fs.appendFileSync(arqItens(id), JSON.stringify(selar(id, item)) + '\n');

export function lerItens(id: string): Item[] {
	const itens: Item[] = [];
	for (const linha of fs.readFileSync(arqItens(id), 'utf8').split('\n')) {
		if (!linha) continue;
		try {
			itens.push(JSON.parse(linha) as Item);
		} catch {
			// Só a última linha pode estar cortada, se o PC desligou no meio. Esse item não chegou a ser movido.
		}
	}
	return itens;
}

export function gravarItens(id: string, itens: Item[]) {
	const novo = `${arqItens(id)}.novo`;
	fs.writeFileSync(novo, itens.map((i) => JSON.stringify(i) + '\n').join(''));
	fs.renameSync(novo, arqItens(id));
}

function pastaDosArquivos(id: string, origem: string) {
	const raiz = path.parse(path.resolve(origem)).root;
	const mesmoDisco = raiz.toLowerCase() === path.parse(path.resolve(pastaBackups())).root.toLowerCase();
	return mesmoDisco ? path.join(pastaDo(id), 'arquivos') : path.join(raiz, '.pc-cleaner-backups', id);
}

export interface Opcoes {
	/** Mexe só em arquivos mais antigos que esta data. */
	antesDe?: number;
	/** Esvazia a pasta, mas deixa ela no lugar. */
	manterPasta?: boolean;
}

export interface Movido {
	itens: number;
	bytes: number;
	emUso: number;
}

/** Percorre `origem` chamando `agir` no maior pedaço possível: a pasta inteira ou, se algo estiver em uso, cada arquivo. */
function percorrer(origem: string, op: Opcoes, agir: (caminho: string, pasta: boolean) => number): Movido {
	const motivo = motivoProtegidoDeVerdade(origem);
	if (motivo) throw new Error(`${origem}: ${motivo}`);
	const raizReal = lugarRealDoItem(origem);
	const r: Movido = { itens: 0, bytes: 0, emUso: 0 };

	const mesmoLugar = (pasta: string) => {
		const real = lugarReal(pasta);
		return !real || real.toLowerCase() === path.join(raizReal, path.relative(path.resolve(origem), pasta)).toLowerCase();
	};
	const visitar = (caminho: string, raiz: boolean) => {
		let st: fs.Stats;
		try {
			st = fs.lstatSync(caminho);
		} catch {
			return;
		}
		if (st.isSymbolicLink()) return;
		const inteira = op.antesDe === undefined && !(raiz && op.manterPasta);
		if (!st.isDirectory()) {
			if (op.antesDe !== undefined && st.mtimeMs >= op.antesDe) return;
		}
		if (!st.isDirectory() || inteira) {
			// Como administrador, uma pasta trocada por um atalho entre um arquivo e outro levaria a apagar algo do sistema.
			if (!raiz && comoAdministrador() && !mesmoLugar(path.dirname(caminho))) {
				r.emUso++;
				return;
			}
			try {
				r.bytes += agir(caminho, st.isDirectory());
				r.itens++;
				return;
			} catch {
				if (!st.isDirectory()) {
					r.emUso++;
					return;
				}
			}
		}
		// Alguém pode trocar uma pasta por um atalho no meio da limpeza, para o app apagar em outro lugar.
		if (!mesmoLugar(caminho)) {
			r.emUso++;
			return;
		}
		let filhos: string[];
		try {
			filhos = fs.readdirSync(caminho);
		} catch {
			r.emUso++;
			return;
		}
		for (const f of filhos) visitar(path.join(caminho, f), false);
		if (!raiz || !op.manterPasta) {
			try {
				// Só funciona se a pasta ficou vazia, que é o que se quer.
				if (op.antesDe === undefined || filhos.length) fs.rmdirSync(caminho);
			} catch {
				// Ainda tem algo dentro: fica no lugar.
			}
		}
	};
	visitar(path.resolve(origem), true);
	return r;
}

/** Tira arquivos do lugar e guarda no backup. */
export function moverParaBackup(id: string, origem: string, op: Opcoes = {}): Movido {
	const pasta = pastaDosArquivos(id, origem);
	fs.mkdirSync(pasta, { recursive: true });
	let n = fs.readdirSync(pasta).length;
	return percorrer(origem, op, (caminho) => {
		const { bytes } = medir(caminho);
		while (fs.existsSync(path.join(pasta, String(n)))) n++;
		const destino = path.join(pasta, String(n++));
		anotar(id, { tipo: 'arquivo', origem: caminho, destino, bytes });
		fs.renameSync(caminho, destino);
		return bytes;
	});
}

/**
 * Move um atalho da pasta Inicializar. A pasta fica em áreas protegidas (AppData do Windows e ProgramData),
 * então não passa pela regra geral: aqui só entram arquivos que estejam direto dentro dela.
 */
export function moverAtalho(id: string, atalho: string): boolean {
	if (!ATALHO_INICIAL.test(path.dirname(atalho))) throw new Error('Não é um atalho de inicialização');
	const pasta = pastaDosArquivos(id, atalho);
	fs.mkdirSync(pasta, { recursive: true });
	const destino = path.join(pasta, String(fs.readdirSync(pasta).length));
	anotar(id, { tipo: 'arquivo', origem: atalho, destino, bytes: fs.lstatSync(atalho).size });
	try {
		fs.renameSync(atalho, destino);
		return true;
	} catch {
		return false;
	}
}

/** Apaga de vez. Só é usado em caches que os programas recriam, e quando a pessoa escolhe. */
export function apagarSemBackup(origem: string, op: Opcoes = {}): Movido {
	return percorrer(origem, op, (caminho, ehPasta) => {
		if (ehPasta) throw new Error('entrar na pasta'); // Apaga arquivo por arquivo, para a conta bater com o que saiu.
		const bytes = fs.lstatSync(caminho).size;
		fs.unlinkSync(caminho);
		return bytes;
	});
}

/** Devolve um item ao lugar. Nunca passa por cima do que existe: junta as pastas e deixa os conflitos no backup. */
function devolver(destino: string, origem: string): number {
	if (!fs.existsSync(origem)) {
		fs.mkdirSync(path.dirname(origem), { recursive: true });
		fs.renameSync(destino, origem);
		return 0;
	}
	if (!fs.lstatSync(destino).isDirectory() || !fs.lstatSync(origem).isDirectory()) return 1;
	let conflitos = 0;
	for (const f of fs.readdirSync(destino)) conflitos += devolver(path.join(destino, f), path.join(origem, f));
	if (conflitos === 0) fs.rmdirSync(destino);
	return conflitos;
}

const ATALHO_INICIAL = /[\\/]Start Menu[\\/]Programs[\\/]Startup$/i;

/**
 * A lista do backup é um arquivo comum, que outro programa poderia mudar. Como o app às vezes roda como
 * administrador, restaurar só vale de dentro do backup para um lugar de onde ele mesmo poderia ter tirado.
 */
function conferirDevolucao(id: string, item: { origem: string; destino: string }) {
	const { origem, destino } = item;
	if (
		typeof origem !== 'string' ||
		typeof destino !== 'string' ||
		!path.isAbsolute(origem) ||
		path.resolve(origem) !== path.normalize(origem)
	)
		throw new Error('A lista do backup foi mudada');
	if (path.dirname(path.resolve(destino)) !== path.resolve(pastaDosArquivos(id, origem)) || !/^\d+$/.test(path.basename(destino)))
		throw new Error('A lista do backup foi mudada: o arquivo não está dentro dele');
	const atalho = [origem, lugarRealDoItem(origem)].every((o) => ATALHO_INICIAL.test(path.dirname(o)));
	const motivo = atalho ? null : motivoProtegidoDeVerdade(origem);
	if (motivo) throw new Error(motivo);
}

const DA_PESSOA = /^HKCU(:|$)/i;
/** Itens que mexem no sistema e podem ter sido mudados por outro programa. Só voltam se a pessoa disser que confia. */
export function semProva(id: string, item: Item): boolean {
	if (!comoAdministrador() || item.tipo === 'extensao' || item.tipo === 'programa') return false;
	if (item.tipo === 'arquivo') {
		// O selo prova a lista, mas não o que há dentro do arquivo guardado. Então fora da pasta da pessoa sempre pergunta.
		const casa = `${lugarReal(pastas.casa) ?? pastas.casa}${path.sep}`.toLowerCase();
		return !lugarRealDoItem(String(item.origem)).toLowerCase().startsWith(casa);
	}
	if (seloVale(id, item)) return false;
	const d = (item.dados ?? {}) as { tipo?: unknown; chave?: unknown; reg?: unknown };
	// Um programa que abre com a conta da pessoa roda sem poderes de administrador.
	if (d.tipo === 'chave')
		return (
			typeof d.reg !== 'string' ||
			!d.reg
				.split(/\r?\n/)
				.filter((l) => /^\s*\[/.test(l))
				.every((l) => /^\s*\[HKEY_CURRENT_USER\\/i.test(l))
		);
	return typeof d.chave !== 'string' || !DA_PESSOA.test(d.chave);
}
export const SEM_PROVA = 'O app não tem como garantir que este item é o que ele guardou. Confira e marque que confia para devolver';

export function restaurarArquivos(id: string, confiar = false): { feitos: number; avisos: string[] } {
	const avisos: string[] = [];
	const restantes: Item[] = [];
	let feitos = 0;
	for (const item of lerItens(id)) {
		if (item.tipo !== 'arquivo') {
			restantes.push(item);
			continue;
		}
		try {
			conferirDevolucao(id, item);
			if (!confiar && semProva(id, item)) throw new Esperado(SEM_PROVA);
			// Anotado, mas nunca movido (o arquivo estava em uso): não há o que devolver.
			if (!fs.existsSync(item.destino)) continue;
			const conflitos = devolver(item.destino, item.origem);
			if (conflitos) {
				restantes.push(item);
				avisos.push(`${item.origem}: já existe uma versão nova, então ${conflitos} item(ns) ficaram no backup`);
			}
			feitos++;
		} catch (erro) {
			restantes.push(item);
			avisos.push(`${item.origem}: ${textoDoErro(erro)}`);
			registrarErro(`restaurar ${item.origem}`, erro);
		}
	}
	gravarItens(id, restantes);
	return { feitos, avisos };
}

const guardado = (i: Item) => i.tipo !== 'arquivo' || fs.existsSync(i.destino);

function resumir(ficha: Ficha, itens: Item[]): Backup {
	const porDisco: Record<string, number> = {};
	for (const i of itens) {
		if (i.tipo !== 'arquivo') continue;
		const disco = i.origem.slice(0, 2).toUpperCase();
		porDisco[disco] = (porDisco[disco] ?? 0) + i.bytes;
	}
	return {
		...ficha,
		bytes: itens.reduce((s, i) => s + (i.tipo === 'arquivo' ? i.bytes : 0), 0),
		porDisco,
		itens: itens.length,
		semProva: itens.filter((i) => semProva(ficha.id, i)).length,
		restauravel: ficha.tipo !== 'programas',
	};
}

function lerFicha(id: string) {
	// A pessoa pode clicar em um backup que acabou de sair, antes de a lista se atualizar.
	if (!fs.existsSync(arqFicha(id))) throw new Esperado('Este backup não existe mais');
	return JSON.parse(fs.readFileSync(arqFicha(id), 'utf8')) as Ficha;
}

export function listarBackups(): Backup[] {
	if (!fs.existsSync(pastaBackups())) return [];
	const lista: Backup[] = [];
	for (const id of fs.readdirSync(pastaBackups()).filter((n) => ID.test(n))) {
		try {
			lista.push(resumir(lerFicha(id), lerItens(id).filter(guardado)));
		} catch (erro) {
			registrarErro(`ler backup ${id}`, erro);
		}
	}
	return lista.sort((a, b) => b.criadoEm - a.criadoEm);
}

const observacao = (i: Item) =>
	i.tipo === 'extensao' ? `versão ${i.versao}` : i.tipo === 'programa' ? `${i.empresa} ${i.versao}`.trim() : '';

export function detalharBackup(id: string, limite = 500): DetalheBackup {
	const ficha = lerFicha(id);
	const itens = lerItens(id).filter(guardado);
	const linhas = itens
		.map((i) => ({ origem: i.origem, bytes: i.tipo === 'arquivo' ? i.bytes : 0, observacao: observacao(i) }))
		.sort((a, b) => b.bytes - a.bytes);
	return { backup: resumir(ficha, itens), linhas: linhas.slice(0, limite), total: linhas.length };
}

export function excluirBackup(id: string): number {
	const { bytes } = resumir(lerFicha(id), lerItens(id).filter(guardado));
	const raizes = new Set(lerItens(id).flatMap((i) => (i.tipo === 'arquivo' ? [pastaDosArquivos(id, i.origem)] : [])));
	for (const pasta of raizes) fs.rmSync(pasta, { recursive: true, force: true });
	fs.rmSync(pastaDo(id), { recursive: true, force: true });
	return bytes;
}

/** Descarta o backup se nada chegou a ser guardado nele. */
export function descartarSeVazio(id: string): string | null {
	if (lerItens(id).some(guardado)) return id;
	excluirBackup(id);
	return null;
}
