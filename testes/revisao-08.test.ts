import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { CONFIG_PADRAO, type Aparelho } from '../src/compartilhado/tipos.ts';
import { diaDe } from '../src/compartilhado/formato.ts';
import { criarAparelhos } from '../src/main/aparelhos.ts';
import { criarArquivosVigiados } from '../src/main/arquivos-vigiados.ts';
import { versaoQueFicou } from '../src/main/atualizacoes.ts';
import { pastas } from '../src/main/caminhos.ts';
import { criarCofre } from '../src/main/cofre.ts';
import { gravarConfig, lerConfig } from '../src/main/config.ts';
import { explicar } from '../src/main/erros-conhecidos.ts';
import { limparPassagem, prazoDe } from '../src/main/executar.ts';
import { criarModoJogo } from '../src/main/modo-jogo.ts';
import { criarProcuraDeVersao } from '../src/main/versao.ts';
import { criarVigia, type Ferramentas } from '../src/main/vigia.ts';
import { escrever, pcFalso } from './apoio.ts';

// Erros achados na revisão completa de 23/12/2026. Cada teste falha no código de antes.

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());
test('senhas: um arquivo estragado volta da versão anterior', async () => {
	const c = criarCofre(() => 5, undefined, { N: 2 ** 15, r: 8, p: 1 });
	const codigo = c.criar();
	await c.confirmar(codigo.slice(-5));
	c.salvar({ nome: 'a', usuario: '', site: '', notas: '', senha: 'primeira' });
	c.salvar({ nome: 'b', usuario: '', site: '', notas: '', senha: 'segunda' });
	c.trancar();
	fs.writeFileSync(path.join(pastas.dados, 'senhas.cofre'), '{"versao":1,"ger');
	assert.equal(c.estado().novo, false);
	await c.abrir(codigo);
	assert.deepEqual(
		c.listar().map((s) => s.nome),
		['a'],
	);
	assert.ok(fs.existsSync(path.join(pastas.dados, 'senhas.cofre.estragado')));
	c.esquecer(false);
	assert.deepEqual(
		fs.readdirSync(pastas.dados).filter((n) => n.startsWith('senhas.cofre')),
		[],
	);
});

test('configurações: gravação que falha no meio não apaga as de antes', (t) => {
	gravarConfig({ diasBackup: 77 });
	t.mock.method(fs, 'fsyncSync', () => {
		throw new Error('disco cheio');
	});
	assert.throws(() => gravarConfig({ diasBackup: 5 }));
	assert.equal(lerConfig().diasBackup, 77);
});

test('versão nova: sem internet, tenta de novo na próxima volta e não em 12 horas', async () => {
	let pedidos = 0;
	const p = criarProcuraDeVersao({
		atual: '0.7.0',
		ligada: () => true,
		aoAchar: () => {},
		agora: () => 1_000_000_000,
		buscar: async () => {
			if (++pedidos === 1) throw new TypeError('fetch failed');
			return Response.json([{ tag_name: 'v0.8.0' }]);
		},
	});
	await assert.rejects(p.procurar());
	assert.equal((await p.procurar())?.versao, '0.8.0');
	await p.procurar();
	assert.equal(pedidos, 2);
});

test('atualização parada: só reinstala a antiga se o winget disser que o programa sumiu', () => {
	assert.equal(versaoQueFicou(0, 'Nome Id Versao\nGit Git.Git 2.56.0', 'Git.Git'), '2.56.0');
	assert.equal(versaoQueFicou(0x8a150014, 'Nenhum pacote instalado', 'Git.Git'), null);
	assert.equal(versaoQueFicou(-1978335212, '', 'Git.Git'), null);
	assert.throws(() => versaoQueFicou(-1978335226, 'Falha ao abrir a fonte', 'Git.Git'), /não deu para conferir/);
});

const nada = { feitos: 1, bytes: 0, avisos: [], backupId: null };
const ferramentas = (resto: Partial<Ferramentas>): Ferramentas => ({
	config: () => ({ ...CONFIG_PADRAO, vigia: true, vigiar: { ...CONFIG_PADRAO.vigiar, arquivos: false } }),
	administrador: false,
	retrato: async () => ({ programas: [], inicializacao: [], servicos: [], tarefas: [] }),
	medirRede: async () => ({
		quando: 0,
		situacao: 'boa',
		texto: '',
		dnsMs: 1,
		roteador: null,
		internet: { ms: 9, perda: 0, oscilacao: 0 },
	}),
	procurarAtaque: async () => null,
	bloquearIp: async () => nada,
	liberarIp: async () => {},
	avaliarArquivos: async () => [],
	analisarAtualizacoes: async () => ({ itens: [], falhas: [], quando: 0 }),
	anotar: () => {},
	notificar: () => {},
	...resto,
});

