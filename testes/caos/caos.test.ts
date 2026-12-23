import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { AJUSTE_TERMICO_PADRAO, CONFIG_PADRAO, type ModoVentoinha } from '../../src/compartilhado/tipos.ts';
import type { EstadoWindows, Op } from '../../src/main/ajustes.ts';
import * as bk from '../../src/main/backup.ts';
import { pastaBackups, pastas } from '../../src/main/caminhos.ts';
import { criarCofre } from '../../src/main/cofre.ts';
import { criarFila } from '../../src/main/fila-atualizacao.ts';
import { criarModoJogo } from '../../src/main/modo-jogo.ts';
import { criarTermica, EMERGENCIA, type PedidoSensor } from '../../src/main/termica.ts';
import { criarTravas, type Area } from '../../src/main/travas.ts';
import { escrever, pcFalso } from '../apoio.ts';

// Engenharia do caos para um app local: em vez de derrubar servidores, as falhas são disco cheio, arquivo em uso,
// sensor que some e o PC desligando no meio. Cada rodada sorteia as falhas, e no fim uma regra precisa valer.
// Para repetir uma falha: CAOS_SEMENTE=<número> npm run test:caos

const RODADAS = Number(process.env.CAOS_RODADAS ?? 150);
const SEMENTE = Number(process.env.CAOS_SEMENTE ?? Date.now() % 1_000_000);

/** Sorteio que se repete com a mesma semente (mulberry32). */
function sorteio(semente: number) {
	let s = semente >>> 0;
	const r = () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return {
		chance: (p: number) => r() < p,
		ate: (n: number) => Math.floor(r() * n),
		um: <T>(l: readonly T[]) => l[Math.floor(r() * l.length)]!,
	};
}
const rodadas = (nome: string, fazer: (s: ReturnType<typeof sorteio>) => void | Promise<void>) =>
	test(`${nome}, ${RODADAS} rodadas a partir da semente ${SEMENTE}`, async () => {
		for (let i = 0; i < RODADAS; i++) {
			pc.desfazer();
			pc = pcFalso();
			try {
				await fazer(sorteio(SEMENTE + i));
			} catch (erro) {
				mock.restoreAll();
				throw new Error(`Falhou com CAOS_SEMENTE=${SEMENTE + i} CAOS_RODADAS=1`, { cause: erro });
			}
			mock.restoreAll();
		}
	});

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

class PcDesligou extends Error {}
const conteudos = (pasta: string): string[] =>
	fs.existsSync(pasta)
		? fs
				.readdirSync(pasta, { withFileTypes: true, recursive: true })
				.flatMap((e) => (e.isFile() ? [fs.readFileSync(path.join(e.parentPath, e.name), 'utf8')] : []))
		: [];

rodadas('backup: nenhum arquivo se perde, mesmo com o PC desligando no meio', (s) => {
	const cache = path.join(pastas.local, 'pip', 'cache');
	const originais = new Map<string, string>();
	for (let i = 0; i < 3 + s.ate(12); i++) {
		const conteudo = `arquivo ${i}`;
		originais.set(
			escrever(conteudo, cache, ...(s.chance(0.5) ? [`p${s.ate(3)}`] : []), ...(s.chance(0.3) ? [`q${s.ate(2)}`] : []), `f${i}`),
			conteudo,
		);
	}
	const id = bk.criarBackup('arquivos', 'caos', 30);
	const renomear = fs.renameSync;
	const anotar = fs.appendFileSync;
	let desligado = false;
	const passo = () => {
		if (desligado) throw new PcDesligou();
		if (s.chance(0.04)) {
			desligado = true;
			throw new PcDesligou();
		}
		if (s.chance(0.2)) throw Object.assign(new Error('em uso'), { code: 'EBUSY' });
	};
	mock.method(fs, 'renameSync', (a: string, b: string) => (passo(), renomear(a, b)));
	mock.method(fs, 'appendFileSync', (a: string, b: string) => (passo(), anotar(a, b)));
	try {
		bk.moverParaBackup(id, cache, { manterPasta: true });
	} catch {
		// O que importa é o que sobrou no disco.
	}
	mock.restoreAll();
	const tudo = [...conteudos(cache), ...conteudos(path.join(pastaBackups(), id, 'arquivos'))].sort();
	assert.deepEqual(tudo, [...originais.values()].sort(), 'cada arquivo existe uma vez');
	// Depois de religar, restaurar devolve tudo ao lugar.
	bk.restaurarArquivos(id);
	for (const [caminho, conteudo] of originais) assert.equal(fs.readFileSync(caminho, 'utf8'), conteudo);
});

