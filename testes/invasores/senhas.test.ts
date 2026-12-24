import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { NovoEvento } from '../../src/compartilhado/tipos.ts';
import { pastas } from '../../src/main/caminhos.ts';
import { criarCofre, ehFraca, gerarSenha } from '../../src/main/cofre.ts';
import { criarCopiaAutomatica } from '../../src/main/copia-automatica.ts';
import { lerContas, siteDe } from '../../src/main/importar-senhas.ts';
import { escrever, pcFalso } from '../apoio.ts';

// Invasor 4, o ladrão de senhas. Ele tem o arquivo do cofre, uma cópia dele em um pendrive, ou entrega um arquivo preparado para
// a pessoa abrir.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

const FRACO = { N: 2 ** 15, r: 8, p: 1 };
const SEGREDO = 'Segredo-Único-9731';
const arquivo = () => path.join(pastas.dados, 'senhas.cofre');
type Cru = Record<string, unknown> & { scrypt: Record<string, unknown>; chave: Record<string, string>; itens: Record<string, string> };
const lerCru = () => JSON.parse(fs.readFileSync(arquivo(), 'utf8')) as Cru;
let relogio = 1_700_000_000_000;
const novo = () =>
	criarCofre(
		() => 5,
		() => relogio,
		FRACO,
	);
async function criado() {
	const c = novo();
	const codigo = c.criar();
	await c.confirmar(codigo.slice(-5));
	c.salvar({ nome: 'Banco Secreto', usuario: 'ana', site: 'banco.com', notas: 'anotação', senha: SEGREDO });
	return { c, codigo };
}
const semVolta = () => fs.rmSync(`${arquivo()}.anterior`, { force: true });

test('nada do que está no cofre aparece em nenhum arquivo do app, nem nos registros', async () => {
	const { c, codigo } = await criado();
	c.salvarCopia(path.join(pastas.dados, 'copia.cofre'));
	c.trancar();
	await assert.rejects(c.abrir(`errada-${SEGREDO}`));
	for (const d of fs.readdirSync(pastas.dados, { recursive: true, withFileTypes: true })) {
		if (!d.isFile()) continue;
		const n = d.name;
		const t = fs.readFileSync(path.join(d.parentPath, n), 'utf8');
		for (const s of [SEGREDO, 'Banco Secreto', 'anotação', codigo, codigo.replaceAll('-', '')])
			assert.ok(!t.includes(s), `${n} mostra ${s}`);
	}
});

test('cofre adulterado: uma letra trocada em qualquer parte cifrada não abre', async () => {
	const { c, codigo } = await criado();
	c.trancar();
	const original = fs.readFileSync(arquivo(), 'utf8');
	for (const parte of ['chave', 'itens'] as const)
		for (const campo of ['iv', 'marca', 'dados']) {
			const a = JSON.parse(original) as Cru;
			const b = Buffer.from(a[parte][campo]!, 'base64');
			b[0]! ^= 1;
			a[parte][campo] = b.toString('base64');
			fs.writeFileSync(arquivo(), JSON.stringify(a));
			semVolta();
			await assert.rejects(novo().abrir(codigo), `${parte}.${campo}`);
		}
	// Trocar as duas caixas de lugar também não.
	const a = JSON.parse(original) as Cru;
	[a.chave, a.itens] = [a.itens, a.chave];
	fs.writeFileSync(arquivo(), JSON.stringify(a));
	await assert.rejects(novo().abrir(codigo));
});

test('marca de autenticidade encurtada: não facilita adivinhar', async () => {
	const { c, codigo } = await criado();
	c.trancar();
	for (const n of [0, 4, 8, 12]) {
		const a = lerCru();
		a.itens.marca = Buffer.from(a.itens.marca!, 'base64').subarray(0, n).toString('base64');
		const antes = fs.readFileSync(arquivo());
		fs.writeFileSync(arquivo(), JSON.stringify(a));
		semVolta();
		await assert.rejects(novo().abrir(codigo), `marca de ${n} bytes`);
		fs.writeFileSync(arquivo(), antes);
	}
});

