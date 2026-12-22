import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { CONFIG_PADRAO, type Config, type ProgramaPesado } from '../src/compartilhado/tipos.ts';
import {
	ALTO_DESEMPENHO,
	definicao,
	estaPronto,
	existe,
	inverso,
	operacoes,
	opValida,
	type EstadoWindows,
	type Op,
} from '../src/main/ajustes.ts';
import { pastas } from '../src/main/caminhos.ts';
import { avaliarDrivers, componentesFaltando } from '../src/main/drivers.ts';
import { dicasDoHardware, montarFicha, versaoNvidia, type HardwareBruto } from '../src/main/ficha.ts';
import { candidatos } from '../src/main/guias.ts';
import { agruparProcessos, ehJogo, motivoIntocavel, nomeDoJogo, podeSerJogo } from '../src/main/jogos.ts';
import { criarModoJogo } from '../src/main/modo-jogo.ts';
import { escrever, pcFalso } from './apoio.ts';

const EQUILIBRADO = '381b4222-f694-41f0-9685-ff5bb260df2e';
const JOGO = 'D:\\Steam\\steamapps\\common\\Hollow Knight\\hollow_knight.exe';
const MEDAL = 'C:\\Users\\Ana\\AppData\\Local\\Medal\\Medal.exe';
const NAVEGADOR = 'C:\\Navegador\\navegador.exe';

let pc: ReturnType<typeof pcFalso>;
let relogio: number;
let config: Config;
let windows: EstadoWindows;
let aplicados: Op[][];
let feitos: [string, string][];
let vivos: Set<number>;
let avisos: string[];
let pesados: Partial<ProgramaPesado>[];

