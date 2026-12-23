import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	AJUSTE_TERMICO_PADRAO,
	type AjusteTermico,
	type AlvoEstresse,
	type EstadoTermico,
	type NovoEvento,
	type FonteLeitura,
	type Leitura,
	type LeituraPlaca,
	type PeriodoTermico,
	type PontoTermico,
	type ResultadoEstresse,
} from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { guardado, objeto } from './guardar.ts';
import { Esperado, registrarErro } from './log.ts';

// Acompanha as temperaturas e decide a ventoinha e os limites. O que toca no hardware vem de fora, para os testes.
// Regra geral: na dúvida, devolve o controle ao PC, que tem proteção própria contra calor.

/** Acima disso a ventoinha vai para o máximo, seja qual for o ajuste. */
export const EMERGENCIA = 90;
export const MINIMO_VENTOINHA = 30;
/** O que aparece quando o app não consegue mandar na ventoinha. O motivo vem logo depois. */
export const SEM_CONTROLE = 'Não é possível controlar por falta de compatibilidade ou problema específico';
const FOLGA = 8;
const SEG = 1000;

export interface PedidoSensor {
	ventoinha: number | null;
	tetoClock: number | null;
	/** Só para trocar, quando o notebook não obedece ao primeiro. */
	dialeto?: Dialeto | null;
	/** Não usar a biblioteca do Control Center, porque o leitor parou de repente com ela. */
	semNotebook?: boolean;
}
/** As duas formas de falar com a ventoinha de um notebook Clevo. O Gigabyte G5 é um deles. */
export type Dialeto = 'raw' | 'g5';
export interface RespostaSensor {
	placa: LeituraPlaca | null;
	temperaturas: { afterburner: number | null; clevo: number | null; zona: number | null };
	ventoinhas: Leitura['ventoinhas'];
	controle: Leitura['controle'];
	ajuste?: Leitura['ajusteVentoinha'];
	pc?: { fabricante: string; modelo: string; notebook: boolean; clevo: boolean };
	dialeto?: Dialeto | null;
	fontes?: Record<NomeDaFonte, string>;
	naTomada: boolean;
	erro: string | null;
}
type NomeDaFonte = 'nvidia' | 'dchu' | 'wmi' | 'afterburner';

const TEXTO_DA_FONTE: Record<NomeDaFonte, [string, Record<string, string>]> = {
	nvidia: ['Driver da NVIDIA', { ok: 'Respondendo.', ausente: 'Não encontrei uma placa NVIDIA.' }],
	dchu: [
		'Control Center 3',
		{
			ok: 'Respondendo, pelo mesmo caminho que o Control Center usa. Ele não precisa ficar aberto.',
			ausente: 'Não está instalado. Só existe em notebooks Clevo, como o Gigabyte G5.',
			assinatura: 'A biblioteca dele está sem assinatura válida, então o app não usa.',
			naoabriu: 'A biblioteca dele não abriu.',
			recusou: 'Está instalado, mas o notebook não respondeu. Reinstalar o Control Center costuma resolver.',
			desligado: 'O leitor parou ao usar este caminho, então o app deixou de usar até ser aberto de novo.',
		},
	],
	wmi: [
		'Notebook Clevo antigo',
		{ ok: 'Respondendo.', ausente: 'Este modelo não tem.', recusou: 'Só responde com o app aberto como administrador.' },
	],
	afterburner: ['MSI Afterburner', { ok: 'Respondendo.', ausente: 'Fechado. O app só lê dele quando está aberto.' }],
};

/** Diz de onde vêm as leituras e por que uma fonte não respondeu. */
export const explicarFontes = (f: RespostaSensor['fontes']): FonteLeitura[] =>
	(Object.keys(TEXTO_DA_FONTE) as NomeDaFonte[]).flatMap((k) => {
		const [nome, textos] = TEXTO_DA_FONTE[k];
		const texto = f && textos[f[k]];
		return texto ? [{ nome, ok: f[k] === 'ok', texto }] : [];
	});

