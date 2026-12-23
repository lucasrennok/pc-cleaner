import type { AcaoPrograma, Config, EstadoJogo, NovoEvento, Jogo, ProgramaPesado } from '../compartilhado/tipos.ts';
import { DEFINICOES, definicao, existe, estaPronto, inverso, operacoes, opValida, type EstadoWindows, type Op } from './ajustes.ts';
import { guardado, objeto, textos } from './guardar.ts';
import { ehJogo, motivoIntocavel, nomeDoJogo, podeSerJogo } from './jogos.ts';
import { registrarErro, textoDoErro } from './log.ts';

// Poupa recursos durante um jogo e devolve tudo depois. O que foi mudado é gravado antes, para voltar
// mesmo se o app ou o PC fechar no meio.

export interface RegraPrograma {
	caminho: string;
	nome: string;
	acao: AcaoPrograma;
}
export interface Preferencias {
	ajustes: string[];
	programas: RegraPrograma[];
	jogos: Jogo[];
}
interface Sessao {
	desde: number;
	ate: number | null;
	jogo: Jogo | null;
	desfazer: Op[];
	fechados: string[];
	baixados: string[];
	/** O jogo com prioridade alta, para devolver depois. */
	acelerado: string | null;
	feito: string[];
}
export interface Frente {
	pid: number;
	caminho: string;
	telaCheia: boolean;
}
export type RespostaProgramas = { caminho: string; fez: boolean; erro: string | null }[];

export interface FerramentasJogo {
	config(): Config;
	administrador: boolean;
	lerWindows(): Promise<EstadoWindows>;
	aplicar(ops: Op[]): Promise<{ ok: boolean; erro: string | null }[]>;
	programas(
		acao: 'fechar' | 'abrir' | 'baixar' | 'normalizar' | 'acelerar' | 'desacelerar',
		caminhos: string[],
	): Promise<RespostaProgramas>;
	/** Quem está pesando agora, para o aviso. */
	pesados(): Promise<ProgramaPesado[]>;
	vivo(pid: number): boolean;
	notificar(titulo: string, texto: string): void;
	anotar(e: NovoEvento): void;
	/** Um jogo abriu e já passou da tela de abertura. */
	abriu?(j: Jogo): Promise<void>;
	agora?: () => number;
}

const EXE = /^[a-z]:\\.+\.exe$/i;
const caminhos = (v: unknown) => textos(v).filter((c) => EXE.test(c));
const jogoValido = (v: unknown): Jogo[] => {
	const j = objeto(v);
	return typeof j.caminho === 'string' && EXE.test(j.caminho) && typeof j.nome === 'string'
		? [{ caminho: j.caminho, nome: j.nome.slice(0, 200) }]
		: [];
};
const listaDe = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);

const validarPreferencias = (bruto: unknown): Preferencias => {
	const p = objeto(bruto);
	return {
		ajustes:
			bruto === null
				? ['gravacao', 'energia', 'servico-update', 'notificacoes']
				: // Um ajuste que saiu do app em outra versão não pode impedir o modo jogo de ligar.
					textos(p.ajustes).filter((id) => DEFINICOES.some((d) => d.id === id)),
		programas: listaDe(p.programas).flatMap((x) => {
			const acao = objeto(x).acao;
			return acao === 'fechar' || acao === 'prioridade' ? jogoValido(x).map((j) => ({ ...j, acao })) : [];
		}),
		jogos: listaDe(p.jogos).flatMap(jogoValido),
	};
};

const validarSessao = (bruto: unknown): Sessao | null => {
	const s = objeto(bruto);
	if (typeof s.desde !== 'number') return null;
	return {
		desde: s.desde,
		ate: typeof s.ate === 'number' ? s.ate : null,
		jogo: jogoValido(s.jogo)[0] ?? null,
		desfazer: listaDe(s.desfazer).filter(opValida),
		fechados: caminhos(s.fechados),
		baixados: caminhos(s.baixados),
		acelerado: caminhos([s.acelerado])[0] ?? null,
		feito: textos(s.feito),
	};
};

