import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as bk from '../src/main/backup.ts';
import { pastaBackups, pastas } from '../src/main/caminhos.ts';
import { motivoProtegido } from '../src/main/protecao.ts';
import { compararVersoes, criarProcuraDeVersao, escolherVersao, lerNumeros } from '../src/main/versao.ts';
import { escrever, pcFalso } from './apoio.ts';

// Nascidos do teste de mutação: cada um cobre um trecho que dava para estragar sem nenhum teste reclamar.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => {
	mock.restoreAll();
	pc.desfazer();
});
const cache = () => path.join(pastas.local, 'pip', 'cache');
const novo = (tipo: Parameters<typeof bk.criarBackup>[0] = 'arquivos') => bk.criarBackup(tipo, 'Teste', 10);

test('cada pasta pessoal e do sistema é protegida, uma por uma', () => {
	const C = pastas.casa;
	const R = path.join(pastas.roaming, 'Microsoft');
	const L = pastas.local;
	const inteiras = [
		path.parse(C).root,
		C,
		path.dirname(C),
		path.join(C, 'AppData'),
		...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive', '.ssh', '.gnupg'].map((n) => path.join(C, n)),
		...['Programs', 'Packages', 'Microsoft'].map((n) => path.join(L, n)),
		R,
		pastas.windows,
	];
	const comTudoDentro = [
		pastas.programas,
		pastas.programas86,
		path.join(pastas.programData, 'Microsoft'),
		path.join(pastas.programData, 'Package Cache'),
		path.join(R, 'Protect'),
		path.join(R, 'Credentials'),
		path.join(L, 'Microsoft', 'Credentials'),
		path.join(C, '.ssh'),
		path.join(C, '.gnupg'),
		pastas.dados,
		path.join(pastas.windows, 'System32'),
	];
	for (const p of [...inteiras, ...comTudoDentro, ...comTudoDentro.map((p) => path.join(p, 'x', 'y'))]) assert.ok(motivoProtegido(p), p);
	assert.ok(motivoProtegido(`${path.join(C, 'Documents')}///`));
	for (const n of ['pagefile.sys', 'HIBERFIL.SYS', '$Recycle.Bin', 'System Volume Information', '$WinREAgent', 'WindowsApps', 'Config.Msi'])
		assert.ok(motivoProtegido(path.join(pc.raiz, n, 'x')), n);
	for (const p of [
		path.join(pastas.windows, 'Temp', 'x'),
		path.join(L, 'Programs', 'Jogo'),
		path.join(C, 'Downloads', 'velho.iso'),
		path.join(L, 'meu-pagefile.sys'),
		path.join(L, 'recovery-tool'),
		path.join(L, 'pagefile.sys.bak'),
	])
		assert.equal(motivoProtegido(p), null, p);
	assert.ok(motivoProtegido('relativo/x'));
});

test('a ficha do backup traz datas, tamanho por disco e se dá para restaurar', () => {
	const antes = Date.now();
	escrever('12345', cache(), 'a');
	const id = novo();
	const [ano, mes, dia] = [new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()].map((n) =>
		String(n).padStart(2, '0'),
	);
	assert.ok(id.startsWith(`${ano}${mes}${dia}-`));
	bk.moverParaBackup(id, cache(), { manterPasta: true });
	bk.anotar(id, { tipo: 'extensao', origem: 'x.y', versao: '1.0.0' });
	const [b] = bk.listarBackups();
	assert.equal(b!.titulo, 'Teste');
	assert.ok(b!.criadoEm >= antes && b!.venceEm - b!.criadoEm === 10 * 86_400_000);
	assert.deepEqual(b!.porDisco, { [cache().slice(0, 2).toUpperCase()]: 5 });
	assert.equal(b!.bytes, 5);
	assert.equal(b!.itens, 2);
	assert.equal(b!.restauravel, true);
	const d = bk.detalharBackup(id);
	assert.deepEqual(
		d.linhas.map((l) => [l.bytes, l.observacao]),
		[
			[5, ''],
			[0, 'versão 1.0.0'],
		],
	);

	const prog = novo('programas');
	bk.anotar(prog, { tipo: 'programa', origem: 'Editor', versao: '2', empresa: 'Acme' });
	const p = bk.listarBackups().find((x) => x.id === prog)!;
	assert.equal(p.restauravel, false);
	assert.equal(bk.detalharBackup(prog).linhas[0]!.observacao, 'Acme 2');
	assert.equal(bk.descartarSeVazio(prog), prog);
});

test('restaurar devolve só os arquivos e mantém o resto na lista', () => {
	const a = escrever('a', cache(), 'a');
	const id = novo();
	bk.moverParaBackup(id, cache(), { manterPasta: true });
	bk.anotar(id, { tipo: 'extensao', origem: 'x.y', versao: '1.0.0' });
	bk.anotar(id, {
		tipo: 'arquivo',
		origem: path.join(cache(), 'nunca-movido'),
		destino: path.join(pastaBackups(), id, 'arquivos', '77'),
		bytes: 9,
	});
	assert.deepEqual(bk.restaurarArquivos(id), { feitos: 1, avisos: [] });
	assert.equal(fs.readFileSync(a, 'utf8'), 'a');
	assert.deepEqual(
		bk.lerItens(id).map((i) => i.tipo),
		['extensao'],
	);
});