rodadas('ventoinha: nunca fica lenta com o PC quente, e tudo volta ao sair', async (s) => {
	let relogio = Date.now();
	let temp: number | null = 50;
	let obedece = true;
	let cair = false;
	let lida = 40;
	const pedidos: { p: PedidoSensor; t: number | null }[] = [];
	const limites: (number | null)[] = [];
	const t = criarTermica({
		administrador: true,
		exigirSenha: () => {},
		disputam: async () => [],
		abrirSensores: () => ({
			async pedir(p) {
				if (cair) throw new Error('sensor sumiu');
				pedidos.push({ p, t: temp });
				if (obedece) lida = p.ventoinha ?? 40;
				return {
					placa: null,
					temperaturas: { afterburner: null, clevo: temp, zona: null },
					ventoinhas: [{ nome: 'x', porcento: lida, rpm: lida * 40 }],
					controle: 'clevo',
					dialeto: 'raw',
					naTomada: true,
					erro: s.chance(0.03) ? 'falha passageira' : null,
				};
			},
			async fechar() {},
		}),
		limitarProcessador: async (p) => {
			if (s.chance(0.05)) throw new Error('powercfg recusou');
			limites.push(p);
		},
		carregar: () => ({ parar() {} }),
		usoProcessador: () => 0,
		notificar: () => {},
		anotar: () => {},
		agora: () => relogio,
		passo: 0,
	});
	await t.tique();
	for (let i = 0; i < 60; i++) {
		relogio += 2000;
		if (s.chance(0.3)) temp = s.chance(0.1) ? null : 40 + s.ate(60);
		if (s.chance(0.05)) obedece = !obedece;
		if (s.chance(0.05)) cair = !cair;
		if (s.chance(0.15))
			await t
				.ajustar({
					ventoinha: {
						...AJUSTE_TERMICO_PADRAO.ventoinha,
						modo: s.um<ModoVentoinha>(['automatico', 'maximo', 'fixa', 'curva']),
						fixa: s.ate(120) - 10,
					},
					limite: { ...AJUSTE_TERMICO_PADRAO.limite, ligado: s.chance(0.5), temperatura: 50 + s.ate(60) },
				})
				.catch(() => {});
		if (s.chance(0.05)) await t.parar();
		await t.tique();
	}
	pedidos.forEach(({ p, t: agora }, i) => {
		if (p.ventoinha !== null) assert.ok(p.ventoinha >= 30 && p.ventoinha <= 100, `pediu ${p.ventoinha}%`);
		// A decisão usa a leitura anterior. Quente nas duas, só pode estar no máximo ou nas mãos do PC.
		const antes = pedidos[i - 1]?.t;
		if (p.ventoinha !== null && antes != null && antes >= EMERGENCIA && agora !== null && agora >= EMERGENCIA)
			assert.equal(p.ventoinha, 100);
	});
	await t.encerrar();
	assert.equal(t.estado().valendo, false);
	assert.equal(t.estado().limitando, false);
	if (limites.length) assert.equal(limites.at(-1), null, 'o processador voltou ao normal');
});

