import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { pastas } from '../src/main/caminhos.ts';
import { arrumar, criarCodigo, criarCofre, ehFraca, gerarSenha } from '../src/main/cofre.ts';
import { pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
let relogio = 0;
beforeEach(() => {
	pc = pcFalso();
	relogio = 1_000_000;
});
afterEach(() => pc.desfazer());

// Conta mais leve que a de verdade, só para os testes serem rápidos.
const novo = () =>
	criarCofre(
		() => 10,
		() => relogio,
		{ N: 2 ** 15, r: 8, p: 1 },
	);
const arquivo = () => path.join(pastas.dados, 'senhas.cofre');
const conta = { nome: 'E-mail', usuario: 'ana@example.com', site: 'example.com', notas: 'nota secreta', senha: 'Tr4vess@o-azul-91' };

async function criado() {
	const c = novo();
	const codigo = c.criar();
	await c.confirmar(codigo.slice(-5));
	return { c, codigo };
}

test('o código é aleatório, tem 25 letras e nada é gravado antes de confirmar', async () => {
	assert.match(criarCodigo(), /^([0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/);
	assert.notEqual(criarCodigo(), criarCodigo());
	const c = novo();
	const codigo = c.criar();
	assert.equal(c.criar(), codigo);
	await assert.rejects(c.confirmar('XXXXX'), /não bate/);
	assert.deepEqual(fs.readdirSync(pastas.dados), []);
	assert.equal(c.estado().novo, true);
});

test('guarda tudo cifrado e abre só com a senha certa', async () => {
	const { c, codigo } = await criado();
	c.salvar(conta);
	const texto = fs.readFileSync(arquivo(), 'utf8');
	for (const s of [conta.senha, conta.usuario, conta.nome, 'nota secreta', codigo, codigo.replaceAll('-', '')])
		assert.ok(!texto.includes(s));

	const outro = novo();
	assert.throws(() => outro.listar(), /trancadas/);
	await assert.rejects(outro.abrir('errada'), /errada/);
	assert.equal(outro.estado().aberto, false);
	// Copiado do papel em minúsculas e sem traços também vale.
	await outro.abrir(codigo.toLowerCase().replaceAll('-', ' '));
	const [i] = outro.listar();
	assert.equal(i!.usuario, conta.usuario);
	assert.ok(!('senha' in i!));
	assert.equal(outro.ver(i!.id), conta.senha);
});

test('um arquivo mexido não abre', async () => {
	const { c, codigo } = await criado();
	c.salvar(conta);
	const a = JSON.parse(fs.readFileSync(arquivo(), 'utf8')) as { itens: { dados: string } };
	const b = Buffer.from(a.itens.dados, 'base64');
	b[3]! ^= 1;
	a.itens.dados = b.toString('base64');
	fs.writeFileSync(arquivo(), JSON.stringify(a));
	await assert.rejects(novo().abrir(codigo));
});

test('cinco erros fazem esperar, e a espera dobra', async () => {
	const { codigo } = await criado();
	const c = novo();
	for (let i = 0; i < 5; i++) await assert.rejects(c.abrir('errada'), /errada/);
	await assert.rejects(c.abrir(codigo), /Espere 30/);
	relogio += 30_000;
	await assert.rejects(c.abrir('errada'), /errada/);
	assert.equal(c.estado().espera, 60);
	relogio += 60_000;
	assert.equal((await c.abrir(codigo)).aberto, true);
});

test('tranca sozinho sem uso', async () => {
	const { c } = await criado();
	relogio += 9 * 60_000;
	c.listar();
	relogio += 9 * 60_000;
	c.listar();
	relogio += 11 * 60_000;
	assert.throws(() => c.exigir(), /trancadas/);
	assert.equal(c.estado().aberto, false);
});

test('trocar a senha mestra exige estar aberto, repetir e ser forte, e invalida a antiga', async () => {
	const { c, codigo } = await criado();
	c.salvar(conta);
	const forte = 'girafa lilas Compra 7 pregos';
	await assert.rejects(c.trocar(forte, forte + 'x'), /não são iguais/);
	await assert.rejects(c.trocar('curta', 'curta'), /12 letras/);
	await assert.rejects(c.trocar('aaaaaaaaaaaaaa', 'aaaaaaaaaaaaaa'), /adivinhar/);
	assert.equal((await c.trocar(forte, forte)).gerada, false);
	assert.ok(!fs.existsSync(`${arquivo()}.anterior`));
	await assert.rejects(novo().abrir(codigo), /errada/);
	const outro = novo();
	await outro.abrir(forte);
	assert.equal(outro.listar().length, 1);
	outro.trancar();
	await assert.rejects(outro.trocar(forte, forte), /trancadas/);
});

test('editar sem digitar senha mantém a antiga, e excluir tira', async () => {
	const { c } = await criado();
	c.salvar(conta);
	c.salvar({ ...conta, nome: 'Outra' });
	assert.deepEqual(
		c.listar().map((s) => s.repetida),
		[1, 1],
	);
	const { id } = c.listar()[0]!;
	c.salvar({ ...conta, id, nome: 'E-mail novo', senha: '' });
	assert.equal(c.ver(id), conta.senha);
	c.excluir(id);
	assert.equal(c.listar().length, 1);
	assert.throws(() => c.salvar({ ...conta, nome: ' ' }), /nome/);
});

test('uma cópia volta em outro PC, e um arquivo qualquer é recusado', async () => {
	const { c, codigo } = await criado();
	c.salvar(conta);
	const copia = path.join(pc.raiz, 'copia.cofre');
	c.salvarCopia(copia);
	fs.rmSync(arquivo());
	fs.rmSync(`${arquivo()}.anterior`);
	const outro = novo();
	const lixo = path.join(pc.raiz, 'lixo.cofre');
	fs.writeFileSync(lixo, '{"versao":1}');
	assert.throws(() => outro.adotarCopia(lixo), /não é uma cópia/);
	assert.equal(outro.adotarCopia(copia).aberto, false);
	await outro.abrir(codigo);
	assert.equal(outro.listar()[0]!.nome, 'E-mail');
	// Com senhas aqui, uma cópia nunca entra no lugar delas, e juntar exige a senha mestra.
	assert.throws(() => outro.adotarCopia(copia), /Já há senhas/);
	outro.trancar();
	await assert.rejects(outro.juntarCopia(copia, null), /trancadas/);
});

test('gera senhas com o que foi pedido', () => {
	for (let i = 0; i < 50; i++) {
		const s = gerarSenha({ tamanho: 16, numeros: true, simbolos: true });
		assert.equal(s.length, 16);
		assert.match(s, /[a-z]/);
		assert.match(s, /[A-Z]/);
		assert.match(s, /\d/);
		assert.match(s, /[^a-zA-Z\d]/);
		assert.equal(ehFraca(s), false);
	}
	assert.match(gerarSenha({ tamanho: 12, numeros: false, simbolos: false }), /^[a-zA-Z]{12}$/);
	assert.equal(ehFraca('senha12345'), true);
	assert.equal(arrumar('minha frase longa'), 'minha frase longa');
});