beforeEach(() => {
	pc = pcFalso();
	relogio = 1_000_000;
	config = { ...CONFIG_PADRAO, detectarJogos: true };
	windows = {
		valores: [
			{ chave: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', nome: 'HistoricalCaptureEnabled', valor: 1 },
			{ chave: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', nome: 'AppCaptureEnabled', valor: null },
			{ chave: 'HKCU:\\System\\GameConfigStore', nome: 'GameDVR_Enabled', valor: 1 },
		],
		servicos: [
			{ nome: 'wuauserv', estado: { inicio: 'Manual', rodando: true } },
			{ nome: 'DiagTrack', estado: { inicio: 'Automatic', rodando: true } },
		],
		plano: EQUILIBRADO,
		planos: [EQUILIBRADO, ALTO_DESEMPENHO],
	};
	[aplicados, feitos, avisos, pesados] = [[], [], [], []];
	vivos = new Set([7]);
});
afterEach(() => pc.desfazer());

const montar = (administrador = true) =>
	criarModoJogo({
		config: () => config,
		administrador,
		lerWindows: async () => windows,
		aplicar: async (ops) => (aplicados.push(ops), ops.map(() => ({ ok: true, erro: null }))),
		programas: async (acao, caminhos) => {
			caminhos.forEach((c) => feitos.push([acao, c]));
			return caminhos.map((caminho) => ({ caminho, fez: true, erro: null }));
		},
		pesados: async () => pesados as ProgramaPesado[],
		vivo: (pid) => vivos.has(pid),
		notificar: (t, x) => avisos.push(`${t}|${x}`),
		anotar: () => {},
		agora: () => relogio,
	});
const comMedal = (m: ReturnType<typeof montar>) =>
	m.mudarPreferencias((p) => ({
		...p,
		programas: [
			{ caminho: MEDAL, nome: 'Medal', acao: 'fechar' },
			{ caminho: NAVEGADOR, nome: 'Navegador', acao: 'prioridade' },
		],
	}));
const frente = (caminho: string, telaCheia = true, pid = 7) => ({ pid, caminho, telaCheia });

test('desfazer devolve exatamente o que havia, até o valor que não existia', () => {
	const d = definicao('gravacao');
	assert.equal(estaPronto(d, windows), false);
	const volta = inverso(operacoes(d, windows, true), windows);
	assert.deepEqual(
		volta.map((o) => o.tipo === 'valor' && o.valor),
		[1, null, 1],
	);
	const s = definicao('servico-telemetria');
	assert.deepEqual(inverso(operacoes(s, windows, true), windows), [
		{ tipo: 'servico', nome: 'DiagTrack', inicio: 'Automatic', rodar: true },
	]);
	assert.equal(existe(definicao('agendamento-gpu'), windows), false);
});

test('só refaz de arquivo o que é ajuste conhecido', () => {
	assert.ok(inverso(operacoes(definicao('gravacao'), windows, true), windows).every(opValida));
	assert.equal(opValida({ tipo: 'valor', chave: 'HKLM:\\SOFTWARE\\Outra', nome: 'X', valor: 1 }), false);
	assert.equal(opValida({ tipo: 'servico', nome: 'WinDefend', inicio: 'Disabled', rodar: false }), false);
	assert.equal(opValida({ tipo: 'plano', guid: 'x & calc' }), false);
});

test('liga, fecha o que foi escolhido e devolve tudo quando o jogo fecha', async () => {
	config.modoJogoSozinho = true;
	const m = montar();
	comMedal(m);
	m.frente(frente(JOGO));
	await m.tique();
	assert.equal(m.estado().ligado, false);
	relogio += 11_000;
	await m.tique();
	const e = m.estado();
	assert.equal(e.ligado, true);
	assert.equal(e.jogo!.nome, 'Hollow Knight');
	assert.deepEqual(feitos, [
		['baixar', NAVEGADOR],
		['fechar', MEDAL],
	]);
	assert.ok(aplicados[0]!.some((o) => o.tipo === 'plano' && o.guid === ALTO_DESEMPENHO));

	// Alt+Tab não desliga.
	m.frente(frente(NAVEGADOR, false, 9));
	await m.tique();
	assert.equal(m.estado().ligado, true);

	vivos.clear();
	feitos = [];
	await m.tique();
	assert.equal(m.estado().ligado, false);
	assert.deepEqual(feitos, [
		['normalizar', NAVEGADOR],
		['abrir', MEDAL],
	]);
	assert.ok(aplicados[1]!.some((o) => o.tipo === 'plano' && o.guid === EQUILIBRADO));
	assert.ok(aplicados[1]!.some((o) => o.tipo === 'servico' && o.rodar));
	assert.ok(!fs.existsSync(path.join(pastas.dados, 'jogo-em-andamento.json')));
});

test('com prazo, desliga na hora marcada mesmo com o jogo aberto', async () => {
	const m = montar();
	m.frente(frente(JOGO));
	await m.ligar(5);
	relogio += 4 * 60_000;
	await m.tique();
	assert.equal(m.estado().ligado, true);
	relogio += 61_000;
	await m.tique();
	assert.equal(m.estado().ligado, false);
	await m.tique();
	assert.equal(m.estado().ligado, false);
});

test('sem o modo automático, só avisa quem está pesando', async () => {
	pesados = [
		{ nome: 'Medal', caminho: MEDAL, cpu: 9.4, memoria: 1, bloqueio: null },
		{ nome: 'Antivírus', caminho: 'x', cpu: 30, memoria: 1, bloqueio: 'Proteção' },
	];
	const m = montar();
	m.frente(frente(JOGO));
	relogio += 11_000;
	await m.tique();
	await m.tique();
	assert.equal(avisos.length, 1);
	assert.match(avisos[0]!, /Hollow Knight.*Medal \(9% do processador\)/);
	assert.doesNotMatch(avisos[0]!, /Antivírus/);
	assert.equal(m.estado().ligado, false);
});

test('se o app caiu no meio, desfaz ao abrir sem reabrir programas', async () => {
	const antes = montar();
	comMedal(antes);
	await antes.ligar(0);
	aplicados = [];
	feitos = [];
	await montar().recuperar();
	assert.equal(aplicados.length, 1);
	assert.deepEqual(feitos, [['normalizar', NAVEGADOR]]);
	await montar().recuperar();
	assert.equal(aplicados.length, 1);
});

test('sem administrador, pula os serviços e diz por quê', async () => {
	const e = await montar(false).ligar(0);
	assert.ok(!aplicados[0]!.some((o) => o.tipo === 'servico'));
	assert.match(e.avisos.join(), /administrador/);
});

test('ligar e desligar ao mesmo tempo não se cruzam', async () => {
	const m = montar();
	await Promise.all([m.ligar(0), m.desligar(), m.ligar(0), m.desligar()]);
	assert.equal(m.estado().ligado, false);
	assert.equal(aplicados.length, 4);
});

test('reconhece jogos e não confunde com outros programas', () => {
	for (const c of [
		JOGO,
		'C:\\XboxGames\\Forza\\Content\\forza.exe',
		'C:\\Users\\Ana\\AppData\\Local\\Roblox\\Versions\\v1\\RobloxPlayerBeta.exe',
		'C:\\Users\\Ana\\AppData\\Roaming\\.minecraft\\runtime\\bin\\javaw.exe',
		'D:\\Epic Games\\Jogo\\Binaries\\Win64\\Jogo.exe',
	])
		assert.equal(ehJogo(c), true, c);
	for (const c of [
		'',
		'C:\\Program Files\\Java\\bin\\javaw.exe',
		'C:\\Program Files (x86)\\Epic Games\\Launcher\\Portal\\EpicGamesLauncher.exe',
		'D:\\Steam\\steamapps\\common\\wallpaper_engine\\wallpaper64.exe',
		'C:\\Riot Games\\Riot Client\\RiotClientServices.exe',
	])
		assert.equal(ehJogo(c), false, c);
	assert.equal(nomeDoJogo(JOGO), 'Hollow Knight');
	assert.equal(podeSerJogo('C:\\Program Files\\VideoLAN\\VLC\\vlc.exe'), false);
	assert.equal(podeSerJogo('D:\\Meus\\indie.exe'), true);
});

test('marcar um programa desconhecido como jogo faz ele ser reconhecido', () => {
	const m = montar();
	m.frente(frente('D:\\Meus\\indie.exe'));
	assert.equal(m.estado().duvida!.nome, 'indie');
	m.marcar();
	m.frente(frente('D:\\Meus\\indie.exe'));
	assert.equal(m.estado().jogo!.nome, 'indie');
	m.esquecer('indie');
	assert.deepEqual(m.estado().adicionados, []);
});

test('Windows, antivírus, anti-cheat e drivers nunca são fechados', () => {
	pastas.windows = 'C:\\Windows';
	for (const c of [
		'',
		'C:\\Windows\\explorer.exe',
		'C:\\Program Files (x86)\\Kaspersky Lab\\Kaspersky\\avp.exe',
		'C:\\Program Files\\NVIDIA Corporation\\Display\\x.exe',
		'C:\\Program Files\\Riot Vanguard\\vgc.exe',
	])
		assert.ok(motivoIntocavel(c), c);
	assert.equal(motivoIntocavel(MEDAL), null);
	const p = { nome: 'Medal', caminho: MEDAL, descricao: 'Medal', memoria: 100, cpu: 2 };
	const [g] = agruparProcessos(
		[p, { ...p, caminho: MEDAL.toUpperCase(), cpu: 3 }],
		(c) => c,
		() => null,
	);
	assert.equal(g!.cpu, 5);
	assert.equal(g!.processos, 2);
});

test('acha DLL faltando, driver velho e aviso do Windows', () => {
	assert.equal(versaoNvidia('32.0.15.6213'), '562.13');
	const agora = Date.parse('2026-12-22');
	const r = avaliarDrivers(
		{
			drivers: [
				{ nome: 'RTX', classe: 'DISPLAY', fabricante: 'NVIDIA', versao: '32.0.15.6213', data: '2026-01-10' },
				{ nome: 'Som', classe: 'MEDIA', fabricante: 'Realtek Semiconductor Corp.', versao: '6.0', data: '2020-01-01' },
			],
			problemas: [{ nome: 'X', codigo: 28 }],
			novos: [],
			reclamacoes: [1, 5].map((quando) => ({ texto: 'jogo.exe - Erro de Sistema : d3dx9_43.dll não foi encontrado', quando })),
			falhas: [],
		},
		agora,
	);
	assert.equal(r.drivers[0]!.versao, '562.13');
	assert.match(r.drivers[0]!.nota, /meses/);
	assert.equal(r.drivers[1]!.nota, '');
	assert.equal(r.drivers[1]!.site, 'realtek');
	assert.deepEqual(r.reclamacoes, [{ programa: 'jogo.exe', dll: 'd3dx9_43.dll', quando: 5 }]);
	assert.deepEqual(
		componentesFaltando((c) => !c.endsWith('xinput1_3.dll')).map((c) => c.faltando),
		[['xinput1_3.dll']],
	);
});

test('monta a ficha e dá dicas do que faz diferença', () => {
	const h: HardwareBruto = {
		pc: { fabricante: 'Clevo', modelo: 'X', notebook: true },
		placaMae: { fabricante: 'A', modelo: 'B', versao: '' },
		bios: { fabricante: 'C', versao: '1', data: '2024-05-02' },
		windows: { nome: 'Windows 10', versao: '22H2', arquitetura: '64 bits' },
		processadores: [
			{ nome: 'i7', fabricante: 'GenuineIntel', nucleos: 6, threads: 12, mhz: 2600, soquete: '', l2: 1536, l3: 12288, descricao: '' },
		],
		pentes: [{ bytes: 16 * 1024 ** 3, fabricante: 'K', modelo: 'M ', tipo: 26, velocidade: 3200, usando: 2666, lugar: 'DIMM A' }],
		encaixes: 2,
		videos: [],
		telas: ['1920|1080|60|144|RTX'],
		discos: [],
		redes: [],
		sons: [],
		bateria: { saude: 81 },
		isolamento: false,
	};
	const f = montarFicha(h);
	assert.ok(f.grupos.find((g) => g.nome === 'Memória RAM')!.itens.some(([, v]) => v === '16 GB, DDR4, 2666 MT/s, K, M'));
	assert.deepEqual(f.grupos[0]!.itens.at(-1), ['Saúde da bateria', '81% da capacidade de fábrica']);
	const nomes = dicasDoHardware(h)
		.map((d) => d.nome)
		.join('|');
	assert.match(nomes, /60 Hz e aceita 144 Hz/);
	assert.match(nomes, /Só um pente/);
	assert.match(nomes, /2666 MT\/s e aceita 3200/);
});

test('mostra onde apagar Docker, WSL, máquinas virtuais e pacotes do Python', () => {
	escrever('x', pastas.local, 'Docker', 'wsl', 'disk', 'docker_data.vhdx');
	escrever('x', pastas.local, 'Packages', 'Ubuntu', 'LocalState', 'ext4.vhdx');
	escrever('x', pastas.casa, 'VirtualBox VMs', 'Lubuntu', 'Lubuntu.vdi');
	escrever('x', pastas.local, 'Programs', 'Python', 'Python38', 'Lib', 'site-packages', 'torch', 'a.dll');
	const c = candidatos();
	assert.deepEqual(
		c.map((x) => x.nome),
		['Dados do Docker', 'Linux do WSL', 'Máquina virtual Lubuntu', 'torch no Python38'],
	);
	assert.match(c[0]!.passos.join(), /Clean \/ Purge data/);
});
