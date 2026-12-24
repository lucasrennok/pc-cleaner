import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
	CONFIG_PADRAO,
	type AnalisePrivacidade,
	type Ataque,
	type Config,
	type Espiao,
	type SituacaoRede,
	type UsoDeSensor,
} from '../src/compartilhado/tipos.ts';
import { criarVigia, novidades, type Ferramentas, type Retrato } from '../src/main/vigia.ts';
import { pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
before(() => (pc = pcFalso()));
after(() => pc.desfazer());

const vazio: Retrato = { programas: [], inicializacao: [], servicos: [], tarefas: [] };
let config: Config;
let relogio: number;
let retrato: Retrato;
let situacao: SituacaoRede;
let ataque: Ataque | null;
let eventos: string[];
let avisos: string[];
let bloqueios: string[];

beforeEach(() => {
	pc.desfazer();
	pc = pcFalso();
	config = { ...CONFIG_PADRAO, vigia: true };
	relogio = 1_000_000_000_000;
	retrato = { ...vazio, programas: ['Git version 2.56.0'] };
	situacao = 'boa';
	ataque = null;
	[eventos, avisos, bloqueios] = [[], [], []];
});

const montar = (resto: Partial<Ferramentas> = {}) =>
	criarVigia({
		config: () => config,
		administrador: true,
		retrato: async () => retrato,
		medirRede: async () => ({
			quando: relogio,
			situacao,
			texto: '',
			dnsMs: 1,
			roteador: null,
			internet: { ms: 9, perda: 0, oscilacao: 0 },
		}),
		procurarAtaque: async () => ataque,
		bloquearIp: async (ip) => (bloqueios.push(ip), { feitos: 1, bytes: 0, avisos: [], backupId: null }),
		liberarIp: async (ip) => void (bloqueios = bloqueios.filter((b) => b !== ip)),
		avaliarArquivos: async () => [],
		analisarAtualizacoes: async () => ({ itens: [], falhas: [], quando: relogio }),
		anotar: (e) => void eventos.push(e.titulo),
		notificar: (t) => void avisos.push(t),
		agora: () => relogio,
		...resto,
	});
const passar = (minutos: number) => (relogio += minutos * 60_000);

test('atualizar a versão não conta como programa novo', () => {
	const antes = { ...vazio, programas: ['Git version 2.56.0', 'Python 3.15.2 (64-bit)'] };
	const agora = { ...vazio, programas: ['Git version 2.57.1', 'Python 3.15.3 (64-bit)', 'Novo'], tarefas: ['T{ab-12}'] };
	assert.deepEqual(
		novidades(antes, agora).map((n) => n.nome),
		['Novo', 'T{ab-12}'],
	);
});

test('primeiro retrato não avisa, e depois só o que é novo', async () => {
	const v = montar();
	await v.rodada();
	assert.deepEqual(eventos, []);
	retrato = { ...retrato, programas: [...retrato.programas, 'Estranho'], servicos: ['Serviço X'] };
	await v.rodada();
	assert.deepEqual(eventos, [], 'ainda não deu o intervalo');
	passar(21);
	await v.rodada();
	assert.deepEqual(eventos, ['Programa novo: Estranho', 'Serviço novo: Serviço X']);
	passar(21);
	await v.rodada();
	assert.equal(eventos.length, 2, 'não repete');
});

test('internet: avisa na segunda falha seguida e quando volta', async () => {
	const v = montar();
	situacao = 'provedor';
	await v.rodada();
	assert.deepEqual(eventos, []);
	passar(11);
	await v.rodada();
	passar(11);
	await v.rodada();
	assert.deepEqual(eventos, ['Internet instável']);
	situacao = 'boa';
	passar(11);
	await v.rodada();
	assert.deepEqual(eventos, ['Internet instável', 'Internet voltou ao normal']);
	assert.deepEqual(avisos, ['Internet instável']);
});

test('ataque: só bloqueia se a pessoa ligou, e libera em 1 hora', async () => {
	ataque = { motivo: 'teste', origens: [{ ip: '203.0.113.7', conexoes: 200 }] };
	const v = montar();
	await v.rodada();
	assert.deepEqual([eventos.length, bloqueios], [1, []]);
	config = { ...config, bloquearAtaques: true };
	passar(4);
	await v.rodada();
	assert.deepEqual(bloqueios, ['203.0.113.7']);
	assert.equal(avisos.length, 1, 'uma notificação por hora');
	ataque = null;
	passar(61);
	await v.rodada();
	assert.deepEqual(bloqueios, []);
});

test('ataque: quem a pessoa disse que conhece não é barrado de novo', async () => {
	config.bloquearAtaques = true;
	ataque = {
		motivo: 'x',
		origens: [
			{ ip: '203.0.113.9', conexoes: 200 },
			{ ip: '203.0.113.10', conexoes: 200 },
		],
	};
	await montar({ ehConfiavel: (ip) => ip === '203.0.113.9' }).rodada(true);
	assert.deepEqual(bloqueios, ['203.0.113.10']);
});

test('espiões: na primeira vez só o perigoso, depois tudo o que é novo, uma vez', async () => {
	const uso = (programa: string): UsoDeSensor => ({ sensor: 'camera', programa, caminho: `C:\\${programa}.exe`, emUso: false, ultimo: 1 });
	const espiao = (nome: string, nivel: Espiao['nivel']): Espiao => ({
		id: nome,
		tipo: 'controle',
		nivel,
		certeza: 'conhecido',
		assinante: '',
		nome,
		caminho: '',
		aberto: true,
		texto: '',
	});
	let p: AnalisePrivacidade = {
		completo: false,
		aceitos: [],
		usos: [uso('Zoom')],
		itens: [espiao('AnyDesk', 'atencao'), espiao('xmrig', 'perigo')],
	};
	const v = montar({ analisarPrivacidade: async () => p });
	await v.rodada(true);
	assert.deepEqual(eventos, ['Controle remoto: xmrig']);
	p = { ...p, usos: [uso('Zoom'), uso('Estranho')], itens: [...p.itens, espiao('RustDesk', 'atencao')] };
	await v.rodada(true);
	await v.rodada(true);
	assert.deepEqual(eventos.slice(1), ['Controle remoto: RustDesk', 'Estranho usou a câmera pela primeira vez']);
});

test('respeita o que foi desligado e a pausa', async () => {
	config = { ...config, vigiar: { ...config.vigiar, trafego: false } };
	ataque = { motivo: 'teste', origens: [] };
	const v = montar();
	await v.rodada();
	assert.deepEqual(eventos, []);
	config = { ...config, vigiar: { ...config.vigiar, trafego: true } };
	v.pausar(60);
	await v.rodada();
	assert.deepEqual(eventos, []);
	passar(61);
	assert.equal(v.estado().pausadaAte, null);
	await v.rodada();
	assert.equal(eventos.length, 1);
});

test('uma verificação que falha não derruba as outras', async () => {
	const v = montar({ retrato: () => Promise.reject(new Error('falhou')) });
	ataque = { motivo: 'teste', origens: [] };
	await v.rodada();
	assert.equal(eventos.length, 1);
});

test('programa: atualizar não faz um antigo virar novo, e a data aparece no aviso', async () => {
	const detalhes: string[] = [];
	const v = montar({
		anotar: (e) => {
			eventos.push(e.titulo);
			detalhes.push(`${e.gravidade}: ${e.detalhe}`);
		},
	});
	const depois = async (r: Partial<Retrato>) => {
		retrato = { ...retrato, ...r };
		passar(21);
		await v.rodada();
	};
	await v.rodada();
	const antes = retrato.programas;
	await depois({ programas: [...antes, 'Rocket League®'] });
	assert.deepEqual(eventos, ['Programa novo: Rocket League®']);
	// Some no meio de uma atualização e volta.
	await depois({ programas: antes });
	await depois({ programas: [...antes, 'Rocket League®'] });
	assert.equal(eventos.length, 1);
	const d = new Date();
	const hoje = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
	await depois({
		programas: [...retrato.programas, 'De 2024', 'De hoje', 'Data torta'],
		datas: [
			{ nome: 'De 2024', data: '20240105' },
			{ nome: 'De hoje', data: hoje },
			{ nome: 'Data torta', data: '05/01/24' },
		],
	});
	assert.deepEqual(eventos.slice(1), ['Programa voltou à lista: De 2024', 'Programa novo: De hoje', 'Programa novo: Data torta']);
	assert.match(detalhes[1]!, /^info: .*05\/01\/2024/);
	assert.match(detalhes[2]!, /^atencao: Instalado ou atualizado em/);
	assert.match(detalhes[3]!, /^atencao: Pode ter vindo/);
});
