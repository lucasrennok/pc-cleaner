import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
	AcaoPrograma,
	Ajuste,
	AnaliseDrivers,
	AnaliseOtimizacao,
	Api,
	Config,
	NovoEvento,
	Guia,
	ProgramaPesado,
	Resultado,
	SiteOficial,
} from '../compartilhado/tipos.ts';
import {
	avaliarEnergia,
	DEFINICOES,
	definicao,
	estaPronto,
	existe,
	inverso,
	operacoes,
	opValida,
	paraLer,
	type EstadoWindows,
	type Op,
} from './ajustes.ts';
import { avisoDaPlaca, guardaAviso, responder } from './aviso-placa.ts';
import { pastas } from './caminhos.ts';
import { conversar, type Conversa } from './conversa.ts';
import { avisoDeSobreposicao, avisosDeEstabilidade, type EstabilidadeBruta } from './estabilidade.ts';
import { avaliarDrivers, componentesFaltando, PACOTES, SITES, type DriversBrutos } from './drivers.ts';
import { noTrabalhador, rodar, script } from './executar.ts';
import { dicasDoHardware, montarFicha, type HardwareBruto } from './ficha.ts';
import { guardado, objeto } from './guardar.ts';
import { candidatos, MINIMO_GUIA } from './guias.ts';
import { agruparProcessos, ehJogo, motivoIntocavel, nomeDoJogo, type ProcessoBruto } from './jogos.ts';
import { registrarErro, registrarInfo, textoDoErro } from './log.ts';
import { criarMedidor } from './medidor.ts';
import { criarModoJogo, type Frente, type RespostaProgramas } from './modo-jogo.ts';
import { criarPlacaJogo } from './placa-jogo.ts';
import { caminhoDoWinget } from './winget.ts';
import { problemasDoPc, type ExtraDoPc } from './problemas.ts';
import type { Analises } from './relatorio.ts';
import { lerBytes } from './resposta.ts';
import type { Exclusivo } from './travas.ts';

export interface ContextoDesempenho {
	/** Abre a janela para a pessoa escolher um programa. */
	escolherPrograma(): Promise<string | null>;
	administrador: boolean;
	config(): Config;
	avisar(texto: string): void;
	exclusivo: Exclusivo;
	abrirSite(url: string): Promise<void>;
	notificar(titulo: string, texto: string): void;
	anotar(e: NovoEvento): void;
	analises: Analises;
	pontoDeRestauracao(): Promise<string[]>;
}

const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const idDe = (texto: string) => createHash('sha1').update(texto.toLowerCase()).digest('hex').slice(0, 16);
const vazio = (): Resultado => ({ feitos: 0, bytes: 0, avisos: [], backupId: null });