rodadas('modo jogo: o Windows volta ao que era, mesmo se o app cair no meio', async (s) => {
	const DVR = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR';
	const MOUSE = 'HKCU:\\Control Panel\\Mouse';
	const valores = new Map<string, number | string | null>([
		['HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications|ToastEnabled', s.um([0, 1, null])],
		[`${MOUSE}|MouseSpeed`, s.um(['0', '1'])],
		[`${MOUSE}|MouseThreshold1`, s.um(['0', '6'])],
		[`${MOUSE}|MouseThreshold2`, s.um(['0', '10', null])],
		[`${DVR}|HistoricalCaptureEnabled`, s.um([0, 1, null])],
		[`${DVR}|AppCaptureEnabled`, s.um([0, 1, null])],
		['HKCU:\\System\\GameConfigStore|GameDVR_Enabled', s.um([0, 1, null])],
	]);
	const planos = ['381b4222-f694-41f0-9685-ff5bb260df2e', '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'];
	let plano = s.um(planos);
	const servicos = new Map([['wuauserv', { inicio: 'Manual', rodando: s.chance(0.5) }]]);
	let wifi = s.um([0, 1, 2, 3]);
	const foto = () => JSON.stringify([[...valores], plano, [...servicos], wifi]);
	const antes = foto();
	let morto = false;
	const viver = () => {
		if (morto || s.chance(0.12)) {
			morto = true;
			throw new PcDesligou();
		}
	};
	const windows = (): EstadoWindows => ({
		valores: [...valores].map(([k, valor]) => ({ chave: k.split('|')[0]!, nome: k.split('|')[1]!, valor })),
		servicos: [...servicos].map(([nome, estado]) => ({ nome, estado: { ...estado } })),
		plano,
		planos,
		wifi,
	});
	const aplicar = (arriscado: boolean) => async (ops: Op[]) =>
		ops.map((o) => {
			if (arriscado) viver();
			if (o.tipo === 'valor') valores.set(`${o.chave}|${o.nome}`, o.valor);
			else if (o.tipo === 'plano') plano = o.guid;
			else if (o.tipo === 'wifi') wifi = o.nivel;
			else if (o.tipo === 'servico') servicos.get(o.nome)!.rodando = o.rodar;
			return { ok: true, erro: null };
		});
	const montar = (arriscado: boolean) =>
		criarModoJogo({
			config: () => CONFIG_PADRAO,
			administrador: true,
			lerWindows: async () => windows(),
			aplicar: aplicar(arriscado),
			programas: async (_a, c) => c.map((caminho) => ({ caminho, fez: true, erro: null })),
			pesados: async () => [],
			vivo: () => true,
			notificar: () => {},
			anotar: () => {},
		});
	const m = montar(true);
	m.mudarPreferencias((p) => ({ ...p, ajustes: [...p.ajustes, 'mouse', 'wifi'] }));
	await m.ligar(0).catch(() => {});
	if (!morto) await m.desligar().catch(() => {});
	// Abre o app de novo, agora sem falhas.
	await montar(false).recuperar();
	assert.equal(foto(), antes);
});

rodadas('travas: nada trava, ninguém espera para sempre e a mesma área nunca tem dois donos', async (s) => {
	const AREAS: Area[] = ['arquivos', 'registro', 'firewall', 'programas', 'vscode'];
	const { exclusivo, ocupadas, esperando } = criarTravas();
	const dentro = new Map<Area, number>();
	const pausa = () => new Promise<void>((ok) => (s.chance(0.5) ? setImmediate(ok) : setTimeout(ok, s.ate(3))));
	let terminadas = 0;
	const chegada: { n: number; areas: Area[] }[] = [];
	const entrada: number[] = [];
	const pedidos = Array.from({ length: 60 }, async (_, n) => {
		const areas = AREAS.filter(() => s.chance(0.35));
		const espera = s.chance(0.7);
		await pausa();
		if (espera) chegada.push({ n, areas });
		const operacao = async () => {
			if (espera) entrada.push(n);
			for (const a of areas) {
				dentro.set(a, (dentro.get(a) ?? 0) + 1);
				assert.equal(dentro.get(a), 1, `dois donos em ${a}`);
			}
			await pausa();
			for (const a of areas) dentro.set(a, 0);
			if (s.chance(0.2)) throw new Error('a operação falhou');
		};
		await exclusivo(`op ${n}`, areas, operacao, espera).catch((erro: unknown) => {
			if (!/Espere terminar|a operação falhou/.test(String(erro))) throw erro;
		});
		terminadas++;
	});
	const prazo = new Promise((_ok, falha) =>
		setTimeout(() => falha(new Error(`travou: ${JSON.stringify([...ocupadas()])}`)), 10_000).unref(),
	);
	await Promise.race([Promise.all(pedidos), prazo]);
	assert.equal(terminadas, 60);
	assert.equal(ocupadas().size, 0);
	assert.equal(esperando(), 0);
	// Sem starvation: entre dois que disputam a mesma área, entra primeiro quem chegou primeiro.
	const posicao = new Map(entrada.map((n, i) => [n, i]));
	chegada.forEach((a, i) => {
		for (const b of chegada.slice(i + 1))
			if (a.areas.some((x) => b.areas.includes(x))) assert.ok(posicao.get(a.n)! < posicao.get(b.n)!, `${b.n} passou na frente de ${a.n}`);
	});
});

