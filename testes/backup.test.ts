import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import * as bk from '../src/main/backup.ts';
import { pastaBackups, pastas } from '../src/main/caminhos.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

const ler = (p: string) => fs.readFileSync(p, 'utf8');
const novo = () => bk.criarBackup('arquivos', 'Teste', 30);

test('move o conteúdo, mantém a pasta e devolve igual', () => {
	const cache = path.join(pastas.local, 'pip', 'cache');
	const a = escrever('um', cache, 'a', 'b.txt');
	const b = escrever('dois', cache, 'c.txt');
	const id = novo();
	const m = bk.moverParaBackup(id, cache, { manterPasta: true });
	assert.deepEqual([m.itens, m.bytes, m.emUso], [2, 6, 0]);
	assert.deepEqual(fs.readdirSync(cache), []);
	assert.equal(bk.listarBackups()[0]!.bytes, 6);

	const r = bk.restaurarArquivos(id);
	assert.deepEqual(r, { feitos: 2, avisos: [] });
	assert.equal(ler(a), 'um');
	assert.equal(ler(b), 'dois');
	assert.equal(bk.descartarSeVazio(id), null);
	assert.deepEqual(fs.readdirSync(pastaBackups()), []);
});

test('mexe só nos arquivos antigos quando há prazo', () => {
	const temp = path.join(pastas.local, 'Temp');
	const velho = escrever('v', temp, 'x', 'velho.tmp');
	const recente = escrever('n', temp, 'x', 'novo.tmp');
	fs.utimesSync(velho, new Date(2020, 0, 1), new Date(2020, 0, 1));
	const m = bk.moverParaBackup(novo(), temp, { manterPasta: true, antesDe: Date.now() - 86_400_000 });
	assert.equal(m.itens, 1);
	assert.ok(!fs.existsSync(velho));
	assert.ok(fs.existsSync(recente));
});

test('não segue links nem apaga o que está fora', () => {
	const fora = escrever('importante', pastas.casa, 'Documents', 'tcc.docx');
	const cache = path.join(pastas.local, 'npm-cache', '_cacache');
	escrever('x', cache, 'x');
	fs.symlinkSync(path.dirname(fora), path.join(cache, 'atalho'), 'junction');
	bk.apagarSemBackup(cache, { manterPasta: true });
	assert.equal(ler(fora), 'importante');
	assert.deepEqual(fs.readdirSync(cache), ['atalho']);
});

test('ao restaurar, não passa por cima do que já existe', () => {
	const pasta = path.join(pastas.local, 'Jogo');
	const save = escrever('antigo', pasta, 'save.dat');
	const outro = escrever('outro', pasta, 'dados', 'outro.dat');
	const id = novo();
	bk.moverParaBackup(id, pasta);
	assert.ok(!fs.existsSync(pasta));
	escrever('novo', pasta, 'save.dat');

	const r = bk.restaurarArquivos(id);
	assert.equal(ler(save), 'novo');
	assert.equal(ler(outro), 'outro');
	assert.equal(r.avisos.length, 1);
	// A versão antiga continua guardada.
	assert.equal(bk.descartarSeVazio(id), id);
	assert.equal(bk.detalharBackup(id).total, 1);
});

test('recusa caminho protegido e id malformado', () => {
	const id = novo();
	assert.throws(() => bk.moverParaBackup(id, pastas.local), /essencial/);
	assert.throws(() => bk.apagarSemBackup(pastas.casa), /essencial/);
	assert.throws(() => bk.excluirBackup('../../..'), /inválido/);
	assert.throws(() => bk.moverAtalho(id, path.join(pastas.casa, 'Documents', 'x.lnk')), /inicialização/);
});

test('lê o backup mesmo com a última linha cortada', () => {
	const arquivo = escrever('x', pastas.local, 'Coisa', 'x');
	const id = novo();
	bk.moverParaBackup(id, path.dirname(arquivo));
	fs.appendFileSync(path.join(pastaBackups(), id, 'itens.jsonl'), '{"tipo":"arquivo","orig');
	assert.equal(bk.restaurarArquivos(id).feitos, 1);
	assert.equal(ler(arquivo), 'x');
});

test('excluir libera os arquivos e some da lista', () => {
	escrever('12345', pastas.local, 'Coisa', 'x');
	const id = novo();
	bk.moverParaBackup(id, path.join(pastas.local, 'Coisa'));
	assert.equal(bk.excluirBackup(id), 5);
	assert.deepEqual(bk.listarBackups(), []);
});
