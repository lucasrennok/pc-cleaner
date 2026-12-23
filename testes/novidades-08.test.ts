import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { NovoEvento } from '../src/compartilhado/tipos.ts';
import { pastas } from '../src/main/caminhos.ts';
import { criarCofre } from '../src/main/cofre.ts';
import { gravarConfig, lerConfig } from '../src/main/config.ts';
import { criarCopiaAutomatica, GUARDAR } from '../src/main/copia-automatica.ts';
import { avaliarDiscos, discosVistos, type DiscoBruto } from '../src/main/saude-discos.ts';
import { pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());
const DIA = 86_400_000;

async function montar() {
	let relogio = new Date(2026, 11, 1, 12).getTime();
	const eventos: NovoEvento[] = [];
	let pasta: string | null = path.join(pc.raiz, 'pendrive');
	fs.mkdirSync(pasta);
	const cofre = criarCofre(
		() => 9999,
		undefined,
		{ N: 2 ** 15, r: 8, p: 1 },
		undefined,
		() => copias.conferir(),
	);
	const copias = criarCopiaAutomatica({
		arquivo: cofre.arquivo,
		escolherPasta: async () => pasta,
		anotar: (e) => eventos.push(e),
		agora: () => relogio,
	});
	const codigo = cofre.criar();
	await cofre.confirmar(codigo.slice(-5));
	const por = (nome: string) => cofre.salvar({ nome, usuario: '', site: '', notas: '', senha: 'uma senha qualquer' });
	return {
		cofre,
		copias,
		codigo,
		eventos,
		por,
		pasta: path.join(pc.raiz, 'pendrive'),
		passar: (d: number) => (relogio += d * DIA),
		desistir: () => (pasta = null),
	};
}
const nomes = (p: string) => fs.readdirSync(p).sort();

test('cópia automática: cada mudança chega ao outro disco, cifrada, e abre com a senha mestra', async () => {
	const m = await montar();
	assert.equal((await m.copias.escolher()).pasta, m.pasta);
	m.por('E-mail');
	assert.equal(nomes(m.pasta).length, 1);
	const copia = path.join(m.pasta, nomes(m.pasta)[0]!);
	assert.match(path.basename(copia), /^senhas-2026-12-01-[0-9a-f]{8}\.cofre$/);
	assert.ok(!fs.readFileSync(copia, 'utf8').includes('E-mail'));
	// O disco daqui queimou: a cópia volta inteira.
	fs.rmSync(pastas.dados, { recursive: true });
	fs.mkdirSync(pastas.dados);
	const outro = criarCofre(() => 5);
	outro.adotarCopia(copia);
	await outro.abrir(m.codigo);
	assert.equal(outro.listar()[0]!.nome, 'E-mail');
});

test('cópia automática: guarda as últimas e não toca em arquivos da pessoa', async () => {
	const m = await montar();
	fs.writeFileSync(path.join(m.pasta, 'senhas-antigas.cofre'), 'minha');
	await m.copias.escolher();
	for (let i = 0; i < GUARDAR + 5; i++) {
		m.passar(1);
		m.por(`conta ${i}`);
	}
	assert.equal(nomes(m.pasta).length, GUARDAR + 1);
	assert.ok(nomes(m.pasta).includes('senhas-antigas.cofre'));
	assert.ok(nomes(m.pasta).some((n) => n.startsWith('senhas-2026-12-16-')));
});

test('cópia automática: trocar a senha mestra apaga as que abriam com a antiga', async () => {
	const m = await montar();
	await m.copias.escolher();
	m.passar(1);
	m.por('a');
	const antes = m.copias.dono();
	await m.cofre.trocar('cavalo bateria grampo correto', 'cavalo bateria grampo correto');
	m.copias.trocouSenha(antes);
	assert.equal(nomes(m.pasta).length, 1);
	assert.ok(!nomes(m.pasta)[0]!.includes(antes));
});

test('cópia automática: pendrive fora não atrapalha salvar, avisa uma vez em 3 dias e volta sozinha', async () => {
	const m = await montar();
	await m.copias.escolher();
	fs.renameSync(m.pasta, `${m.pasta}-fora`);
	m.por('a');
	assert.match(m.copias.estado().erro, /não está disponível/);
	assert.equal(m.eventos.length, 0);
	m.passar(3);
	m.copias.conferir();
	m.copias.conferir();
	assert.equal(m.eventos.length, 1);
	assert.equal(fs.existsSync(m.pasta), false);
	fs.renameSync(`${m.pasta}-fora`, m.pasta);
	m.copias.conferir();
	assert.equal(m.copias.estado().erro, '');
	assert.equal(nomes(m.pasta).length, 2);
	m.copias.parar();
	m.por('b');
	assert.equal(nomes(m.pasta).length, 2);
	m.desistir();
	assert.equal((await m.copias.escolher()).pasta, null);
});

const disco = (resto: Partial<DiscoBruto> = {}): DiscoBruto => ({
	id: 'A',
	nome: 'SSD',
	tipo: 'SSD',
	saude: 'Healthy',
	desgaste: 5,
	erros: 0,
	prevista: false,
	...resto,
});

test('saúde do SSD: avisa uma vez por piora, e cada vez mais sério', () => {
	let vistos = {};
	const olhar = (d: Partial<DiscoBruto>) => {
		const r = avaliarDiscos([disco(d)], vistos);
		vistos = r.vistos;
		return r.avisos.map((a) => a.gravidade);
	};
	assert.deepEqual(olhar({}), []);
	assert.deepEqual(olhar({ desgaste: 82 }), ['atencao']);
	assert.deepEqual(olhar({ desgaste: 85 }), []);
	assert.deepEqual(olhar({ desgaste: 91 }), ['atencao']);
	assert.deepEqual(olhar({ desgaste: 91, erros: 3 }), ['atencao']);
	assert.deepEqual(olhar({ desgaste: 91, erros: 3 }), []);
	assert.deepEqual(olhar({ saude: 'Warning', erros: 3 }), ['perigo']);
	assert.deepEqual(olhar({ prevista: true, erros: 3 }), ['perigo']);
	assert.deepEqual(olhar({ prevista: true, erros: 3 }), []);
});

test('saúde do SSD: sem medida ou com número absurdo, não inventa problema', () => {
	assert.deepEqual(avaliarDiscos([disco({ desgaste: null, erros: null }), disco({ id: 'B', desgaste: 255 })], {}).avisos, []);
	// Erros antigos, de antes do app, não são novidade.
	assert.deepEqual(avaliarDiscos([disco({ erros: 40 })], {}).avisos, []);
	const { vistos } = avaliarDiscos([], { A: { nivel: 4, erros: 1 } });
	assert.deepEqual(vistos, { A: { nivel: 4, erros: 1 } });
	fs.writeFileSync(path.join(pastas.dados, 'discos-vistos.json'), '{"A":{"nivel":"x"},"B":{"nivel":1,"erros":2},"C":null}');
	assert.deepEqual(discosVistos.ler(), { B: { nivel: 1, erros: 2 } });
});

test('tamanho do texto: só os tamanhos da lista', () => {
	assert.equal(gravarConfig({ tamanho: 150 }).tamanho, 150);
	assert.equal(gravarConfig({ tamanho: 5000 }).tamanho, 100);
	assert.equal(gravarConfig({ tamanho: 90 }).tamanho, 90);
	assert.equal(lerConfig().pontoRestauracao, true);
});