test('cofre com números trocados: não enfraquece a conta nem trava o PC', async () => {
	const { c, codigo } = await criado();
	c.trancar();
	semVolta();
	const original = fs.readFileSync(arquivo(), 'utf8');
	for (const s of [
		{ N: 2 },
		{ N: 2 ** 30 },
		{ N: 2 ** 15 + 1 },
		{ N: '65536' },
		{ r: 1 },
		{ r: 9999 },
		{ p: 1000 },
		{ sal: 7 },
		{ sal: null },
		null,
	]) {
		const a = JSON.parse(original) as Cru;
		a.scrypt = (s && { ...a.scrypt, ...s }) as never;
		fs.writeFileSync(arquivo(), JSON.stringify(a));
		const t = Date.now();
		await assert.rejects(async () => novo().abrir(codigo), JSON.stringify(s));
		assert.ok(Date.now() - t < 3000);
	}
});

test('adivinhar a senha: depois de 5 erros espera, e atrasar o relógio não ajuda', async () => {
	const { c, codigo } = await criado();
	c.trancar();
	for (let i = 0; i < 5; i++) await assert.rejects(c.abrir('x'), /errada/);
	await assert.rejects(c.abrir(codigo), /Espere 30/);
	relogio -= 86_400_000;
	await assert.rejects(c.abrir(codigo), /Espere/);
	relogio += 86_400_000 + 31_000;
	await assert.rejects(c.abrir('x'), /errada/);
	await assert.rejects(c.abrir(codigo), /Espere 60/);
	relogio += 61_000;
	await c.abrir(codigo);
	// Várias ao mesmo tempo não furam a fila.
	c.trancar();
	const r = await Promise.allSettled([c.abrir('a'), c.abrir('b'), c.abrir(codigo)]);
	assert.equal(r.filter((x) => x.status === 'rejected' && /anterior/.test(String(x.reason))).length, 2);
});

test('apagar ou estragar o arquivo não faz o app começar de novo por cima', async () => {
	const { c, codigo } = await criado();
	c.trancar();
	fs.rmSync(arquivo());
	assert.equal(c.estado().novo, false);
	assert.throws(() => c.criar(), /já existe/);
	await c.abrir(codigo);
	c.trancar();
	// Só com a anterior, "esqueci a senha" ainda guarda o cofre antigo.
	fs.copyFileSync(arquivo(), `${arquivo()}.anterior`);
	fs.rmSync(arquivo());
	assert.equal(c.esquecer(true).antigos.length, 1);
	// Estragados os dois, dá para começar de novo.
	fs.writeFileSync(`${arquivo()}.anterior`, 'x');
	assert.equal(novo().estado().novo, false);
	assert.equal(c.esquecer(true).novo, true);
});

test('cópia preparada: não entra no lugar das senhas daqui, nem com lixo dentro', async () => {
	const { c } = await criado();
	for (const [i, t] of [
		'',
		'{',
		'null',
		'[]',
		'{"versao":1}',
		'{"versao":1,"chave":{},"itens":{},"scrypt":{}}',
		'['.repeat(100_000),
	].entries()) {
		const p = escrever(t, pc.raiz, `mau-${i}.cofre`);
		await assert.rejects(c.juntarCopia(p, null), /não é uma cópia/, t.slice(0, 40));
		assert.throws(() => novo().adotarCopia(p));
	}
	assert.equal(c.listar().length, 1);
	assert.equal(c.ver(c.listar()[0]!.id), SEGREDO);
});

test('cofres antigos: o id não serve para sair da pasta', async () => {
	const { c } = await criado();
	for (const id of ['../senhas', '..\\senhas', '1/../../senhas', '', '1', '__proto__']) {
		assert.throws(() => c.arquivoAntigo(id), /não está mais/);
		assert.throws(() => c.apagarAntigo(id), /não está mais/);
	}
	assert.ok(fs.existsSync(arquivo()));
});

