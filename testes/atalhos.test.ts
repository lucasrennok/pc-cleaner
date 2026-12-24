import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import * as bk from '../src/main/backup.ts';
import { pastas } from '../src/main/caminhos.ts';
import { lugarReal, lugarRealDoItem, motivoProtegido, motivoProtegidoDeVerdade } from '../src/main/protecao.ts';
import { escrever, pcFalso } from './apoio.ts';

// Atalhos de pasta (junções) no caminho. O app pode rodar como administrador, e um vírus sem essa permissão poderia
// montar um atalho para fazer o app apagar ou gravar onde ele não consegue.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

/** Atalho de pasta: funciona sem administrador no Windows, e no Linux vira link comum. */
const atalho = (alvo: string, onde: string) => {
	fs.mkdirSync(path.dirname(onde), { recursive: true });
	fs.symlinkSync(alvo, onde, 'junction');
};

test('um atalho no meio do caminho não leva a limpeza para dentro do Windows', () => {
	const vital = escrever('vital', pastas.windows, 'System32', 'cache', 'vital.dll');
	atalho(path.join(pastas.windows, 'System32'), path.join(pastas.local, 'pip'));
	const alvo = path.join(pastas.local, 'pip', 'cache');
	assert.equal(motivoProtegido(alvo), null, 'pelo texto, parece uma pasta comum');
	assert.equal(motivoProtegidoDeVerdade(alvo), 'Faz parte do Windows');
	const id = bk.criarBackup('arquivos', 'x', 1);
	assert.throws(() => bk.moverParaBackup(id, alvo), /Windows/);
	assert.throws(() => bk.apagarSemBackup(alvo), /Windows/);
	assert.equal(fs.readFileSync(vital, 'utf8'), 'vital');
});

test('uma pasta trocada por atalho no meio da limpeza é deixada em paz', (t) => {
	const fora = escrever('fora', pastas.windows, 'System32', 'a.dll');
	const cache = path.join(pastas.local, 'pip', 'cache');
	escrever('x', cache, 'sub', 'a.dll');
	const ler = fs.lstatSync;
	// Logo depois de o app olhar a pasta e ver que é comum, alguém troca ela.
	t.mock.method(fs, 'lstatSync', (c: string) => {
		const st = ler(c);
		if (c.endsWith('sub') && !st.isSymbolicLink()) {
			fs.renameSync(c, path.join(pc.raiz, 'saiu'));
			atalho(path.dirname(fora), c);
		}
		return st;
	});
	const r = bk.apagarSemBackup(cache, { manterPasta: true });
	assert.equal(r.itens, 0);
	assert.equal(fs.readFileSync(fora, 'utf8'), 'fora');
});

test('restaurar não grava em pasta protegida por meio de um atalho', () => {
	const original = escrever('meu', pastas.local, 'App', 'plugins', 'novo.dll');
	const id = bk.criarBackup('arquivos', 'x', 1);
	bk.moverParaBackup(id, original);
	fs.rmSync(path.join(pastas.local, 'App'), { recursive: true });
	fs.mkdirSync(path.join(pastas.windows, 'System32'), { recursive: true });
	atalho(path.join(pastas.windows, 'System32'), path.join(pastas.local, 'App'));
	const r = bk.restaurarArquivos(id);
	assert.equal(r.feitos, 0);
	assert.match(r.avisos[0]!, /Windows/);
	assert.deepEqual(fs.readdirSync(path.join(pastas.windows, 'System32')), []);
	assert.equal(bk.lerItens(id).length, 1, 'continua guardado');
});

test('Downloads e Documentos em outro disco são protegidos, e quem mora em um atalho também', () => {
	const d = path.join(pc.raiz, 'D', 'Downloads e Documentos');
	fs.mkdirSync(d, { recursive: true });
	pastas.baixados = d;
	assert.ok(motivoProtegido(d));
	assert.ok(motivoProtegido(path.dirname(d)));
	assert.equal(motivoProtegido(path.join(d, 'video.mp4')), null);
	const chaves = path.join(pc.raiz, 'E', 'chaves');
	fs.mkdirSync(chaves, { recursive: true });
	atalho(chaves, path.join(pastas.casa, '.ssh'));
	assert.ok(motivoProtegido(path.join(chaves, 'id_ed25519')));
});

test('abrir ou excluir um backup que acabou de sair explica, sem erro técnico', () => {
	const id = bk.criarBackup('arquivos', 'x', 1);
	bk.excluirBackup(id);
	assert.throws(() => bk.detalharBackup(id), /não existe mais/);
	assert.throws(() => bk.excluirBackup(id), /não existe mais/);
});

test('o caminho de verdade é achado mesmo quando o fim dele ainda não existe', () => {
	const real = path.join(pc.raiz, 'E', 'real');
	fs.mkdirSync(real, { recursive: true });
	atalho(real, path.join(pastas.local, 'at'));
	assert.equal(lugarRealDoItem(path.join(pastas.local, 'at', 'x', 'y.txt')), path.join(real, 'x', 'y.txt'));
	assert.equal(lugarRealDoItem(path.join(pastas.local, 'at')), path.join(pastas.local, 'at'), 'o próprio atalho não é seguido');
	assert.equal(lugarReal(path.join(pastas.local, 'nada')), null);
});

test('temporários do Windows continuam liberados, e uma pasta normal com atalho no caminho também', () => {
	fs.mkdirSync(path.join(pastas.windows, 'Temp'), { recursive: true });
	assert.equal(motivoProtegidoDeVerdade(path.join(pastas.windows, 'Temp', 'a')), null);
	const outro = path.join(pc.raiz, 'D', 'cache');
	escrever('x', outro, 'cache', 'a.bin');
	atalho(outro, path.join(pastas.local, 'pip'));
	const id = bk.criarBackup('arquivos', 'x', 1);
	assert.equal(bk.moverParaBackup(id, path.join(pastas.local, 'pip', 'cache'), { manterPasta: true }).itens, 1);
	assert.equal(bk.restaurarArquivos(id).feitos, 1);
	assert.equal(fs.readFileSync(path.join(outro, 'cache', 'a.bin'), 'utf8'), 'x');
});