test('vigia: abrir o app de novo não repete o que é diário ou semanal', async () => {
	let relogio = 1_700_000_000_000;
	let atualizacoes = 0;
	let vazamentos = 0;
	const abrir = () =>
		criarVigia(
			ferramentas({
				agora: () => relogio,
				analisarAtualizacoes: async () => (atualizacoes++, { itens: [], falhas: [], quando: 0 }),
				procurarVazamentos: async () => (vazamentos++, []),
			}),
		);
	await abrir().rodada();
	relogio += 3_600_000;
	await abrir().rodada();
	assert.deepEqual([atualizacoes, vazamentos], [1, 1]);
	relogio += 24 * 3_600_000;
	await abrir().rodada();
	assert.deepEqual([atualizacoes, vazamentos], [2, 1]);
	// Relógio atrasado, como quando acaba a bateria da placa-mãe: não pode parar de verificar.
	relogio -= 400 * 86_400_000;
	await abrir().rodada();
	assert.deepEqual([atualizacoes, vazamentos], [3, 2]);
});

test('vigia: sem internet, a verificação diária tenta de novo em 15 minutos', async () => {
	let relogio = 1_700_000_000_000;
	let vezes = 0;
	const v = criarVigia(
		ferramentas({
			agora: () => relogio,
			analisarAtualizacoes: async () => (vezes++, { itens: [], falhas: ['Windows Update: sem internet'], quando: 0 }),
		}),
	);
	await v.rodada();
	relogio += 10 * 60_000;
	await v.rodada();
	assert.equal(vezes, 1);
	relogio += 6 * 60_000;
	await v.rodada();
	assert.equal(vezes, 2);
});

test('vigia: olha a pasta Downloads de verdade, mesmo em outro disco', async () => {
	pastas.baixados = path.join(pc.raiz, 'D', 'Baixados');
	fs.mkdirSync(pastas.baixados, { recursive: true });
	let ligada = true;
	const vistos: string[] = [];
	const v = criarVigia(
		ferramentas({
			config: () => ({ ...CONFIG_PADRAO, vigia: ligada }),
			avaliarArquivos: async (a) => (vistos.push(...a), []),
		}),
	);
	v.ajustar();
	const novo = escrever('x', pastas.baixados, 'instalador.exe');
	for (let i = 0; i < 80 && !vistos.length; i++) await new Promise((ok) => setTimeout(ok, 100));
	ligada = false;
	v.ajustar();
	assert.deepEqual(vistos, [novo]);
});

const interfaces = () => ({
	wifi: [{ address: '10.0.0.5', netmask: '', family: 'IPv4' as const, mac: '02:00:00:00:00:05', internal: false, cidr: '10.0.0.5/24' }],
});
test('aparelhos: a Vigia só procura nas redes onde a pessoa já procurou', async () => {
	let mac = 'AA-00-00-00-00-01';
	const varridas: boolean[] = [];
	const a = criarAparelhos({
		roteador: async () => '10.0.0.1',
		procurar: async (e) => {
			varridas.push(e.varrer);
			return { roteador: '10.0.0.1', vizinhos: [{ ip: '10.0.0.1', mac }], nomes: [], respondem: [], upnp: [] };
		},
		interfaces,
		abrirSite: async () => {},
		anotar: () => {},
		avisar: () => {},
	});
	await a.op.analisarAparelhos();
	await a.vigiar();
	assert.deepEqual(varridas, [true, false, true]);
	// Outro roteador com o mesmo endereço: o Wi-Fi da faculdade.
	mac = 'BB-00-00-00-00-01';
	await a.vigiar();
	assert.deepEqual(varridas, [true, false, true, false]);
});