const PROGRAMA_DA_MARCA: [RegExp, string][] = [
	[/asus/i, 'Armoury Crate ou o MyASUS'],
	[/dell|alienware/i, 'Alienware Command Center'],
	[/lenovo/i, 'Lenovo Vantage'],
	[/^(hp|hewlett)/i, 'OMEN Gaming Hub'],
	[/acer/i, 'NitroSense ou o PredatorSense'],
	[/msi|micro-star/i, 'MSI Center'],
	[/gigabyte/i, 'Control Center'],
	[/samsung/i, 'Samsung Settings'],
];

/** O motivo em uma frase, para a pessoa saber se dá para resolver. */
export function porqueSemControle(r: RespostaSensor, administrador: boolean): Leitura['semControle'] {
	if (r.controle) return null;
	const pc = r.pc;
	const so = (texto: string) => ({ texto, suporteGigabyte: false });
	if (pc?.clevo) {
		if (r.fontes?.dchu === 'ausente' && r.fontes.wmi !== 'ok')
			return {
				texto:
					'Este notebook tem base Clevo, e quem fala com a ventoinha é a biblioteca do Control Center, que não está instalado. Instale pela página de suporte do seu modelo e abra o PC Cleaner de novo. Não é o GIGABYTE Control Center (GCC), que tem nome parecido.',
				suporteGigabyte: /gigabyte/i.test(pc.fabricante),
			};
		return so('O Control Center está instalado, mas o notebook não respondeu. Reinstalar ele e reiniciar o PC costuma resolver.');
	}
	if (pc && !pc.notebook)
		return so(
			'As ventoinhas do gabinete são da placa-mãe, e falar com ela exige um driver com acesso total ao PC, que o app não usa por segurança. Ajuste na BIOS. A ventoinha da placa de vídeo só responde em placas NVIDIA de mesa.',
		);
	const programa = pc && PROGRAMA_DA_MARCA.find(([re]) => re.test(pc.fabricante))?.[1];
	const admin = administrador ? '' : ' Alguns modelos só respondem com o app aberto como administrador, então tente isso primeiro.';
	return so(
		`Este modelo não respondeu a nenhum comando que o app conhece.${admin}${programa ? ` Para mudar a ventoinha, use o ${programa}.` : ''}`,
	);
}

export interface FerramentasTermicas {
	administrador: boolean;
	/** Lança erro se as senhas estiverem trancadas. */
	exigirSenha(): void;
	abrirSensores(): { pedir(p: PedidoSensor): Promise<RespostaSensor>; fechar(): Promise<void> };
	/** Null devolve o valor que estava antes. */
	limitarProcessador(porcento: number | null): Promise<void>;
	carregar(alvo: AlvoEstresse): { parar(): void };
	usoProcessador?: () => number;
	/** Programas abertos agora que também controlam a ventoinha. */
	disputam(): Promise<string[]>;
	notificar(titulo: string, texto: string): void;
	anotar(e: NovoEvento): void;
	agora?: () => number;
	/** Tempo entre leituras. Os testes usam zero e chamam tique() na mão. */
	passo?: number;
}

const numero = (v: unknown, min: number, max: number, padrao: number) =>
	typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : padrao;

export function validarAjuste(bruto: unknown): AjusteTermico {
	const p = AJUSTE_TERMICO_PADRAO;
	const { ventoinha, limite } = objeto(bruto);
	const v = objeto(ventoinha);
	const l = objeto(limite);
	const curva = Array.isArray(v.curva) ? (v.curva as unknown[][]) : [];
	let antes = MINIMO_VENTOINHA;
	return {
		ventoinha: {
			modo: v.modo === 'maximo' || v.modo === 'fixa' || v.modo === 'curva' ? v.modo : 'automatico',
			fixa: numero(v.fixa, MINIMO_VENTOINHA, 100, p.ventoinha.fixa),
			// As temperaturas são fixas; só a velocidade muda, e nunca cai quando esquenta. No último ponto é sempre 100%.
			curva: p.ventoinha.curva.map(([t, padrao], i, todos) => {
				antes = i === todos.length - 1 ? 100 : numero(curva[i]?.[1], antes, 100, Math.max(antes, padrao));
				return [t, antes];
			}),
		},
		limite: {
			ligado: l.ligado === true,
			temperatura: numero(l.temperatura, 65, 95, p.limite.temperatura),
			processador: l.processador !== false,
			placa: l.placa !== false,
			ventoinha: l.ventoinha !== false,
		},
	};
}