test('CSV preparado: rápido, sem inventar conta e sem trocar as que já existem', async () => {
	const t = Date.now();
	const { contas } = lerContas(
		[
			'name,url,username,password,note',
			'=cmd|calc,https://a.com,u,p1,',
			'__proto__,constructor,toString,p2,',
			`${'"'.repeat(2)},,,,`,
			`x,https://${'a.'.repeat(20_000)}com,u,${'p'.repeat(5000)},`,
			'"aberta,'.repeat(20_000),
		].join('\n'),
	);
	assert.ok(Date.now() - t < 2000);
	assert.ok(contas.every((c) => c.senha.length <= 1000 && c.nome.length <= 200 && c.site.length <= 500));
	const { c } = await criado();
	c.importar(contas);
	c.importar([{ nome: 'Banco', site: 'https://www.banco.com/login', usuario: 'ANA', senha: 'trocada', notas: '' }]);
	assert.ok(c.listar().some((s) => c.ver(s.id) === SEGREDO));
	assert.equal(({} as { senha?: string }).senha, undefined);
	// Um site parecido não conta como o mesmo.
	assert.notEqual(siteDe('https://banco.com.mau.net'), siteDe('https://banco.com'));
	assert.notEqual(siteDe('https://bаnco.com'), siteDe('https://banco.com'));
});

test('gerador de senhas: sem repetição e sem preferir letras', () => {
	const vistas = new Set<string>();
	const conta = new Map<string, number>();
	for (let i = 0; i < 4000; i++) {
		const s = gerarSenha({ tamanho: 20, numeros: true, simbolos: true });
		assert.ok(!ehFraca(s));
		vistas.add(s);
		for (const l of s.replace(/[^a-z]/g, '')) conta.set(l, (conta.get(l) ?? 0) + 1);
	}
	assert.equal(vistas.size, 4000);
	const vezes = [...conta.values()];
	assert.ok(Math.max(...vezes) / Math.min(...vezes) < 1.35, 'alguma letra sai demais');
});

const montarCopia = (pasta: string, eventos: NovoEvento[] = []) =>
	criarCopiaAutomatica({ arquivo, escolherPasta: async () => pasta, anotar: (e) => eventos.push(e), agora: () => relogio });

test('cópia automática em pendrive hostil: um atalho no lugar da cópia não leva a gravar nem apagar em outro lugar', async () => {
	await criado();
	const pasta = path.join(pc.raiz, 'pendrive');
	fs.mkdirSync(pasta);
	const vital = escrever('vital', pc.raiz, 'vital.txt');
	const copia = montarCopia(pasta);
	await copia.escolher();
	const nome = fs.readdirSync(pasta)[0]!;
	fs.rmSync(path.join(pasta, nome));
	fs.symlinkSync(vital, path.join(pasta, nome));
	fs.symlinkSync(vital, path.join(pasta, `${nome}.novo`));
	// Nomes que parecem do app, para ele apagar.
	for (let i = 10; i < 30; i++) fs.symlinkSync(vital, path.join(pasta, nome.replace(/\d{4}-\d{2}-\d{2}/, `20${i}-01-01`)));
	copia.conferir(true);
	assert.equal(fs.readFileSync(vital, 'utf8'), 'vital');
	assert.equal(fs.readFileSync(path.join(pasta, nome), 'utf8'), fs.readFileSync(arquivo(), 'utf8'));
	assert.ok(!fs.readdirSync(pasta).some((n) => n.endsWith('.novo')));
});

test('cópia automática: o arquivo de estado adulterado não quebra nem espalha', async () => {
	await criado();
	for (const b of ['x', '[]', '{"pasta":"..\\\\x"}', '{"pasta":7,"ultima":"x"}', '{"pasta":"relativa"}']) {
		fs.writeFileSync(path.join(pastas.dados, 'copia-senhas.json'), b);
		const c = montarCopia(pc.raiz);
		c.conferir(true);
		assert.equal(c.estado().pasta, null, b);
	}
});