test('aparelhos: o resultado das portas não se perde se a Vigia refizer a lista no meio', async () => {
	let soltar = () => {};
	const espera = new Promise<void>((ok) => (soltar = ok));
	const a = criarAparelhos({
		roteador: async () => '10.0.0.1',
		procurar: async () => ({
			roteador: '10.0.0.1',
			vizinhos: [{ ip: '10.0.0.1', mac: 'AA-00-00-00-00-01' }],
			nomes: [],
			respondem: [],
			upnp: [],
		}),
		interfaces,
		bater: async (_ip, p) => (await espera, p === 80),
		abrirSite: async () => {},
		anotar: () => {},
		avisar: () => {},
	});
	const roteador = (l: { itens: Aparelho[] }) => l.itens.find((x) => x.papel === 'roteador')!;
	const { id } = roteador(await a.op.analisarAparelhos());
	const portas = a.op.verPortas(id, false);
	await a.op.analisarAparelhos();
	soltar();
	assert.deepEqual(
		roteador(await portas).portas?.map((p) => p.porta),
		[80],
	);
});

test('integridade: aceitar um arquivo durante a verificação da Vigia não se perde', async () => {
	const hosts = escrever('a', pastas.windows, 'System32', 'drivers', 'etc', 'hosts');
	let segurar: Promise<void> | null = null;
	const v = criarArquivosVigiados({
		ler: async () => {
			await segurar;
			return { drivers: [], assinaturas: [], secureBoot: true, modoDeTeste: false };
		},
		antivirus: async () => [],
		abrirSite: async () => {},
		escolherArquivo: async () => null,
		anotar: () => {},
		avisar: () => {},
	});
	await v.op.analisarIntegridade();
	fs.writeFileSync(hosts, 'b');
	const item = (await v.op.analisarIntegridade()).itens.find((i) => i.nome === 'hosts')!;
	assert.equal(item.nivel, 'atencao');
	let soltar = () => {};
	segurar = new Promise((ok) => (soltar = ok));
	const vigia = v.vigiar();
	const aceito = v.op.aceitarArquivos([item.id]);
	setTimeout(soltar, 20);
	await Promise.all([vigia, aceito]);
	segurar = null;
	assert.equal((await v.op.analisarIntegridade()).itens.find((i) => i.nome === 'hosts')!.nivel, 'ok');
});

test('modo jogo: um ajuste que saiu do app não impede de ligar, e recuperar não apaga a sessão nova', async () => {
	fs.writeFileSync(
		path.join(pastas.dados, 'jogo.json'),
		JSON.stringify({ ajustes: ['ajuste-antigo', 'gravacao'], programas: [], jogos: [] }),
	);
	const j = criarModoJogo({
		config: () => CONFIG_PADRAO,
		administrador: true,
		lerWindows: async () => ({ valores: [], servicos: [], plano: '', planos: [] }),
		aplicar: async (ops) => ops.map(() => ({ ok: true, erro: null })),
		programas: async () => [],
		pesados: async () => [],
		vivo: () => true,
		notificar: () => {},
		anotar: () => {},
	});
	const [e] = await Promise.all([j.ligar(0), j.recuperar()]);
	assert.equal(e.ligado, true);
	assert.ok(fs.existsSync(path.join(pastas.dados, 'jogo-em-andamento.json')), 'sem isto, uma queda não teria como ser desfeita');
	await j.desligar();
});

test('sobras de passagem são apagadas, e script que muda o PC nunca tem prazo', () => {
	const id = '01234567-89ab-cdef-0123-456789abcdef';
	for (const n of [`tmp-${id}-entrada.json`, `fps-${id}.csv`, 'config.json', 'tmp-meu.txt']) escrever('{}', pastas.dados, n);
	limparPassagem();
	assert.deepEqual(fs.readdirSync(pastas.dados).sort(), ['config.json', 'tmp-meu.txt']);
	for (const n of fs.readdirSync(path.resolve(import.meta.dirname, '../src/ps')).map((x) => x.replace('.ps1', ''))) {
		const texto = fs.readFileSync(path.resolve(import.meta.dirname, '../src/ps', `${n}.ps1`), 'utf8');
		if (
			/\b(Set|New|Remove|Stop|Start|Enable|Disable)-(Item|ItemProperty|Service|Process|NetFirewall\w+|AppxPackage|Windows\w+)\b/.test(
				texto,
			) &&
			n !== 'comum'
		)
			assert.equal(prazoDe(n), null, n);
	}
	assert.ok(prazoDe('retrato')! > 0);
});

test('datas de arquivo usam o fuso da pessoa', () => assert.equal(diaDe(new Date(2026, 11, 3, 23, 30)), '2026-12-03'));

test('o número da linha de um erro não é confundido com um código do Windows', () => {
	assert.equal(explicar('Error: algo estranho\n    at fazer (main.mjs:12:1618)'), null);
	assert.match(explicar('O instalador falhou (código 1618)\n    at x (main.mjs:1:2)')!.titulo, /Outra instalação/);
});