export function velocidadeNaCurva(curva: [number, number][], t: number): number {
	const i = curva.findIndex(([x]) => t < x);
	if (i === 0) return curva[0]![1];
	if (i < 0) return curva.at(-1)![1];
	const [x0, y0] = curva[i - 1]!;
	const [x1, y1] = curva[i]!;
	return Math.round(y0 + ((y1 - y0) * (t - x0)) / (x1 - x0));
}

/** Qual medida do processador vale. A do Windows pode ser de outro ponto da placa, ou um número fixo sem sentido. */
export function escolherProcessador(t: RespostaSensor['temperaturas']): { temp: number | null; fonte: string } {
	const serve = (n: number | null) => n !== null && n !== undefined && n > 15 && n < 125;
	if (serve(t.afterburner)) return { temp: t.afterburner, fonte: 'MSI Afterburner' };
	if (serve(t.clevo)) return { temp: t.clevo, fonte: 'Sensor do notebook' };
	if (serve(t.zona) && Math.abs(t.zona! - 27.8) > 0.2) return { temp: t.zona, fonte: 'Windows, aproximada' };
	return { temp: null, fonte: '' };
}

/** Quanto segurar em cada degrau do limite. O primeiro só desliga o turbo, que é quem mais esquenta. */
const DEGRAUS = [
	{ processador: 99, placa: 0.8 },
	{ processador: 80, placa: 0.65 },
	{ processador: 60, placa: 0.5 },
];

const RESUMO: Record<PeriodoTermico, number> = { agora: 10 * 60 * SEG, hora: 3600 * SEG, dia: 86_400 * SEG, semana: 7 * 86_400 * SEG };