test('um arquivo em uso é contado e fica no lugar, e os outros saem', () => {
	escrever('livre', cache(), 'p', 'livre');
	const preso = escrever('preso', cache(), 'p', 'preso');
	const renomear = fs.renameSync;
	mock.method(fs, 'renameSync', (de: string, para: string) => {
		if (preso.startsWith(de)) throw Object.assign(new Error('em uso'), { code: 'EBUSY' });
		renomear(de, para);
	});
	const m = bk.moverParaBackup(novo(), cache());
	assert.deepEqual([m.itens, m.bytes, m.emUso], [1, 5, 1]);
	assert.ok(fs.existsSync(preso));
	mock.restoreAll();
	mock.method(fs, 'readdirSync', () => {
		throw new Error('sem acesso');
	});
	assert.equal(bk.apagarSemBackup(cache()).emUso, 1);
});

test('dois lugares no mesmo backup não se atropelam, e a pasta inteira sai quando pedido', () => {
	const um = escrever('um', cache(), 'x');
	const dois = escrever('dois', pastas.local, 'npm-cache', 'x');
	const id = novo();
	bk.moverParaBackup(id, cache());
	bk.moverParaBackup(id, path.dirname(dois));
	assert.ok(!fs.existsSync(cache()) && !fs.existsSync(path.dirname(dois)));
	bk.restaurarArquivos(id);
	assert.equal(fs.readFileSync(um, 'utf8'), 'um');
	assert.equal(fs.readFileSync(dois, 'utf8'), 'dois');
});

test('apagar sem backup limpa as pastas vazias e conta cada arquivo', () => {
	escrever('123', cache(), 'p', 'q', 'a');
	escrever('45', cache(), 'b');
	const m = bk.apagarSemBackup(cache(), { manterPasta: true });
	assert.deepEqual([m.itens, m.bytes, m.emUso], [2, 5, 0]);
	assert.deepEqual(fs.readdirSync(cache()), []);
	assert.equal(bk.apagarSemBackup(path.join(cache(), 'nao-existe')).itens, 0);
});

test('atalho da inicialização: só o que está direto na pasta Inicializar, na ida e na volta', () => {
	const inicio = path.join(pastas.roaming, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
	const atalho = escrever('lnk', inicio, 'App.lnk');
	const id = novo();
	assert.equal(bk.moverAtalho(id, atalho), true);
	assert.ok(!fs.existsSync(atalho));
	assert.equal(bk.restaurarArquivos(id).feitos, 1);
	assert.equal(fs.readFileSync(atalho, 'utf8'), 'lnk');
	for (const p of [path.join(inicio, 'sub', 'x.lnk'), path.join(path.dirname(inicio), 'x.lnk'), path.join(pastas.casa, 'Startup', 'x.lnk')])
		assert.throws(() => bk.moverAtalho(id, p), /inicialização/);
	mock.method(fs, 'renameSync', () => {
		throw new Error('em uso');
	});
	assert.equal(bk.moverAtalho(novo(), atalho), false);
});

test('restaurar não aceita arquivo de fora com nome de número, nem de dentro com outro nome', () => {
	const id = novo();
	const dentro = path.join(pastaBackups(), id, 'arquivos');
	const fora = escrever('fora', pc.raiz, 'outro', '5');
	const nome = escrever('x', dentro, '5a');
	const destinoNumero = 5 as unknown as string;
	const alvo = path.join(cache(), 'x');
	bk.gravarItens(id, [
		{ tipo: 'arquivo', origem: alvo, destino: fora, bytes: 1 },
		{ tipo: 'arquivo', origem: alvo, destino: nome, bytes: 1 },
		{ tipo: 'arquivo', origem: alvo, destino: destinoNumero, bytes: 1 },
		{ tipo: 'arquivo', origem: destinoNumero, destino: nome, bytes: 1 },
		{ tipo: 'arquivo', origem: 'relativo', destino: nome, bytes: 1 },
	]);
	const r = bk.restaurarArquivos(id);
	assert.equal(r.feitos, 0);
	assert.equal(r.avisos.length, 5);
	assert.ok(!fs.existsSync(alvo));
	assert.equal(bk.lerItens(id).length, 5);
});

test('versão: datas, notas e instalador saem certos', async () => {
	const base = {
		tag_name: 'v1.0.0',
		published_at: '2026-12-22T10:00:00Z',
		body: 'x'.repeat(9000),
		assets: [{ name: 'SHA256SUMS.txt' }, { name: 'a.exe' }],
	};
	const v = escolherVersao([base], '0.4.0')!;
	assert.deepEqual([v.quando, v.notas.length, v.temInstalador], ['2026-12-22', 5000, true]);
	const vazio = escolherVersao([{ ...base, published_at: 1, body: null, assets: [{ name: 'a.exe.txt' }] }], '0.4.0')!;
	assert.deepEqual([vazio.quando, vazio.notas, vazio.temInstalador], ['', '', false]);
	assert.equal(escolherVersao([{ ...base, assets: 'x' }], '0.4.0')!.temInstalador, false);
	assert.deepEqual(lerNumeros('v12.345.6'), [12, 345, 6]);
	assert.equal(lerNumeros('xv1.2.3'), null);
	assert.ok(
		compararVersoes([2, 0, 0], [1, 9, 9]) > 0 && compararVersoes([1, 0, 0], [2, 0, 0]) < 0 && compararVersoes([1, 1, 1], [1, 1, 1]) === 0,
	);
	let pedido: [string, RequestInit] | undefined;
	const p = criarProcuraDeVersao({
		atual: '0.4.0',
		ligada: () => true,
		aoAchar: () => {},
		buscar: (async (u: string, o: RequestInit) => ((pedido = [u, o]), new Response(JSON.stringify([base])))) as typeof fetch,
	});
	assert.equal(p.atual(), null);
	await p.procurar();
	assert.equal(p.atual()!.versao, '1.0.0');
	assert.equal(pedido![0], 'https://api.github.com/repos/lucasrennok/pc-cleaner/releases?per_page=10');
	// Um desvio poderia levar a pergunta para outro servidor.
	assert.equal(pedido![1].redirect, 'error');
});