export function criarDesempenho(ctx: ContextoDesempenho) {
	const abertos = new Map<string, ProgramaPesado>();
	/** Como cada ajuste estava antes de o app mudar de vez. */
	const originais = guardado('ajustes.json', (b) =>
		Object.fromEntries(Object.entries(objeto(b)).flatMap(([id, ops]) => (Array.isArray(ops) && ops.every(opValida) ? [[id, ops]] : []))),
	);

	const lerWindows = async (): Promise<EstadoWindows> => {
		const e = await script<EstadoWindows>('ajustes', { acao: 'ler', ...paraLer });
		return {
			...e,
			valores: lista(e.valores),
			servicos: lista(e.servicos),
			planos: lista(e.planos),
			nomes: lista(e.nomes),
			recursos: lista(e.recursos),
		};
	};
	const aplicar = async (ops: Op[]) => lista(await script<{ ok: boolean; erro: string | null }[]>('ajustes', { acao: 'aplicar', ops }));
	const programas = async (acao: string, caminhos: string[]) =>
		lista(await script<RespostaProgramas>('programas-jogo', { acao, caminhos }));

	async function pesados(): Promise<ProgramaPesado[]> {
		const brutos = lista(await script<ProcessoBruto[]>('uso'));
		const regras = jogo.preferencias().programas;
		const itens = agruparProcessos(brutos, idDe, (c) => regras.find((r) => r.caminho.toLowerCase() === c.toLowerCase())?.acao ?? null);
		for (const r of regras)
			if (!itens.some((i) => i.caminho.toLowerCase() === r.caminho.toLowerCase()))
				itens.push({
					id: idDe(r.caminho),
					nome: r.nome,
					caminho: r.caminho,
					cpu: 0,
					memoria: 0,
					processos: 0,
					dica: '',
					noJogo: r.acao,
					bloqueio: null,
					aberto: false,
				});
		abertos.clear();
		for (const i of itens) abertos.set(i.id, i);
		return itens;
	}

	const jogo = criarModoJogo({
		config: ctx.config,
		administrador: ctx.administrador,
		lerWindows,
		aplicar,
		programas,
		pesados,
		vivo: (pid) => {
			try {
				process.kill(pid, 0);
				return true;
			} catch (erro) {
				// Sem permissão quer dizer que o jogo existe, só está mais protegido.
				return (erro as NodeJS.ErrnoException).code === 'EPERM';
			}
		},
		notificar: ctx.notificar,
		anotar: ctx.anotar,
		abriu: async (j) => {
			if (await placas.abriu(j))
				ctx.anotar({
					tipo: 'jogo',
					gravidade: 'info',
					titulo: `${j.nome} vai usar a placa dedicada`,
					detalhe: 'Vale a partir da próxima vez que ele abrir. Para mudar, use a aba Otimização.',
				});
			avisarSobreposicao((await script<EstabilidadeBruta>('estabilidade', { soAbertos: true })).abertos);
		},
	});

	let avisadoDe = '';
	/** Só nas notificações do app, porque um aviso do Windows cairia por cima do jogo. Uma vez por dia para o mesmo grupo. */
	function avisarSobreposicao(abertos: string[]) {
		const a = avisoDeSobreposicao(lista(abertos));
		const marca = a && `${new Date().toDateString()} ${a.titulo}`;
		if (!a || marca === avisadoDe) return;
		avisadoDe = marca!;
		ctx.anotar({ tipo: 'jogo', gravidade: 'atencao', alvo: a.titulo, ...a });
	}

	const placas = criarPlacaJogo({
		ler: async () => {
			const r = await script<{ placas: string[]; escolhas: { caminho: string; valor: string }[] }>('placa-jogo', { acao: 'ler' });
			return { placas: lista(r.placas), escolhas: lista(r.escolhas) };
		},
		gravar: async (caminho, valor) => {
			const r = await script<{ ok: boolean; erro: string | null }>('placa-jogo', { acao: 'gravar', caminho, valor });
			if (!r.ok) throw new Error(r.erro ?? 'O Windows não aceitou a mudança');
		},
		marcados: () => jogo.preferencias().jogos,
		sempre: () => ctx.config().placaForteSempre,
		escolherJogo: ctx.escolherPrograma,
		existe: (c) => fs.existsSync(c),
	});

	const medidor = criarMedidor({
		administrador: ctx.administrador,
		ligado: () => ctx.config().medidorFps,
		modoJogo: () => jogo.estado().ligado,
		abertos: async () => {
			const jogos = jogo.preferencias().jogos;
			const vistos = new Map<string, { caminho: string; nome: string; peso: number }>();
			for (const p of lista(await script<ProcessoBruto[]>('uso'))) {
				const sim = ehJogo(p.caminho, jogos);
				if (!p.caminho || (!sim && motivoIntocavel(p.caminho))) continue;
				const k = p.caminho.toLowerCase();
				const antes = vistos.get(k)?.peso ?? (sim ? 1e6 : 0);
				vistos.set(k, {
					caminho: p.caminho,
					nome: sim ? nomeDoJogo(p.caminho) : p.descricao.trim() || p.nome,
					peso: antes + p.memoria / 1024 ** 3 + p.cpu,
				});
			}
			return [...vistos.values()].sort((a, b) => b.peso - a.peso).slice(0, 25);
		},
		baixar: async (url) => {
			const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
			if (!r.ok) throw new Error(`O GitHub respondeu ${r.status} ao baixar o medidor`);
			return lerBytes(r);
		},
		rodar,
		anotar: ctx.anotar,
		notificar: ctx.notificar,
	});

	// ---------- Reconhecer jogos ----------

	let observador: Conversa | null = null;
	let relogio: NodeJS.Timeout | null = null;
	let quedas = 0;
	function ajustarDetector() {
		const ligar = ctx.config().detectarJogos;
		if (ligar && !observador) {
			const este: Conversa = conversar(
				'jogo',
				(l) => jogo.frente(l as Frente),
				() => {
					// Desligado e ligado de novo em seguida, já há outro no lugar, e este só terminou de fechar.
					if (observador !== este) return;
					observador = null;
					// Tenta de novo algumas vezes, sem insistir para sempre em um PC que não deixa.
					if (ctx.config().detectarJogos && ++quedas <= 3) setTimeout(ajustarDetector, 30_000);
				},
			);
			observador = este;
		} else if (!ligar && observador) {
			const antigo = observador;
			observador = null;
			void antigo.fechar();
			quedas = 0;
		}
		// O prazo do modo jogo vale mesmo sem o detector.
		relogio ??= setInterval(() => void jogo.tique(), 5000);
	}

	// ---------- Hardware ----------

	let hardware: Promise<HardwareBruto> | null = null;
	const lerHardware = () =>
		(hardware ??= script<HardwareBruto>('hardware').catch((erro: unknown) => {
			hardware = null;
			throw erro;
		}));

	const pegar = (id: string) => {
		const p = abertos.get(id);
		if (!p) throw new Error('A lista mudou. Analise de novo antes de continuar.');
		return p;
	};
	const livre = (id: string) => {
		const p = pegar(id);
		const motivo = motivoIntocavel(p.caminho);
		if (motivo) throw new Error(`${p.nome}: ${motivo}`);
		return p;
	};

	const jogosConhecidos = async () => [
		...jogo.preferencias().jogos,
		...(await placas.op.analisarPlacas().catch((erro: unknown) => (registrarErro('placas de vídeo', erro), { jogos: [] }))).jogos,
	];

	async function analisarOtimizacao(): Promise<AnaliseOtimizacao> {
		ctx.avisar('Medindo os programas abertos');
		const [w, itens, h, firme] = await Promise.all([
			lerWindows(),
			pesados(),
			lerHardware().catch((erro: unknown) => {
				registrarErro('dicas de hardware', erro);
				return null;
			}),
			script<EstabilidadeBruta>('estabilidade').catch((erro: unknown) => {
				registrarErro('avisos de estabilidade', erro);
				return null;
			}),
		]);
		if (firme) avisarSobreposicao(firme.abertos);
		const mudados = originais.ler();
		const noJogo = jogo.preferencias().ajustes;
		const jogos = jogo.preferencias().jogos;
		return {
			energia: avaliarEnergia(w),
			ajustes: DEFINICOES.filter((d) => existe(d, w)).map((d): Ajuste => ({
				id: d.id,
				nome: d.nome,
				explicacao: d.explicacao,
				pronto: estaPronto(d, w),
				mudado: d.id in mudados,
				noJogo: noJogo.includes(d.id),
				soNoJogo: d.soNoJogo === true,
				podeNoJogo: !d.reiniciar,
				precisaAdmin: d.precisaAdmin,
				reiniciar: d.reiniciar === true,
				ganhoPequeno: d.ganhoPequeno === true,
				alerta:
					d.recurso && w.usaMaquinaVirtual ? 'O Docker ou o WSL está neste PC. Eles param de funcionar até você voltar como era.' : '',
			})),
			programas: itens.filter((p) => !ehJogo(p.caminho, jogos)),
			dicas: h ? dicasDoHardware(h) : [],
			estabilidade: firme
				? avisosDeEstabilidade({ ...firme, abertos: lista(firme.abertos), discos: lista(firme.discos) }, await jogosConhecidos())
				: [],
		};
	}

	const mudarAjuste = (id: string, acao: 'aplicar' | 'voltar') =>
		ctx.exclusivo('ajuste', ['registro'], async () => {
			const d = definicao(id);
			if (jogo.estado().ligado) throw new Error('Desligue o modo jogo antes de mudar os ajustes de vez');
			if (d.precisaAdmin && !ctx.administrador) throw new Error('Este ajuste precisa do app aberto como administrador');
			const guardados = originais.ler();
			let ops: Op[];
			let novo = false;
			let ponto: string[] = [];
			if (acao === 'voltar') {
				if (!guardados[id]) throw new Error('O app não mudou este ajuste');
				ops = guardados[id];
			} else {
				if (d.soNoJogo) throw new Error('Este ajuste só vale durante o jogo');
				const w = await lerWindows();
				if (!existe(d, w)) throw new Error('Este PC não tem este ajuste');
				ops = operacoes(d, w, true);
				if (d.precisaAdmin) ponto = await ctx.pontoDeRestauracao();
				// Guarda o valor antigo antes de mudar. Se já havia um guardado, ele é o original de verdade.
				novo = !(id in guardados);
				guardados[id] ??= inverso(ops, w);
				originais.gravar(guardados);
			}
			const r = await aplicar(ops);
			const erros = ops.map((_o, i) => r[i]).filter((x) => !x?.ok);
			// Voltou por completo, ou nem chegou a mudar: não há o que desfazer depois.
			if ((acao === 'voltar' && !erros.length) || (novo && erros.length === ops.length)) {
				delete guardados[id];
				originais.gravar(guardados);
			}
			registrarInfo(`ajuste ${id}: ${acao}, ${erros.length} erros`);
			ctx.anotar({
				tipo: 'app',
				gravidade: 'info',
				titulo: `${acao === 'aplicar' ? 'Ajuste aplicado' : 'Ajuste desfeito'}: ${d.nome}`,
				detalhe: '',
			});
			return {
				...vazio(),
				feitos: erros.length === ops.length ? 0 : 1,
				avisos: [...ponto, ...erros.map((e) => e?.erro ?? 'Sem resposta'), ...(d.reiniciar ? ['Reinicie o PC para valer.'] : [])],
			};
		});

	// ---------- Drivers e componentes ----------

	const avisoPlaca = async () => avisoDaPlaca(lista((await lerHardware()).videos), guardaAviso.ler());

	async function analisarDrivers(): Promise<AnaliseDrivers> {
		ctx.avisar('Lendo os drivers e procurando novos no Windows Update');
		const b = await script<DriversBrutos>('drivers');
		const novos = lista(b.novos);
		return {
			...avaliarDrivers({ drivers: lista(b.drivers), problemas: lista(b.problemas), novos, reclamacoes: lista(b.reclamacoes), falhas: [] }),
			novos,
			avisoPlaca: await avisoPlaca(),
			componentes: componentesFaltando(),
			falhas: lista(b.falhas),
		};
	}

	const instalarComponentes = (ids: string[]) =>
		ctx.exclusivo('instalação de componentes', ['programas'], async () => {
			const r = vazio();
			const winget = caminhoDoWinget(ctx.administrador);
			for (const id of ids) {
				const p = PACOTES.find((x) => x.id === id);
				if (!p) throw new Error('Componente desconhecido');
				ctx.avisar(`Instalando ${p.nome}`);
				try {
					const { codigo, saida } = await rodar(winget, [
						'install',
						'--id',
						p.pacote,
						'-e',
						'--source',
						'winget',
						'--silent',
						'--disable-interactivity',
						'--accept-package-agreements',
						'--accept-source-agreements',
					]);
					if (codigo !== 0)
						throw new Error(
							saida
								.trim()
								.split(/[\r\n]+/)
								.at(-1) || `código ${codigo}`,
						);
					r.feitos++;
				} catch (erro) {
					r.avisos.push(`${p.nome}: ${textoDoErro(erro)}`);
					registrarErro(`instalar ${p.pacote}`, erro);
				}
			}
			return r;
		});

	const verificarWindows = () =>
		ctx.exclusivo('verificação do Windows', ['windows'], async () => {
			if (!ctx.administrador) throw new Error('A verificação precisa do app aberto como administrador');
			ctx.avisar('Conferindo os arquivos do Windows. Leva de 5 a 20 minutos.');
			const { codigo, saida } = await rodar(path.join(pastas.windows, 'System32', 'sfc.exe'), ['/verifyonly']);
			// O sfc escreve em UTF-16, e aqui chega com um zero entre as letras.
			registrarInfo(
				`sfc: código ${codigo}, ${saida
					.replaceAll('\0', '')
					.trim()
					.split(/[\r\n]+/)
					.slice(-2)
					.join(' ')}`,
			);
			if (codigo === 0) return 'Nenhum arquivo do Windows está faltando ou estragado.';
			return 'O Windows achou arquivos com problema ou não terminou a verificação. Para consertar, abra o PowerShell como administrador e rode: sfc /scannow';
		});

	async function analisarGuias(): Promise<Guia[]> {
		const c = candidatos();
		if (!c.length) return [];
		const medidas = await noTrabalhador({ tipo: 'medir', alvos: c.map((x) => ({ caminho: x.caminho })) }, ctx.avisar);
		return c
			.map((x, i) => ({
				id: idDe(x.caminho),
				...x,
				bytes: medidas[i]!.bytes || (fs.statSync(x.caminho, { throwIfNoEntry: false })?.size ?? 0),
			}))
			.filter((x) => x.bytes >= MINIMO_GUIA)
			.sort((a, b) => b.bytes - a.bytes);
	}

	const fontes = new Set<string>();
	async function analisarProblemas() {
		const [h, x] = await Promise.all([lerHardware(), script<ExtraDoPc>('problemas')]);
		const p = problemasDoPc(h, { ...x, drivers: lista(x.drivers) });
		for (const [, url] of p.flatMap((i) => i.fontes)) fontes.add(url);
		return p;
	}

	const op = {
		...placas.op,
		...medidor.op,
		analisarProblemas,
		abrirFonte: async (url: string) => {
			if (!fontes.has(url)) throw new Error('Endereço desconhecido');
			await ctx.abrirSite(url);
		},
		analisarGuias: async () => (ctx.analises.guias = await analisarGuias()),
		analisarOtimizacao,
		mudarAjuste: (id: string, acao: 'aplicar' | 'voltar') => {
			if (acao !== 'aplicar' && acao !== 'voltar') throw new Error('Ação desconhecida');
			return mudarAjuste(id, acao);
		},
		ajusteNoJogo: async (id: string, ligar: boolean) => {
			const d = definicao(id);
			if (d.reiniciar) throw new Error('Este ajuste só vale depois de reiniciar');
			jogo.mudarPreferencias((p) => ({ ...p, ajustes: [...p.ajustes.filter((x) => x !== id), ...(ligar ? [id] : [])] }));
		},
		programaNoJogo: async (id: string, acao: AcaoPrograma | null) => {
			// Tirar da lista sempre pode. Pôr, só o que não é essencial.
			const p = acao ? livre(id) : pegar(id);
			jogo.mudarPreferencias((x) => ({
				...x,
				programas: [
					...x.programas.filter((r) => r.caminho.toLowerCase() !== p.caminho.toLowerCase()),
					...(acao ? [{ caminho: p.caminho, nome: p.nome, acao }] : []),
				],
			}));
			p.noJogo = acao;
		},
		fecharProgramas: (ids: string[]) =>
			ctx.exclusivo('fechamento de programas', [], async () => {
				const alvos = ids.map(livre);
				const r = vazio();
				for (const x of await programas(
					'fechar',
					alvos.map((a) => a.caminho),
				)) {
					const p = alvos.find((a) => a.caminho === x.caminho);
					if (x.fez) {
						r.feitos++;
						r.bytes += p?.memoria ?? 0;
					} else if (x.erro) r.avisos.push(`${p?.nome}: ${x.erro}`);
				}
				return r;
			}),
		estadoJogo: async () => jogo.estado(),
		ligarModoJogo: (minutos: number) => jogo.ligar(Number(minutos) || 0),
		desligarModoJogo: () => jogo.desligar(),
		marcarComoJogo: async () => jogo.marcar(),
		esquecerJogo: async (nome: string) => jogo.esquecer(String(nome)),
		analisarDrivers: async () => (ctx.analises.drivers = await analisarDrivers()),
		responderAvisoPlaca: async (resposta: 'atualizado' | 'nunca' | 'voltar') => guardaAviso.gravar(responder(resposta, await avisoPlaca())),
		instalarComponentes,
		verificarWindows,
		abrirSiteOficial: async (site: SiteOficial) => {
			if (!Object.hasOwn(SITES, site)) throw new Error('Site desconhecido');
			await ctx.abrirSite(SITES[site]);
		},
		analisarHardware: async () => (ctx.analises.hardware = montarFicha(await lerHardware())),
	} satisfies Partial<Api>;

	return {
		op,
		avisoPlaca,
		ajustarDetector,
		recuperar: jogo.recuperar,
		jogoLigado: () => jogo.estado().ligado,
		async encerrar() {
			if (relogio) clearInterval(relogio);
			await jogo.desligar();
			await observador?.fechar();
		},
	};
}