export function criarTermica(f: FerramentasTermicas) {
	const agora = f.agora ?? Date.now;
	const passo = f.passo ?? 2000;
	const arquivoAjuste = guardado('termica.json', validarAjuste);
	const arquivoHistorico = () => path.join(pastas.dados, 'temperaturas.jsonl');
	const usoProcessador = f.usoProcessador ?? criarMedidorDeUso();

	let ajuste = arquivoAjuste.ler();
	let valendo = false;
	let sensores: ReturnType<FerramentasTermicas['abrirSensores']> | null = null;
	let relogio: NodeJS.Timeout | null = null;
	let ultima: Leitura | null = null;
	let olhadaEm = 0;
	let falhas = 0;
	let degrau = 0;
	let quentes = 0;
	let mudouDegrauEm = 0;
	let friaDesde = 0;
	let ventoinhaAtual: number | null = null;
	let forcada: number | null = null;
	let trabalho: Promise<void> | null = null;
	let faltaDevolver = false;
	let recusas = 0;
	let dialeto: Dialeto | null = null;
	let dialetoLido: Dialeto | null = null;
	let tentouOutro = false;
	let quedas = 0;
	let disputam: string[] = [];
	let disputaVistaEm = 0;
	let problemaVentoinha: string | null = null;
	const recentes: PontoTermico[] = [];
	let minuto: PontoTermico | null = null;
	let estresse: {
		alvo: AlvoEstresse;
		fim: number;
		comeco: number;
		corte: number;
		carga: { parar(): void };
		inicio: Leitura;
		maxPlaca: number;
		maxProc: number;
		maxVent: number;
		maxUso: number;
	} | null = null;
	let ultimoEstresse: ResultadoEstresse | null = null;

	const temps = (l: Leitura) => [l.placa?.temp, l.processador.temp].filter((t): t is number => typeof t === 'number');
	const valorVentoinha = (l: Leitura) => {
		const v = l.ventoinhas.map((x) => x.rpm ?? x.porcento).filter((x): x is number => typeof x === 'number');
		return v.length ? Math.max(...v) : null;
	};

	function guardarPonto(l: Leitura) {
		const p = { quando: l.quando, placa: l.placa?.temp ?? null, processador: l.processador.temp };
		recentes.push(p);
		while (recentes[0] && recentes[0].quando < p.quando - RESUMO.hora) recentes.shift();
		const maior = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
		if (minuto && Math.floor(minuto.quando / 60_000) === Math.floor(p.quando / 60_000)) {
			minuto.placa = maior(minuto.placa, p.placa);
			minuto.processador = maior(minuto.processador, p.processador);
			return;
		}
		if (minuto) {
			try {
				fs.appendFileSync(arquivoHistorico(), JSON.stringify([minuto.quando, minuto.placa, minuto.processador]) + '\n');
			} catch (erro) {
				registrarErro('gravar temperaturas', erro);
			}
		}
		minuto = { ...p };
	}

	function lerHistorico(): PontoTermico[] {
		let linhas: string[];
		try {
			linhas = fs.readFileSync(arquivoHistorico(), 'utf8').split('\n').filter(Boolean);
		} catch {
			return [];
		}
		const desde = agora() - RESUMO.semana;
		const pontos = linhas.flatMap((l) => {
			try {
				const [quando, placa, processador] = JSON.parse(l) as [number, number | null, number | null];
				return quando >= desde ? [{ quando, placa, processador }] : [];
			} catch {
				return [];
			}
		});
		if (linhas.length > pontos.length + 2000)
			fs.writeFileSync(arquivoHistorico(), pontos.map((p) => JSON.stringify([p.quando, p.placa, p.processador]) + '\n').join(''));
		return pontos;
	}

	/** O que mandar para a ventoinha agora. Null deixa o PC decidir. */
	function decidirVentoinha(t: number | null): number | null {
		if (forcada !== null) return forcada;
		if (!valendo || t === null) return null;
		const { modo, fixa, curva } = ajuste.ventoinha;
		if (modo !== 'automatico' && t >= EMERGENCIA) return 100;
		if (degrau > 0 && ajuste.limite.ventoinha) return 100;
		if (modo === 'automatico') return null;
		if (modo === 'maximo') return 100;
		const alvo = modo === 'fixa' ? fixa : velocidadeNaCurva(curva, t);
		// Sobe na hora e desce aos poucos, para não ficar acelerando e freando.
		return ventoinhaAtual !== null && alvo < ventoinhaAtual ? Math.max(alvo, ventoinhaAtual - 5) : alvo;
	}

	/** Se o Windows recusar, tenta de novo a cada leitura: o PC não pode ficar lento por causa do app. */
	async function devolverProcessador() {
		try {
			await f.limitarProcessador(null);
			faltaDevolver = false;
		} catch (erro) {
			faltaDevolver = true;
			registrarErro('devolver o processador', erro);
		}
	}

	async function mudarDegrau(novo: number) {
		const antes = degrau;
		degrau = novo;
		mudouDegrauEm = agora();
		if (novo === 0) await devolverProcessador();
		else if (ajuste.limite.processador)
			await f.limitarProcessador(DEGRAUS[novo - 1]!.processador).catch((erro) => registrarErro('limitar processador', erro));
		if (!antes && novo) {
			const texto = `Passou de ${ajuste.limite.temperatura} °C. Diminuindo o ritmo até esfriar.`;
			f.notificar('PC quente', texto);
			f.anotar({ tipo: 'temperatura', gravidade: 'atencao', titulo: 'Limite de temperatura atingido', detalhe: texto });
		}
	}

	async function aplicarLimite(t: number | null) {
		if (!valendo || !ajuste.limite.ligado || t === null) {
			if (degrau) await mudarDegrau(0);
			return;
		}
		const teto = ajuste.limite.temperatura;
		quentes = t >= teto ? quentes + 1 : 0;
		// Duas leituras seguidas para começar, e 20 segundos para ver o efeito antes de apertar mais.
		if (quentes >= 2 && degrau < DEGRAUS.length && (degrau === 0 || agora() - mudouDegrauEm >= 20 * SEG)) await mudarDegrau(degrau + 1);
		if (t > teto - FOLGA) friaDesde = 0;
		else friaDesde ||= agora();
		if (degrau && friaDesde && agora() - friaDesde >= 30 * SEG && agora() - mudouDegrauEm >= 30 * SEG) await mudarDegrau(degrau - 1);
	}

	/** Compara o que foi pedido com o que a ventoinha diz. Alguns notebooks aceitam o comando e ignoram. */
	function conferirVentoinha(l: Leitura) {
		if (ventoinhaAtual === null || l.controle !== 'clevo') {
			recusas = 0;
			return;
		}
		const lida = l.ventoinhas[0]?.porcento;
		recusas = typeof lida === 'number' && Math.abs(lida - ventoinhaAtual) > 15 ? recusas + 1 : 0;
		if (recusas < 5) return;
		recusas = 0;
		// Antes de desistir, tenta a outra forma de falar com a ventoinha.
		if (!tentouOutro && dialetoLido) {
			tentouOutro = true;
			dialeto = dialetoLido === 'raw' ? 'g5' : 'raw';
			return;
		}
		if (tentouOutro && dialeto) dialeto = dialeto === 'raw' ? 'g5' : 'raw';
		ajuste = { ...ajuste, ventoinha: { ...ajuste.ventoinha, modo: 'automatico' } };
		forcada = null;
		ventoinhaAtual = null;
		const texto = `${SEM_CONTROLE}. O notebook não obedeceu, e a ventoinha voltou ao automático. ${
			disputam.length
				? `Quem está no comando deve ser ${disputam.join(' ou ')}: feche e tente de novo.`
				: 'Nenhum programa conhecido está disputando com o app, então este modelo pode não aceitar.'
		}`;
		problemaVentoinha = texto;
		f.notificar('Ventoinha no automático', texto);
		f.anotar({ tipo: 'temperatura', gravidade: 'atencao', titulo: 'Ventoinha não obedeceu', detalhe: texto });
	}

	function acabarEstresse(passou: boolean, motivo: string) {
		if (!estresse) return;
		const e = estresse;
		estresse = null;
		e.carga.parar();
		const notas: string[] = [];
		const usaPlaca = e.alvo !== 'processador';
		const usaProc = e.alvo !== 'placa';
		const segundos = Math.round((agora() - e.comeco) / SEG);
		const placa = usaPlaca && e.inicio.placa?.temp != null ? { inicio: e.inicio.placa.temp, maxima: e.maxPlaca } : null;
		const processador = usaProc && e.inicio.processador.temp !== null ? { inicio: e.inicio.processador.temp, maxima: e.maxProc } : null;
		const v0 = valorVentoinha(e.inicio);
		const ventoinha =
			v0 === null ? null : { inicio: v0, maxima: e.maxVent, unidade: e.inicio.ventoinhas.some((v) => v.rpm !== null) ? 'RPM' : '%' };
		const subiu = Math.max((placa?.maxima ?? 0) - (placa?.inicio ?? 0), (processador?.maxima ?? 0) - (processador?.inicio ?? 0));
		if (!ventoinha) notas.push('Este PC não deixa ler a ventoinha. Confira pelo barulho se ela acelerou.');
		else if (e.maxVent === 0 && subiu >= 10) notas.push('A ventoinha não girou enquanto o PC esquentava. Confira com urgência.');
		else if (e.maxVent > v0! * 1.1) notas.push('A ventoinha acelerou quando esquentou.');
		else if (subiu >= 15)
			notas.push('A temperatura subiu e a ventoinha não acelerou. Pode estar no máximo desde o começo, suja ou com defeito.');
		if (usaPlaca && segundos >= 20 && e.maxUso < 60)
			notas.push(`A placa de vídeo só chegou a ${Math.round(e.maxUso)}% de uso, então o teste dela foi leve.`);
		ultimoEstresse = { quando: agora(), alvo: e.alvo, segundos, motivo, passou, placa, processador, ventoinha, notas };
		f.anotar({ tipo: 'temperatura', gravidade: passou ? 'info' : 'atencao', titulo: 'Teste de estresse', detalhe: motivo });
	}

	function acompanharEstresse(l: Leitura) {
		if (!estresse) return;
		const e = estresse;
		// A placa dormia quando o teste começou: a primeira leitura depois de acordar vira o ponto de partida.
		if (e.inicio.placa?.temp == null && l.placa?.temp != null) e.inicio = { ...e.inicio, placa: l.placa };
		const acordando = e.inicio.placa?.dormindo === true && agora() - e.comeco < 15 * SEG;
		e.maxPlaca = Math.max(e.maxPlaca, l.placa?.temp ?? 0);
		e.maxProc = Math.max(e.maxProc, l.processador.temp ?? 0);
		e.maxVent = Math.max(e.maxVent, valorVentoinha(l) ?? 0);
		e.maxUso = Math.max(e.maxUso, l.placa?.uso ?? 0);
		const semLeitura =
			(e.alvo !== 'processador' && l.placa?.temp == null && !acordando) || (e.alvo !== 'placa' && l.processador.temp === null);
		const t = Math.max(...temps(l), 0);
		if (semLeitura) acabarEstresse(false, 'Parei porque a temperatura deixou de ser lida.');
		else if (t >= e.corte) acabarEstresse(false, `Parei ao chegar em ${Math.round(t)} °C, o limite que você escolheu.`);
		else if (l.quando >= e.fim) acabarEstresse(true, `Terminou sem passar de ${e.corte} °C.`);
	}

	async function ler() {
		sensores ??= f.abrirSensores();
		const r = await sensores.pedir({
			ventoinha: ventoinhaAtual,
			dialeto,
			// Duas quedas seguidas: a biblioteca do fabricante pode ser a culpada.
			...(quedas >= 2 ? { semNotebook: true } : {}),
			tetoClock:
				valendo && degrau && ajuste.limite.placa && ultima?.placa?.clockMaximo
					? Math.round(ultima.placa.clockMaximo * DEGRAUS[degrau - 1]!.placa)
					: null,
		});
		if (!r.temperaturas) throw new Error(r.erro ?? 'Resposta incompleta dos sensores');
		quedas = 0;
		if (r.dialeto) dialetoLido = r.dialeto;
		if (agora() - disputaVistaEm > 30 * SEG) {
			disputaVistaEm = agora();
			disputam = await f.disputam().catch(() => []);
		}
		const l: Leitura = {
			quando: agora(),
			placa: r.placa,
			processador: { ...escolherProcessador(r.temperaturas), uso: usoProcessador() },
			ventoinhas: r.ventoinhas ?? [],
			controle: r.controle,
			ajusteVentoinha: r.controle ? (r.ajuste ?? 'percentual') : null,
			semControle: porqueSemControle(r, f.administrador),
			fontes: explicarFontes(r.fontes),
			erro: r.erro,
		};
		return { l, naTomada: r.naTomada };
	}
	let naTomada = true;

	const precisa = () => valendo || faltaDevolver || estresse !== null || forcada !== null || agora() - olhadaEm < 15 * SEG;

	async function voltaDoRelogio() {
		try {
			const { l, naTomada: tomada } = await ler();
			naTomada = tomada;
			ultima = l;
			guardarPonto(l);
			acompanharEstresse(l);
			const t = temps(l).length ? Math.max(...temps(l)) : null;
			// Sem temperatura não dá para controlar nada com segurança: conta como falha.
			falhas = l.erro || (t === null && valendo) ? falhas + 1 : 0;
			if (faltaDevolver && !degrau) await devolverProcessador();
			await aplicarLimite(t);
			ventoinhaAtual = l.controle ? decidirVentoinha(t) : null;
			conferirVentoinha(l);
		} catch (erro) {
			falhas++;
			quedas++;
			registrarErro('ler sensores', erro);
			acabarEstresse(false, 'Parei porque os sensores não responderam.');
			await sensores?.fechar();
			sensores = null;
		}
		if (falhas >= 3 && valendo) {
			await soltar();
			f.notificar('Controle de temperatura desligado', 'Os sensores pararam de responder. A ventoinha voltou ao automático.');
		}
	}
	/** Nunca faz duas leituras ao mesmo tempo. */
	const tique = () => (trabalho ??= voltaDoRelogio().finally(() => (trabalho = null)));

	function agendar() {
		if (relogio || !passo) return;
		const seguir = async () => {
			await tique();
			if (precisa() && falhas < 3) relogio = setTimeout(() => void seguir(), estresse ? Math.min(1000, passo) : passo);
			else {
				relogio = null;
				await sensores?.fechar();
				sensores = null;
				ventoinhaAtual = null;
			}
		};
		relogio = setTimeout(() => void seguir(), 0);
	}

	async function soltar() {
		valendo = false;
		forcada = null;
		ventoinhaAtual = null;
		quentes = 0;
		if (degrau) await mudarDegrau(0);
	}

	const exigir = () => {
		if (!f.administrador) throw new Error('Mexer no hardware precisa do app aberto como administrador');
		f.exigirSenha();
	};
	const estado = (): EstadoTermico => ({
		leitura: ultima && agora() - ultima.quando < 30 * SEG ? ultima : null,
		ajuste,
		valendo,
		limitando: degrau > 0,
		estresse: estresse && { alvo: estresse.alvo, corte: estresse.corte, restam: Math.max(0, Math.round((estresse.fim - agora()) / SEG)) },
		ultimoEstresse,
		disputam,
		problemaVentoinha,
	});

	return {
		tique,
		estado,
		/** Quem olha a aba mantém os sensores ligados. */
		olhar(): EstadoTermico {
			olhadaEm = agora();
			if (falhas >= 3 && !relogio) falhas = 0;
			agendar();
			return estado();
		},
		historico(periodo: PeriodoTermico): PontoTermico[] {
			const desde = agora() - (RESUMO[periodo] ?? RESUMO.agora);
			const pontos = periodo === 'agora' || periodo === 'hora' ? recentes : [...lerHistorico(), ...(minuto ? [minuto] : [])];
			const dentro = pontos.filter((p) => p.quando >= desde);
			// Até 400 pontos no gráfico. De cada grupo fica a leitura mais quente, para nenhum pico sumir.
			const n = Math.ceil(dentro.length / 400);
			if (n <= 1) return dentro;
			return Array.from({ length: Math.ceil(dentro.length / n) }, (_, i) =>
				dentro
					.slice(i * n, (i + 1) * n)
					.reduce((a, b) => (Math.max(b.placa ?? 0, b.processador ?? 0) > Math.max(a.placa ?? 0, a.processador ?? 0) ? b : a)),
			);
		},
		async ajustar(bruto: unknown) {
			exigir();
			const novo = validarAjuste(bruto);
			const { modo } = novo.ventoinha;
			if (modo !== 'automatico' && !ultima?.controle) throw new Esperado(ultima?.semControle?.texto ?? SEM_CONTROLE);
			if ((modo === 'fixa' || modo === 'curva') && ultima?.ajusteVentoinha === 'maximo')
				throw new Esperado('Este notebook só aceita o automático ou o máximo');
			if (degrau) await mudarDegrau(0);
			ajuste = novo;
			arquivoAjuste.gravar(novo);
			valendo = novo.ventoinha.modo !== 'automatico' || novo.limite.ligado;
			ventoinhaAtual = null;
			falhas = 0;
			recusas = 0;
			tentouOutro = false;
			problemaVentoinha = null;
			agendar();
			return estado();
		},
		async parar() {
			acabarEstresse(false, 'Parado por você.');
			await soltar();
			if (sensores) await tique();
			return estado();
		},
		async testarVentoinha(esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms))): Promise<string> {
			exigir();
			if (estresse) throw new Error('Espere o teste de estresse terminar');
			if (!ultima?.controle) throw new Esperado(ultima?.semControle?.texto ?? SEM_CONTROLE);
			const antes = valorVentoinha(ultima) ?? 0;
			forcada = 100;
			agendar();
			let maior = antes;
			try {
				for (let i = 0; i < 10; i++) {
					await esperar(1200);
					if (forcada === null) throw new Error('O notebook não obedeceu. A ventoinha voltou ao automático.');
					maior = Math.max(maior, valorVentoinha(ultima) ?? 0);
				}
			} finally {
				forcada = null;
				ventoinhaAtual = null;
			}
			const unidade = ultima.ventoinhas.some((v) => v.rpm !== null) ? 'RPM' : '%';
			if (maior === 0) return 'A ventoinha não girou. Pode estar travada ou desligada. Leve para conferir antes de jogar.';
			if (maior > antes * 1.1) return `Funcionando: foi de ${Math.round(antes)} para ${Math.round(maior)} ${unidade}.`;
			return `Ficou em ${Math.round(maior)} ${unidade}. Se já estava rápida, está tudo certo. Se estava devagar, ela não acelerou.`;
		},
		iniciarEstresse(alvo: AlvoEstresse, minutos: number, corte: number) {
			exigir();
			if (!['processador', 'placa', 'ambos'].includes(alvo)) throw new Error('Teste desconhecido');
			if (estresse) throw new Error('Já há um teste em andamento');
			const l = ultima;
			if (!l || agora() - l.quando > 10 * SEG) throw new Error('Espere a primeira leitura das temperaturas');
			if (alvo !== 'processador' && l.placa?.temp == null && !l.placa?.dormindo)
				throw new Error('Sem ler a temperatura da placa de vídeo, o teste não é seguro');
			if (alvo !== 'placa' && l.processador.temp === null) throw new Error('Sem ler a temperatura do processador, o teste não é seguro');
			if (!naTomada) throw new Error('Ligue o notebook na tomada antes do teste');
			const limite = numero(corte, 70, 95, 88);
			if (Math.max(...temps(l), 0) > limite - 10) throw new Error('O PC já está quente. Espere esfriar e tente de novo.');
			estresse = {
				alvo,
				corte: limite,
				comeco: agora(),
				fim: agora() + numero(minutos, 1, 10, 3) * 60 * SEG,
				carga: f.carregar(alvo),
				inicio: l,
				maxPlaca: l.placa?.temp ?? 0,
				maxProc: l.processador.temp ?? 0,
				maxVent: valorVentoinha(l) ?? 0,
				maxUso: 0,
			};
			agendar();
			return estado();
		},
		pararEstresse() {
			acabarEstresse(false, 'Parado por você.');
			return estado();
		},
		/** Ao sair do app: devolve tudo ao normal. */
		async encerrar() {
			acabarEstresse(false, 'O app foi fechado.');
			await soltar();
			for (let i = 0; i < 5 && faltaDevolver; i++) await devolverProcessador();
			if (relogio) clearTimeout(relogio);
			relogio = null;
			await sensores?.fechar();
			sensores = null;
		},
	};
}

function criarMedidorDeUso() {
	const ler = () =>
		os.cpus().reduce(
			(s, c) => {
				const total = Object.values(c.times).reduce((a, b) => a + b, 0);
				return { total: s.total + total, livre: s.livre + c.times.idle };
			},
			{ total: 0, livre: 0 },
		);
	let antes = ler();
	return () => {
		const d = ler();
		const total = d.total - antes.total;
		const uso = total > 0 ? 100 * (1 - (d.livre - antes.livre) / total) : 0;
		antes = d;
		return Math.round(uso);
	};
}

export type Termica = ReturnType<typeof criarTermica>;