rodadas('fila de atualizações: sempre termina, um por vez, por mais que se pule e adie', async (s) => {
	let instalando = 0;
	const fila = criarFila({
		exclusivo: criarTravas().exclusivo,
		instalar(_p, falar) {
			instalando++;
			assert.equal(instalando, 1, 'dois instaladores ao mesmo tempo');
			let acabar = (_c: number) => {};
			const fim = new Promise<{ codigo: number; saida: string }>((ok, falha) => {
				acabar = (codigo) => {
					instalando = 0;
					if (codigo === -99) falha(new Error('winget sumiu'));
					else ok({ codigo, saida: 'x' });
				};
			});
			if (s.chance(0.5)) falar('Hash verificado\n');
			// Um em cada cinco nunca termina sozinho, como um instalador esperando um clique.
			if (!s.chance(0.2)) setTimeout(() => acabar(s.um([0, 0, 1, 1618, -99])), s.ate(3));
			return { fim, parar: async () => acabar(1) };
		},
		versaoInstalada: async () => s.um(['1', '2', null]),
		instalarVersao: async () => {
			if (s.chance(0.3)) throw new Error('não voltou');
		},
		aoTerminar: () => {},
	});
	const ids = Array.from({ length: 6 }, (_, i) => `p${i}`);
	fila.adicionar(ids.map((id) => ({ id, nome: id, pacote: id, de: '1', para: '2' })));
	const limite = Date.now() + 8000;
	while (fila.estado().some((i) => ['esperando', 'baixando', 'instalando'].includes(i.estado))) {
		assert.ok(Date.now() < limite, 'a fila não terminou');
		await new Promise((ok) => setTimeout(ok, 1));
		if (s.chance(0.25)) await fila.parar(s.um(ids), s.chance(0.3));
	}
	assert.deepEqual(
		fila
			.estado()
			.map((i) => i.id)
			.sort(),
		ids,
	);
});

test('senhas: uma queda durante a gravação deixa a versão antiga ou a nova, nunca um arquivo quebrado', async () => {
	const forca = { N: 2 ** 15, r: 8, p: 1 };
	const novo = () => criarCofre(() => 10, Date.now, forca);
	const c = novo();
	const codigo = c.criar();
	await c.confirmar(codigo.slice(-5));
	const conta = { usuario: '', site: '', notas: '', senha: 'Xy7!pqLmZ2w@' };
	const s = sorteio(SEMENTE);
	let guardadas = 0;
	const funcoes = ['writeFileSync', 'fsyncSync', 'renameSync', 'copyFileSync'] as const;
	for (let i = 0; i < 20; i++) {
		if (s.chance(0.6))
			mock.method(fs, s.um(funcoes), () => {
				throw new Error('disco cheio');
			});
		try {
			c.salvar({ ...conta, nome: `conta ${i}` });
			guardadas++;
		} catch {
			// A tela mostra o erro; a conta não foi salva.
		}
		mock.restoreAll();
		const outro = novo();
		await outro.abrir(codigo);
		assert.equal(outro.listar().length, guardadas);
		assert.equal(c.listar().length, guardadas);
	}
	assert.ok(guardadas > 0 && guardadas < 20);
});