export function criarModoJogo(f: FerramentasJogo) {
	const agora = f.agora ?? Date.now;
	const arqPreferencias = guardado('jogo.json', validarPreferencias);
	const arqSessao = guardado('jogo-em-andamento.json', validarSessao);
	let sessao: Sessao | null = null;
	let avisos: string[] = [];
	let jogando: { pid: number; jogo: Jogo; desde: number; avisado: boolean } | null = null;
	let duvida: Jogo | null = null;
	/** Uma mudança por vez: ligar e desligar não podem se cruzar. */
	let fila: Promise<unknown> = Promise.resolve();
	const emFila = <T>(fazer: () => Promise<T>): Promise<T> => {
		const r = fila.then(fazer, fazer);
		fila = r.catch(() => {});
		return r;
	};

	const estado = (): EstadoJogo => ({
		ligado: sessao !== null,
		ate: sessao?.ate ?? null,
		desde: sessao?.desde ?? null,
		jogo: jogando?.jogo ?? sessao?.jogo ?? null,
		duvida,
		adicionados: arqPreferencias.ler().jogos,
		feito: sessao?.feito ?? [],
		avisos,
	});

	async function desfazer(s: Sessao) {
		const falhas: string[] = [];
		if (s.desfazer.length) {
			const r = await f.aplicar(s.desfazer);
			r.forEach((x) => !x.ok && falhas.push(x.erro ?? 'Sem resposta'));
		}
		if (s.acelerado) await f.programas('desacelerar', [s.acelerado]);
		if (s.baixados.length) await f.programas('normalizar', s.baixados);
		if (s.fechados.length) for (const x of await f.programas('abrir', s.fechados)) if (x.erro) falhas.push(`${x.caminho}: ${x.erro}`);
		return falhas;
	}

	const ligar = (minutos: number) =>
		emFila(async () => {
			const ate = minutos > 0 ? agora() + Math.min(minutos, 480) * 60_000 : null;
			if (sessao) {
				sessao.ate = ate;
				arqSessao.gravar(sessao);
				return estado();
			}
			avisos = [];
			const prefs = arqPreferencias.ler();
			const nova: Sessao = {
				desde: agora(),
				ate,
				jogo: jogando?.jogo ?? null,
				desfazer: [],
				fechados: [],
				baixados: [],
				acelerado: null,
				feito: [],
			};

			const w = await f.lerWindows();
			const escolhidos: { nome: string; ops: Op[] }[] = [];
			for (const id of prefs.ajustes) {
				const d = definicao(id);
				// Esse muda o jogo, e não o Windows. É feito no fim.
				if (d.prioridade) continue;
				if (!existe(d, w) || estaPronto(d, w) || d.reiniciar) continue;
				if (d.precisaAdmin && !f.administrador) {
					avisos.push(`${d.nome}: precisa do app aberto como administrador`);
					continue;
				}
				const ops = operacoes(d, w, false);
				nova.desfazer.push(...inverso(ops, w));
				escolhidos.push({ nome: d.nome, ops });
			}
			// Nunca fecha o próprio jogo, mesmo que alguém o tenha posto na lista.
			// O arquivo de preferências pode ter sido mudado por fora, então o essencial é conferido de novo.
			const regras = prefs.programas.filter(
				(p) => p.caminho.toLowerCase() !== nova.jogo?.caminho.toLowerCase() && !motivoIntocavel(p.caminho),
			);
			const fechar = regras.filter((p) => p.acao === 'fechar');
			const baixar = regras.filter((p) => p.acao === 'prioridade').map((p) => p.caminho);
			nova.baixados = baixar;
			arqSessao.gravar(nova);
			sessao = nova;

			if (escolhidos.length) {
				const r = await f.aplicar(escolhidos.flatMap((e) => e.ops));
				let n = 0;
				for (const e of escolhidos) {
					const ruins = e.ops.map(() => r[n++]).filter((x) => !x?.ok);
					if (ruins.length) avisos.push(`${e.nome}: ${ruins[0]?.erro ?? 'Sem resposta'}`);
					else nova.feito.push(e.nome);
				}
			}
			if (baixar.length)
				for (const x of await f.programas('baixar', baixar))
					if (x.fez) nova.feito.push(`${nomeDe(regras, x.caminho)} com menos prioridade`);
			await acelerar(nova, prefs);
			// Um por um, gravando depois de cada, para reabrir exatamente o que foi fechado.
			for (const p of fechar) {
				const [x] = await f.programas('fechar', [p.caminho]);
				if (x?.erro) avisos.push(`${p.nome}: ${x.erro}`);
				if (!x?.fez) continue;
				nova.fechados.push(p.caminho);
				nova.feito.push(`${p.nome} fechado`);
				arqSessao.gravar(nova);
			}
			arqSessao.gravar(nova);
			f.anotar({
				tipo: 'jogo',
				gravidade: 'info',
				titulo: `Modo jogo ligado${nova.jogo ? `: ${nova.jogo.nome}` : ''}`,
				detalhe: nova.feito.join(', ') || 'Não havia nada para mudar.',
			});
			return estado();
		});

	/** Prioridade alta para o jogo, se a pessoa escolheu e já há um jogo aberto. */
	async function acelerar(s: Sessao, prefs: Preferencias) {
		const jogo = jogando?.jogo ?? s.jogo;
		if (!jogo || s.acelerado || !prefs.ajustes.includes('prioridade-jogo')) return;
		s.acelerado = jogo.caminho;
		arqSessao.gravar(s);
		const [x] = await f.programas('acelerar', [jogo.caminho]);
		if (x?.fez) s.feito.push(`${jogo.nome} com prioridade alta`);
		else {
			s.acelerado = null;
			if (x?.erro) avisos.push(`${jogo.nome} não aceitou a prioridade alta: ${x.erro}`);
		}
		arqSessao.gravar(s);
	}

	const desligar = () =>
		emFila(async () => {
			const s = sessao;
			if (!s) return estado();
			avisos = await desfazer(s);
			sessao = null;
			arqSessao.apagar();
			f.anotar({
				tipo: 'jogo',
				gravidade: avisos.length ? 'atencao' : 'info',
				titulo: 'Modo jogo desligado',
				detalhe: avisos.join('. ') || 'Tudo voltou como era.',
			});
			return estado();
		});

	const nomeDe = (r: RegraPrograma[], c: string) => r.find((x) => x.caminho === c)?.nome ?? c;

	async function comecou(atual: NonNullable<typeof jogando>) {
		await f.abriu?.(atual.jogo).catch((erro: unknown) => registrarErro('jogo aberto', erro));
		if (sessao)
			await emFila(async () => {
				if (sessao) await acelerar(sessao, arqPreferencias.ler());
			});
		if (f.config().modoJogoSozinho) {
			if (sessao) return;
			const { feito } = await ligar(f.config().minutosJogo);
			if (f.config().notificar) f.notificar(`Modo jogo ligado: ${atual.jogo.nome}`, feito.slice(0, 4).join(', ') || 'Nada precisou mudar.');
			return;
		}
		// Só avisa: quem está pesando e não é o jogo.
		const p = (await f.pesados()).filter(
			(x) => !x.bloqueio && x.caminho.toLowerCase() !== atual.jogo.caminho.toLowerCase() && (x.cpu >= 4 || x.memoria >= 1024 ** 3),
		);
		if (p.length && f.config().notificar)
			f.notificar(
				`${atual.jogo.nome} está dividindo o PC`,
				`${p
					.slice(0, 3)
					.map(
						(x) =>
							`${x.nome} (${x.cpu >= 4 ? `${Math.round(x.cpu)}% do processador` : `${(x.memoria / 1024 ** 3).toFixed(1).replace('.', ',')} GB`})`,
					)
					.join(', ')}. Clique para abrir o app e ligar o modo jogo.`,
			);
	}

	return {
		estado,
		ligar,
		desligar,
		preferencias: () => arqPreferencias.ler(),
		mudarPreferencias(mudar: (p: Preferencias) => Preferencias) {
			arqPreferencias.gravar(validarPreferencias(mudar(arqPreferencias.ler())));
		},
		/** Chega sempre que a janela da frente muda. */
		frente(x: Frente) {
			if (ehJogo(x.caminho, arqPreferencias.ler().jogos)) {
				duvida = null;
				if (jogando?.pid === x.pid) return;
				// Trocar de jogo não liga de novo; o que já está poupado continua.
				jogando = { pid: x.pid, jogo: { caminho: x.caminho, nome: nomeDoJogo(x.caminho) }, desde: agora(), avisado: false };
			} else if (x.telaCheia && podeSerJogo(x.caminho)) duvida = { caminho: x.caminho, nome: nomeDoJogo(x.caminho) };
		},
		/** Roda a cada poucos segundos. */
		async tique() {
			try {
				if (jogando && !f.vivo(jogando.pid)) {
					jogando = null;
					if (sessao && sessao.ate === null && sessao.jogo) await desligar();
				}
				// Espera 10 segundos para não reagir a launchers e telas de abertura que somem logo.
				if (jogando && !jogando.avisado && agora() - jogando.desde >= 10_000) {
					jogando.avisado = true;
					await comecou(jogando);
				}
				if (sessao && sessao.ate !== null && agora() >= sessao.ate) await desligar();
			} catch (erro) {
				registrarErro('modo jogo', erro);
			}
		},
		marcar() {
			const d = duvida;
			if (!d) throw new Error('Nenhum programa em tela cheia para marcar');
			const p = arqPreferencias.ler();
			arqPreferencias.gravar({ ...p, jogos: [...p.jogos.filter((j) => j.caminho !== d.caminho), d] });
			duvida = null;
			return estado();
		},
		esquecer(nome: string) {
			const p = arqPreferencias.ler();
			arqPreferencias.gravar({ ...p, jogos: p.jogos.filter((j) => j.nome !== nome) });
			return estado();
		},
		/** Ao abrir o app: termina de devolver o que ficou de uma sessão interrompida. */
		recuperar: () =>
			// Na mesma fila de ligar e desligar, para não desfazer nem apagar uma sessão nova.
			emFila(async () => {
				const s = sessao ? null : arqSessao.ler();
				if (!s) return;
				// Programas não reabrem: depois de reiniciar o PC, a pessoa já abriu o que queria.
				const falhas = await desfazer({ ...s, fechados: [] }).catch((e: unknown) => [textoDoErro(e)]);
				if (falhas.length && !f.administrador) {
					f.notificar('Modo jogo não foi desfeito por completo', 'Abra o PC Cleaner como administrador para terminar.');
					return;
				}
				arqSessao.apagar();
			}),
	};
}

export type ModoJogo = ReturnType<typeof criarModoJogo>;
