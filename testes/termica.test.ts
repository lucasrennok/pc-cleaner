import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AJUSTE_TERMICO_PADRAO, type AjusteTermico } from '../src/compartilhado/tipos.ts';
import { lerLimite } from '../src/main/energia.ts';
import {
	criarTermica,
	escolherProcessador,
	validarAjuste,
	velocidadeNaCurva,
	type PedidoSensor,
	type RespostaSensor,
} from '../src/main/termica.ts';
import { pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
let relogio: number;
let temp: number | null;
let ventoinha: number;
let obedece: boolean;
let aberto: boolean;
let naTomada: boolean;
let falhar: boolean;
let pedidos: PedidoSensor[];
let limites: (number | null)[];
let avisos: string[];
let carga: string;
let disputam: string[];
let dialeto: 'raw' | 'g5' | null;
let entende: 'raw' | 'g5';

beforeEach(() => {
	pc = pcFalso();
	relogio = Date.now();
	temp = 50;
	ventoinha = 30;
	[obedece, aberto, naTomada, falhar] = [true, true, true, false];
	[pedidos, limites, avisos] = [[], [], []];
	carga = '';
	disputam = [];
	dialeto = null;
	entende = 'raw';
});
afterEach(() => pc.desfazer());

const montar = (administrador = true) => {
	const t = criarTermica({
		administrador,
		exigirSenha: () => {
			if (!aberto) throw new Error('trancadas');
		},
		abrirSensores: () => ({
			async pedir(p) {
				if (falhar) throw new Error('caiu');
				pedidos.push(p);
				if (p.dialeto) dialeto = p.dialeto;
				if (obedece && (dialeto ?? 'raw') === entende) ventoinha = p.ventoinha ?? 30;
				return {
					placa:
						temp === null
							? null
							: {
									nome: 'RTX',
									temp: temp - 5,
									uso: 90,
									clock: 1000,
									clockMaximo: 2000,
									watts: 50,
									memoriaUsada: 1,
									memoriaTotal: 2,
									freadaPorCalor: false,
									limiteFabrica: 93,
								},
					temperaturas: { afterburner: null, clevo: temp, zona: null },
					ventoinhas: [{ nome: 'Processador', porcento: ventoinha, rpm: ventoinha * 40 }],
					controle: 'clevo',
					dialeto: dialeto ?? 'raw',
					naTomada,
					erro: null,
				} satisfies RespostaSensor;
			},
			async fechar() {},
		}),
		limitarProcessador: async (p) => void limites.push(p),
		carregar: (alvo) => ((carga = alvo), { parar: () => (carga = '') }),
		usoProcessador: () => 10,
		disputam: async () => disputam,
		notificar: (titulo) => avisos.push(titulo),
		anotar: () => {},
		agora: () => relogio,
		passo: 0,
	});
	const passar = async (n: number) => {
		for (let i = 0; i < n; i++) {
			relogio += 2000;
			await t.tique();
		}
	};
	return { t, passar };
};
const com = (v: Partial<AjusteTermico['ventoinha']>, l: Partial<AjusteTermico['limite']> = {}): AjusteTermico => ({
	ventoinha: { ...AJUSTE_TERMICO_PADRAO.ventoinha, ...v },
	limite: { ...AJUSTE_TERMICO_PADRAO.limite, ...l },
});
const pedido = () => pedidos.at(-1)!;

test('sem administrador ou sem a senha mestra, nada mexe no hardware', async () => {
	const a = montar(false);
	await a.passar(1);
	await assert.rejects(a.t.ajustar(com({ modo: 'maximo' })), /administrador/);
	assert.throws(() => a.t.iniciarEstresse('ambos', 1, 88), /administrador/);
	aberto = false;
	const b = montar();
	await b.passar(1);
	await assert.rejects(b.t.ajustar(com({ modo: 'maximo' })), /trancadas/);
	await assert.rejects(
		b.t.testarVentoinha(async () => {}),
		/trancadas/,
	);
	assert.throws(() => b.t.iniciarEstresse('ambos', 1, 88), /trancadas/);
	assert.ok(pedidos.every((p) => p.ventoinha === null && p.tetoClock === null));
});

test('valores perigosos são corrigidos', () => {
	const a = validarAjuste({
		ventoinha: {
			modo: 'fixa',
			fixa: 0,
			curva: [
				[50, 90],
				[60, 10],
				[70, 5],
				[80, 0],
				[88, 0],
			],
		},
		limite: { ligado: true, temperatura: 500 },
	});
	assert.equal(a.ventoinha.fixa, 30);
	assert.deepEqual(
		a.ventoinha.curva.map(([, p]) => p),
		[90, 90, 90, 90, 100],
	);
	assert.equal(a.limite.temperatura, 95);
	assert.equal(validarAjuste(null).ventoinha.modo, 'automatico');
});

test('a curva sobe entre os pontos', () => {
	const { curva } = AJUSTE_TERMICO_PADRAO.ventoinha;
	assert.equal(velocidadeNaCurva(curva, 20), 30);
	assert.equal(velocidadeNaCurva(curva, 65), 55);
	assert.equal(velocidadeNaCurva(curva, 99), 100);
});

test('a ventoinha segue o ajuste, sobe na hora e desce aos poucos', async () => {
	const { t, passar } = montar();
	await passar(1);
	await t.ajustar(com({ modo: 'curva' }));
	temp = 80;
	await passar(2);
	assert.equal(pedido().ventoinha, 85);
	temp = 50;
	await passar(2);
	assert.equal(pedido().ventoinha, 80);
	await passar(30);
	assert.equal(pedido().ventoinha, 30);
});

test('calor de emergência passa por cima da velocidade fixa', async () => {
	const { t, passar } = montar();
	await passar(1);
	await t.ajustar(com({ modo: 'fixa', fixa: 40 }));
	temp = 91;
	await passar(2);
	assert.equal(pedido().ventoinha, 100);
});

test('se o notebook ignora o comando, tenta o outro dialeto e depois desiste', async () => {
	const { t, passar } = montar();
	disputam = ['Control Center'];
	await passar(1);
	obedece = false;
	await t.ajustar(com({ modo: 'maximo' }));
	await passar(16);
	const e = t.estado();
	assert.equal(e.ajuste.ventoinha.modo, 'automatico');
	assert.equal(pedido().ventoinha, null);
	// Termina no dialeto que o notebook mostrou, para a devolução valer.
	assert.equal(pedido().dialeto, 'raw');
	assert.ok(pedidos.some((p) => p.dialeto === 'g5'));
	assert.deepEqual(avisos, ['Ventoinha no automático']);
	assert.match(e.problemaVentoinha!, /Control Center: feche/);
});

test('um notebook que só entende o segundo dialeto passa a obedecer', async () => {
	const { t, passar } = montar();
	await passar(1);
	entende = 'g5';
	await t.ajustar(com({ modo: 'maximo' }));
	await passar(16);
	assert.equal(t.estado().ajuste.ventoinha.modo, 'maximo');
	assert.equal(ventoinha, 100);
	assert.deepEqual(avisos, []);
});

test('se os sensores caem, solta tudo', async () => {
	const { t, passar } = montar();
	await passar(1);
	await t.ajustar(com({ modo: 'maximo' }));
	await passar(2);
	falhar = true;
	await passar(3);
	assert.equal(t.estado().valendo, false);
	assert.ok(avisos.includes('Controle de temperatura desligado'));
});

test('sem temperatura para olhar, também solta tudo', async () => {
	const { t, passar } = montar();
	await passar(1);
	await t.ajustar(com({ modo: 'fixa', fixa: 40 }));
	temp = null;
	await passar(4);
	assert.equal(t.estado().valendo, false);
	assert.equal(pedido().ventoinha, null);
});

test('o limite aperta aos poucos e solta quando esfria', async () => {
	const { t, passar } = montar();
	await passar(1);
	await t.ajustar(com({}, { ligado: true, temperatura: 85 }));
	temp = 88;
	await passar(1);
	assert.deepEqual(limites, []);
	await passar(1);
	assert.deepEqual(limites, [99]);
	await passar(1);
	assert.equal(pedido().tetoClock, 1600);
	assert.equal(pedido().ventoinha, 100);
	await passar(10);
	assert.deepEqual(limites, [99, 80]);
	temp = 70;
	await passar(17);
	assert.deepEqual(limites, [99, 80, 99]);
	await passar(17);
	assert.deepEqual(limites, [99, 80, 99, null]);
	assert.equal(t.estado().limitando, false);
	assert.equal(pedido().tetoClock, null);
});

test('ao sair do app, o processador e a ventoinha voltam', async () => {
	const { t, passar } = montar();
	await passar(1);
	await t.ajustar(com({ modo: 'maximo' }, { ligado: true, temperatura: 70 }));
	temp = 80;
	await passar(3);
	assert.equal(t.estado().limitando, true);
	await t.encerrar();
	assert.equal(limites.at(-1), null);
	assert.equal(t.estado().valendo, false);
});

test('o teste de estresse para na temperatura escolhida', async () => {
	const { t, passar } = montar();
	await passar(1);
	t.iniciarEstresse('ambos', 3, 85);
	assert.equal(carga, 'ambos');
	temp = 84;
	ventoinha = 90;
	obedece = false;
	await passar(5);
	assert.equal(carga, 'ambos');
	temp = 86;
	await passar(1);
	assert.equal(carga, '');
	const r = t.estado().ultimoEstresse!;
	assert.equal(r.passou, false);
	assert.deepEqual(r.processador, { inicio: 50, maxima: 86 });
	assert.match(r.notas.join(), /acelerou quando esquentou/);
});

test('o teste termina no tempo certo e para se perder a leitura', async () => {
	const { t, passar } = montar();
	await passar(1);
	t.iniciarEstresse('processador', 1, 90);
	temp = 75;
	await passar(31);
	assert.equal(t.estado().ultimoEstresse!.passou, true);
	assert.match(t.estado().ultimoEstresse!.notas.join(), /não acelerou/);
	temp = 50;
	await passar(1);
	t.iniciarEstresse('processador', 1, 90);
	temp = null;
	await passar(1);
	assert.equal(carga, '');
	assert.equal(t.estado().ultimoEstresse!.passou, false);
});

test('o teste não começa sem sensor, na bateria ou com o PC quente', async () => {
	temp = null;
	const a = montar();
	await a.passar(1);
	assert.throws(() => a.t.iniciarEstresse('placa', 1, 88), /não é seguro/);
	temp = 85;
	const b = montar();
	await b.passar(1);
	assert.throws(() => b.t.iniciarEstresse('ambos', 1, 88), /já está quente/);
	temp = 50;
	naTomada = false;
	const c = montar();
	await c.passar(1);
	assert.throws(() => c.t.iniciarEstresse('ambos', 1, 88), /tomada/);
	assert.equal(carga, '');
});

test('o teste da ventoinha acelera, mede e devolve', async () => {
	const { t, passar } = montar();
	await passar(1);
	const r = await t.testarVentoinha(() => passar(1));
	assert.equal(r, 'Funcionando: foi de 1200 para 4000 RPM.');
	await passar(1);
	assert.equal(pedido().ventoinha, null);
});

test('guarda o pico de cada minuto para o histórico', async () => {
	const { t, passar } = montar();
	await passar(40);
	temp = 77;
	await passar(1);
	temp = 50;
	await passar(60);
	assert.equal(Math.max(...t.historico('semana').map((p) => p.processador ?? 0)), 77);
	assert.ok(t.historico('semana').length < 8);
	assert.equal(t.historico('hora').length, 101);
});

test('escolhe a melhor fonte e ignora o número fixo do Windows', () => {
	assert.equal(escolherProcessador({ afterburner: 61, clevo: 60, zona: 40 }).fonte, 'MSI Afterburner');
	assert.equal(escolherProcessador({ afterburner: null, clevo: 60, zona: 40 }).temp, 60);
	assert.equal(escolherProcessador({ afterburner: null, clevo: null, zona: 27.8 }).temp, null);
	assert.equal(escolherProcessador({ afterburner: 0, clevo: 255, zona: 48 }).temp, 48);
});

test('lê o limite do processador em qualquer idioma', () => {
	const saida = `GUID do Esquema de Energia: 381b4222-f694-41f0-9685-ff5bb260df2e  (Equilibrado)
      GUID da Configuração de Energia: bc5038f7-23e0-4960-96da-33abaf5935ec
        Configuração Mínima Possível: 0x00000000
        Configuração Máxima Possível: 0x00000064
        Incremento: 0x00000001
      Índice Atual da Configuração de Corrente Alternada: 0x00000064
      Índice Atual da Configuração de Corrente Contínua: 0x00000050`;
	assert.deepEqual(lerLimite(saida), { plano: '381b4222-f694-41f0-9685-ff5bb260df2e', tomada: 100, bateria: 80 });
	assert.equal(lerLimite('erro'), null);
});
