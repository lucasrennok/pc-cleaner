import { createHash } from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import { isIP } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { plural, semDisfarce } from '../compartilhado/formato.ts';
import type {
	AnaliseAmeacas,
	AnaliseAtualizacoes,
	AnaliseFirewall,
	AcaoRegra,
	Ameaca,
	AnalisePrivacidade,
	AnaliseRede,
	Antivirus,
	Api,
	Ataque,
	Atualizacao,
	Espiao,
	IdentidadeOrigem,
	OrigemBloqueada,
	MedidaRede,
	OrigemAtualizacao,
	ExtensaoNavegador,
	PaginaDoWindows,
	Ping,
	RegraFirewall,
	Resultado,
} from '../compartilhado/tipos.ts';
import { avaliarArquivo, avaliarSistema, type ArquivoBruto, type DadosSistema } from './ameacas.ts';
import {
	ehExposto,
	fonteTrocada,
	lerOrigem,
	versaoQueFicou,
	lerWinget,
	semSuporte,
	versoesConhecidas,
	type Lancamento,
} from './atualizacoes.ts';
import * as bk from './backup.ts';
import { pastas } from './caminhos.ts';
import { lerConfig } from './config.ts';
import { anotarBloqueio, anotarLiberacao, esquecerBloqueado, listarBloqueados } from './bloqueados.ts';
import {
	aceitarEspiao,
	avaliarPrivacidade,
	espioesAceitos,
	paraAssinar,
	semAceitos,
	tirarEspiaoAceito,
	type Assinatura,
	type PrivacidadeBruta,
} from './espioes.ts';
import { criarPalavra } from './isca.ts';
import { anotarEvento, apagarEventos, lerEventos, marcarEventos } from './eventos.ts';
import { codigoDoArquivo, confiar, confirmarExcecao, deixarDeConfiar, listarExcecoes, semConhecidos } from './excecoes.ts';
import { iniciar, noTrabalhador, processosAbertos, rodar, script } from './executar.ts';
import { criarFila } from './fila-atualizacao.ts';
import { avaliarRegra, nomeDoPrograma } from './firewall.ts';
import { codigosDoPacote, scriptProprio } from './integridade.ts';
import { Esperado, registrarErro, textoDoErro } from './log.ts';
import { lerNavegadores } from './navegadores.ts';
import { identificarLocal, lerBloqueios, lerDono, type AparelhosBrutos } from './origens.ts';
import type { ProgramaBruto } from './programas.ts';
import { motivoProtegidoDeVerdade } from './protecao.ts';
import type { Analises } from './relatorio.ts';
import {
	agruparPorPrograma,
	detectarAtaque,
	diagnosticar,
	ipPublico,
	lerContadores,
	lerPing,
	trafegoEntre,
	type ConexaoBruta,
	type Contadores,
	type Trafego,
} from './rede.ts';
import { lerJsonDe } from './resposta.ts';
import type { Exclusivo } from './travas.ts';
import { atualizarTodasExtensoes, instalarExtensao } from './vscode.ts';
import { caminhoDoWinget } from './winget.ts';

export interface ContextoProtecao {
	administrador: boolean;
	avisar(texto: string): void;
	exclusivo: Exclusivo;
	abrirSite(url: string): Promise<void>;
	/** Onde as análises ficam guardadas para o relatório. */
	analises: Analises;
}

type AmeacasBrutas = DadosSistema & { itens: ArquivoBruto[]; antivirus: Antivirus[] };
type FirewallBruto = {
	regras: { nome: string; regra: string }[];
	perfis: { nome: string; ligado: boolean; registra: boolean; log: string }[];
	outros: string[];
};
type RedeBruta = {
	cortes?: { regra: string; caminho: string }[];
	roteador: string;
	adaptador: string;
	dns: string[];
	blindado: boolean;
	conexoes: ConexaoBruta[];
};
type RespostaAcao = { ok: boolean; erro: string | null };

const idDe = (...partes: string[]) => createHash('sha1').update(partes.join('\0').toLowerCase()).digest('hex').slice(0, 16);
const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const noSistema = (...partes: string[]) => path.join(pastas.windows, 'System32', ...partes);
const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const NOME_DA_ACAO: Record<AcaoRegra, string> = {
	ligar: 'ligada',
	desligar: 'desligada',
	apagar: 'apagada',
	privada: 'só rede privada',
	todas: 'todas as redes',
};

const PAGINAS: Record<PaginaDoWindows, string> = {
	atualizacao: 'ms-settings:windowsupdate',
	autoplay: 'ms-settings:autoplay',
	criptografia: 'ms-settings:deviceencryption',
};
/** O Opera e o Firefox procuram pelo código em outro formato. */
const LOJA: Record<string, string> = {
	'Google Chrome': 'https://chromewebstore.google.com/detail/',
	Brave: 'https://chromewebstore.google.com/detail/',
	Vivaldi: 'https://chromewebstore.google.com/detail/',
	'Microsoft Edge': 'https://microsoftedge.microsoft.com/addons/detail/',
	Firefox: 'https://addons.mozilla.org/firefox/addon/',
};

const vazio = (): Resultado => ({ feitos: 0, bytes: 0, avisos: [], backupId: null });

export function criarProtecao(ctx: ContextoProtecao) {
	const ameacas = new Map<string, Ameaca>();
	const regras = new Map<string, { chave: string; regra: RegraFirewall }>();
	const naRede = new Map<string, string>();
	const cortados = new Map<string, { caminho: string; regras: string[] }>();
	const espioes = new Map<string, Espiao>();
	let origens: OrigemBloqueada[] = [];
	const donos = new Map<string, { dono: string; pais: string }>();
	let identificadas = { chave: '', quando: 0, valor: [] as IdentidadeOrigem[] };
	let extensoes: ExtensaoNavegador[] = [];
	let isca: { palavra: string; desde: number } | null = null;
	const atualizacoes = new Map<string, { item: Atualizacao; pacote?: string }>();
	const medidas: MedidaRede[] = [];
	let roteador: { ip: string; quando: number } | null = null;

	const exigirAdmin = () => {
		if (!ctx.administrador) throw new Error('Mudar o firewall precisa do app aberto como administrador');
	};
	function pegar<T>(id: string, mapa: Map<string, T>): T {
		const x = mapa.get(id);
		if (x === undefined) throw new Esperado('A lista mudou. Analise de novo antes de continuar.');
		return x;
	}

	// ---------- Ameaças ----------

	function paraAmeacas(itens: ArquivoBruto[]): Promise<Ameaca[]> {
		const app = process.execPath.toLowerCase();
		const achadas = itens.flatMap((bruto) => {
			const a = { ...bruto, onde: lista(bruto.onde), processos: lista(bruto.processos) };
			const nota = a.caminho.toLowerCase() === app ? null : avaliarArquivo(a);
			if (!nota) return [];
			const id = idDe('ameaca', a.caminho);
			const ameaca: Ameaca = {
				id,
				nome: path.win32.basename(a.caminho),
				caminho: a.caminho,
				...nota,
				onde: a.onde,
				bytes: a.bytes,
				aberto: a.processos.length > 0,
				bloqueio: motivoProtegidoDeVerdade(a.caminho),
			};
			ameacas.set(id, ameaca);
			return [ameaca];
		});
		return semConhecidos(achadas);
	}

	/** O que entrou nas listas de confiança sem ninguém clicar no app, e se está aberto agora. */
	async function intrusos() {
		const itens = [...listarExcecoes(), ...espioesAceitos()].filter((e) => e.situacao === 'intrusa');
		if (!itens.length) return [];
		const abertos = await processosAbertos().catch(() => new Set<string>());
		return itens.map((e) => {
			const caminho = semDisfarce(e.caminho || ('nome' in e ? e.nome : ''));
			const nome = path.win32.basename(caminho);
			return { nome, caminho, aberto: abertos.has(nome.toLowerCase()) };
		});
	}

	/** Avalia arquivos avulsos, para a vigia olhar o que acabou de chegar. */
	const avaliarArquivos = async (arquivos: string[]) => paraAmeacas(lista((await script<AmeacasBrutas>('ameacas', { arquivos })).itens));

	async function analisarAmeacas(): Promise<AnaliseAmeacas> {
		ctx.avisar('Conferindo a assinatura dos programas');
		const d = await script<AmeacasBrutas>('ameacas', { baixados: pastas.baixados, mesa: pastas.mesa, temp: pastas.temp });
		ameacas.clear();
		const itens = lista(d.itens);
		return {
			antivirus: lista(d.antivirus),
			itens: (await paraAmeacas(itens)).sort((a, b) => (a.nivel === b.nivel ? a.nome.localeCompare(b.nome) : a.nivel === 'alto' ? -1 : 1)),
			sistema: avaliarSistema({ ...d, wmi: lista(d.wmi) }),
			verificados: itens.length,
		};
	}

	const isolar = (ids: string[]) =>
		ctx.exclusivo('isolamento', ['arquivos'], async () => {
			const caminhos = ids.map((id) => pegar(id, ameacas).caminho);
			const r = vazio();
			const livres = caminhos.filter((c) => {
				const motivo = motivoProtegidoDeVerdade(c);
				if (motivo) r.avisos.push(`${c}: ${motivo}. Peça uma verificação ao antivírus.`);
				return !motivo;
			});
			if (!livres.length) return r;
			await script('encerrar', { caminhos: livres });
			const backup = bk.criarBackup(
				'arquivos',
				`Isolado: ${livres.map((c) => path.win32.basename(c)).join(', ')}`.slice(0, 120),
				lerConfig().diasBackup,
			);
			for (const caminho of livres) {
				try {
					const m = await noTrabalhador({ tipo: 'mover', backup, caminho });
					if (!m.itens) throw new Error('Está em uso ou sem permissão');
					r.feitos++;
					r.bytes += m.bytes;
					anotarEvento({
						tipo: 'arquivo',
						gravidade: 'atencao',
						lida: true,
						aba: 'backups',
						titulo: `Arquivo isolado: ${path.win32.basename(caminho)}`,
						detalhe: caminho,
					});
				} catch (erro) {
					r.avisos.push(`${caminho}: ${textoDoErro(erro)}`);
					registrarErro(`isolar ${caminho}`, erro);
				}
			}
			r.backupId = bk.descartarSeVazio(backup);
			return r;
		});

	const verificarComAntivirus = () =>
		ctx.exclusivo('verificação do antivírus', ['antivirus'], async () => {
			const { antivirus } = await script<AmeacasBrutas>('ameacas', { arquivos: [noSistema('notepad.exe')] });
			const ligado = lista(antivirus).find((a) => a.ligado);
			if (!ligado) throw new Error('Nenhum antivírus está ligado. Ligue o Microsoft Defender em Segurança do Windows.');
			ctx.avisar(`${ligado.nome} está verificando a memória e a inicialização`);
			if (/defender/i.test(ligado.nome)) {
				const { codigo } = await rodar(path.join(pastas.programas, 'Windows Defender', 'MpCmdRun.exe'), ['-Scan', '-ScanType', '1']);
				if (codigo === 0) return 'O Microsoft Defender terminou a verificação rápida e não achou ameaças.';
				return 'O Microsoft Defender achou algo ou não terminou. Abra Segurança do Windows para ver.';
			}
			if (/kaspersky/i.test(ligado.nome)) {
				const base = path.join(pastas.programas86, 'Kaspersky Lab');
				const avp = (fs.existsSync(base) ? fs.readdirSync(base) : [])
					.map((p) => path.join(base, p, 'avp.com'))
					.find((p) => fs.existsSync(p));
				if (avp) {
					// /i0: só informa. Quem decide o que fazer é a pessoa, no Kaspersky.
					const { codigo } = await rodar(avp, ['SCAN', '/MEMORY', '/STARTUP', '/i0']);
					if (codigo === 0) return 'O Kaspersky terminou de verificar a memória e a inicialização e não achou ameaças.';
					if (codigo === 101 || codigo === 102) return 'O Kaspersky encontrou ameaças. Abra o Kaspersky para ver e resolver.';
				}
			}
			throw new Error(`O ${ligado.nome} não aceitou o pedido do app. Abra o antivírus e faça uma verificação por lá.`);
		});

	async function consultarArquivo(id: string) {
		await ctx.abrirSite(`https://www.virustotal.com/gui/file/${await codigoDoArquivo(pegar(id, ameacas).caminho)}`);
	}

	// ---------- Firewall ----------

	async function analisarFirewall(): Promise<AnaliseFirewall> {
		const d = await script<FirewallBruto>('firewall-ler');
		regras.clear();
		let doWindows = 0;
		for (const { nome, regra } of lista(d.regras)) {
			const r = avaliarRegra(nome, regra, (c) => fs.existsSync(c));
			if (!r) {
				doWindows++;
				continue;
			}
			const id = idDe('regra', nome);
			regras.set(id, { chave: nome, regra: { id, ...r } });
		}
		const perfis = lista(d.perfis);
		origens = [];
		const log = perfis.find((p) => p.registra)?.log;
		let bloqueios: AnaliseFirewall['bloqueios'] = null;
		if (log) {
			try {
				bloqueios = origens = lerBloqueios(fs.readFileSync(log, 'utf8'));
			} catch (erro) {
				// Só administradores podem ler o log.
				if (ctx.administrador) registrarErro('ler log do firewall', erro);
			}
		}
		return {
			perfis: perfis.map(({ nome, ligado, registra }) => ({ nome, ligado, registra })),
			outros: lista(d.outros),
			regras: [...regras.values()].map((r) => r.regra).sort((a, b) => b.motivos.length - a.motivos.length || a.nome.localeCompare(b.nome)),
			doWindows,
			bloqueios,
		};
	}

	/** De qual empresa é um endereço da internet, no cadastro público. */
	async function donoDe(ip: string) {
		const ja = donos.get(ip);
		if (ja) return ja;
		try {
			const r = await fetch(`https://rdap.org/ip/${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(10_000) });
			const d = lerDono(await lerJsonDe(r));
			if (r.ok) donos.set(ip, d);
			return d;
		} catch {
			// Sem internet ou sem cadastro: a lista só fica sem o dono.
			return { dono: '', pais: '' };
		}
	}

	async function identificarOrigens(): Promise<IdentidadeOrigem[]> {
		if (!origens.length) return [];
		// Mudar uma regra analisa o firewall de novo, e os aparelhos continuam os mesmos.
		const chave = origens.map((o) => o.ip).join();
		if (identificadas.chave === chave && Date.now() - identificadas.quando < 3 * 60_000) return identificadas.valor;
		const locais = origens.filter((o) => o.local);
		// Os que mais tentaram. O cadastro público limita quantas perguntas cada um faz.
		const deFora = origens.filter((o) => !o.local).slice(0, 10);
		const enderecos = locais.map((o) => o.invertido ?? o.ip);
		const [b, fichas] = await Promise.all([
			script<AparelhosBrutos>('aparelhos', { locais: enderecos, nomes: [...enderecos, ...deFora.map((o) => o.ip)] }),
			Promise.all(deFora.map((o) => donoDe(o.ip))),
		]);
		const meus = Object.values(os.networkInterfaces()).flatMap((x) => (x ?? []).map((i) => i.address));
		let tabela = '';
		try {
			tabela = fs.readFileSync(path.join(path.dirname(pastas.trabalhador), 'fabricantes.txt'), 'utf8');
		} catch (erro) {
			registrarErro('ler fabricantes', erro);
		}
		const valor = [
			...locais.map((o) => identificarLocal(o, b, meus, tabela)),
			...deFora.map((o, i): IdentidadeOrigem => ({
				ip: o.ip,
				papel: 'internet',
				nomes: lista(b.nomes)
					.filter((n) => n.ip === o.ip && n.nome !== o.ip)
					.map((n) => n.nome),
				mac: '',
				macInventado: false,
				fabricante: '',
				modelo: '',
				responde: false,
				...fichas[i]!,
			})),
		];
		identificadas = { chave, quando: Date.now(), valor };
		return valor;
	}

	const firewall = (acoes: Record<string, unknown>[], nomes: string[], esperar = false) =>
		ctx.exclusivo(
			'mudança no firewall',
			['firewall'],
			async () => {
				exigirAdmin();
				const r = vazio();
				const respostas = lista(await script<RespostaAcao[]>('firewall-aplicar', acoes));
				acoes.forEach((_a, i) => {
					if (respostas[i]?.ok) r.feitos++;
					else r.avisos.push(`${nomes[i]}: ${respostas[i]?.erro ?? 'Sem resposta'}`);
				});
				return r;
			},
			esperar,
		);

	async function bloquearIp(ip: string, sozinho?: { motivo: string; ate: number }) {
		if (!isIP(ip) || !ipPublico(ip)) throw new Error('Só endereços da internet podem ser bloqueados');
		const r = await firewall([{ acao: 'bloquearIp', ip, temporario: !!sozinho }], [ip], !!sozinho);
		if (!r.feitos) return r;
		anotarBloqueio(ip, { motivo: sozinho?.motivo ?? 'Bloqueado por você', sozinho: !!sozinho, ate: sozinho?.ate ?? null });
		anotarEvento({
			tipo: 'ataque',
			gravidade: 'info',
			lida: !sozinho,
			alvo: ip,
			titulo: `Endereço bloqueado: ${ip}`,
			detalhe: sozinho ? 'Será liberado em 1 hora. Se for alguém conhecido, libere na aba Firewall.' : 'Para liberar, use a aba Firewall.',
		});
		return r;
	}

	/** Sem endereço, tira todos os bloqueios de 1 hora que sobraram de quando o app fechou. */
	async function liberarTemporarios(ip?: string) {
		const r = await firewall([{ acao: 'liberarTemporarios', ip }], [ip ?? 'Bloqueios temporários'], true);
		if (r.feitos) anotarLiberacao(ip);
		return r;
	}

	async function liberarIp(ip: string, conhecido: boolean) {
		if (!isIP(ip)) throw new Error('Endereço inválido');
		const r = await firewall([{ acao: 'liberarIp', ip }], [ip]);
		if (r.feitos) anotarLiberacao(ip, conhecido === true);
		return r;
	}

	// ---------- Rede ----------

	const ehDoWindows = (caminho: string) => caminho.toLowerCase().startsWith(`${pastas.windows.toLowerCase()}\\`);

	async function pingar(alvo: string, vezes = 5): Promise<Ping> {
		if (!isIP(alvo)) return { ms: null, perda: 100, oscilacao: 0 };
		return lerPing((await rodar(noSistema('ping.exe'), ['-n', String(vezes), '-w', '1500', alvo])).saida, vezes);
	}

	async function tempoDns(): Promise<number | null> {
		const inicio = performance.now();
		const r = new dns.Resolver({ timeout: 3000, tries: 1 });
		// O nome muda a cada vez para a resposta não vir da memória do roteador.
		const falhou = await r.resolve4(`t${Date.now()}.example.com`).then(
			() => false,
			(e: NodeJS.ErrnoException) => e.code !== 'ENOTFOUND' && e.code !== 'ENODATA',
		);
		return falhou ? null : Math.round(performance.now() - inicio);
	}

	async function medirRede(): Promise<MedidaRede> {
		if (!roteador || Date.now() - roteador.quando > 10 * 60_000)
			roteador = { ip: (await script<RedeBruta>('rede')).roteador, quando: Date.now() };
		const [r, i1, i2, dnsMs] = await Promise.all([
			roteador.ip ? pingar(roteador.ip) : null,
			pingar('1.1.1.1'),
			pingar('8.8.8.8'),
			tempoDns(),
		]);
		// Fica com o melhor dos dois, para a falha de um servidor não parecer falha da sua internet.
		const internet = i1.perda < i2.perda || (i1.perda === i2.perda && (i1.ms ?? Infinity) <= (i2.ms ?? Infinity)) ? i1 : i2;
		const medida = { quando: Date.now(), roteador: r, internet, dnsMs, ...diagnosticar(r, internet, dnsMs) };
		medidas.push(medida);
		if (medidas.length > 500) medidas.shift();
		return medida;
	}

	const contadores = async (): Promise<Contadores | null> => lerContadores((await rodar(noSistema('netstat.exe'), ['-e'])).saida);

	async function medirTrafego(): Promise<Trafego | null> {
		const a = await contadores();
		await esperar(2000);
		const b = await contadores();
		return a && b ? trafegoEntre(a, b) : null;
	}

	/** Leitura curta para a vigia. Só olha as conexões, que custam mais, quando o tráfego está alto ou é pedido. */
	async function procurarAtaque(completo: boolean): Promise<Ataque | null> {
		const trafego = await medirTrafego();
		if (!completo && (trafego?.pacotes ?? 0) < 5000) return null;
		return detectarAtaque(lista((await script<RedeBruta>('rede')).conexoes), trafego);
	}

	const enderecoDoRoteador = async () => {
		if (!roteador || Date.now() - roteador.quando > 10 * 60_000)
			roteador = { ip: (await script<RedeBruta>('rede')).roteador, quando: Date.now() };
		return roteador.ip;
	};
	const antivirus = async () => lista((await script<AmeacasBrutas>('ameacas', { arquivos: [noSistema('notepad.exe')] })).antivirus);

	async function analisarRede(): Promise<AnaliseRede> {
		ctx.avisar('Medindo a conexão');
		const [d, trafego] = await Promise.all([script<RedeBruta>('rede'), medirTrafego()]);
		roteador = { ip: d.roteador, quando: Date.now() };
		await medirRede();
		const conexoes = lista(d.conexoes);
		naRede.clear();
		cortados.clear();
		for (const { regra, caminho } of lista(d.cortes)) {
			const id = idDe('corte', caminho);
			const c = cortados.get(id) ?? { caminho, regras: [] };
			c.regras.push(regra);
			cortados.set(id, c);
		}
		return {
			roteador: d.roteador,
			adaptador: d.adaptador,
			dns: lista(d.dns),
			programas: agruparPorPrograma(conexoes).map((p) => {
				const id = idDe('rede', p.caminho || p.programa);
				naRede.set(id, p.caminho);
				return { id, ...p, doWindows: ehDoWindows(p.caminho) };
			}),
			cortados: [...cortados].map(([id, c]) => ({ id, programa: nomeDoPrograma(c.caminho), caminho: c.caminho })),
			trafego,
			ataque: detectarAtaque(conexoes, trafego),
			blindado: d.blindado === true,
			medidas: [...medidas],
		};
	}

	async function cortarInternet(id: string) {
		const caminho = pegar(id, naRede);
		if (!caminho || ehDoWindows(caminho)) throw new Error('É um programa do Windows. Cortar a internet dele pode deixar o PC sem rede.');
		return firewall([{ acao: 'bloquearPrograma', caminho }], [path.win32.basename(caminho)]);
	}

	/** Desfaz o corte. As outras regras do programa, que o app não criou, continuam como estão. */
	async function voltarInternet(id: string) {
		const { caminho, regras: nomes } = pegar(id, cortados);
		return firewall([{ acao: 'liberarPrograma', nomes }], [path.win32.basename(caminho)]);
	}

	/** Regras de outros programas saem com backup, para voltarem iguais se fizerem falta. */
	const apagarRegras = (alvos: { chave: string; regra: RegraFirewall }[]) =>
		ctx.exclusivo('exclusão de regras', ['firewall'], async () => {
			exigirAdmin();
			const r = vazio();
			const doApp = alvos.filter((a) => a.regra.doApp);
			const outras = alvos.filter((a) => !a.regra.doApp);
			const contar = (resposta: RespostaAcao | undefined, nome: string) => {
				if (resposta?.ok) r.feitos++;
				else r.avisos.push(`${nome}: ${resposta?.erro ?? 'Sem resposta'}`);
				return resposta?.ok === true;
			};
			if (doApp.length) {
				const respostas = lista(
					await script<RespostaAcao[]>(
						'firewall-aplicar',
						doApp.map((a) => ({ acao: 'apagar', nome: a.chave })),
					),
				);
				doApp.forEach((a, i) => contar(respostas[i], a.regra.nome));
			}
			if (outras.length) {
				const backup = bk.criarBackup(
					'registro',
					`Firewall: ${outras.map((a) => a.regra.nome).join(', ')}`.slice(0, 120),
					lerConfig().diasBackup,
				);
				const respostas = lista(
					await script<(RespostaAcao & { dados: unknown })[]>('registro-aplicar', {
						acao: 'remover',
						itens: outras.map((a) => ({ tipo: 'firewall', chave: a.chave, nome: a.regra.nome, forcar: true })),
					}),
				);
				outras.forEach((a, i) => {
					if (contar(respostas[i], a.regra.nome))
						bk.anotar(backup, { tipo: 'registro', origem: `${a.regra.nome} (${a.regra.programa})`, dados: respostas[i]!.dados });
				});
				r.backupId = bk.descartarSeVazio(backup);
			}
			return r;
		});

	// ---------- Atualizações ----------

	const winget = () => caminhoDoWinget(ctx.administrador);
	async function noWinget(args: string[]) {
		const r = await rodar(winget(), args);
		// O original, fora do pacote dele, pode não achar uma biblioteca do Windows.
		if (r.codigo >>> 0 === 0xc0000135)
			throw new Esperado('O winget não abriu como administrador neste PC. Abra o PC Cleaner sem administrador.');
		return r;
	}

	async function analisarAtualizacoes(): Promise<AnaliseAtualizacoes> {
		const itens: { item: Omit<Atualizacao, 'id'>; pacote?: string }[] = [];
		const falhas: string[] = [];
		const tentar = async (nome: string, fazer: () => Promise<void>) => {
			try {
				await fazer();
			} catch (erro) {
				falhas.push(`${nome}: ${textoDoErro(erro)}`);
				registrarErro(`atualizações, ${nome}`, erro);
			}
		};
		ctx.avisar('Procurando atualizações');
		await Promise.all([
			tentar('Windows Update', async () => {
				const r = await script<{ erro: string | null; itens: { titulo: string; opcional: boolean; seguranca: boolean }[] }>(
					'windows-update',
				);
				if (r.erro) throw new Error(r.erro);
				for (const u of lista(r.itens))
					itens.push({
						item: {
							origem: 'windows',
							nome: u.titulo,
							atual: '',
							nova: '',
							importante: u.seguranca,
							nota: u.seguranca ? 'Correção de segurança' : u.opcional ? 'Opcional' : '',
							automatica: false,
							fonte: 'Microsoft, pelo Windows Update',
						},
					});
			}),
			tentar('Programas', async () => {
				await conferirFonte();
				const { saida } = await noWinget(['upgrade', '--source', 'winget', '--disable-interactivity']);
				for (const p of lerWinget(saida)) {
					const inteiro = !p.id.endsWith('…');
					const importante = ehExposto(p.nome) || ehExposto(p.id);
					itens.push({
						item: {
							origem: 'programa',
							nome: p.nome,
							atual: p.atual,
							nova: p.nova,
							importante,
							nota: importante ? 'Abre conteúdo de fora, então atualize logo' : '',
							automatica: inteiro,
							fonte: `Catálogo winget da Microsoft, pacote ${p.id}`,
						},
						...(inteiro ? { pacote: p.id } : {}),
					});
				}
			}),
			tentar('Fim do suporte', async () => {
				const { programas } = await script<{ programas: ProgramaBruto[] }>('programas');
				const versoes = versoesConhecidas(lista(programas));
				const respostas = new Map<string, Lancamento[]>();
				await Promise.all(
					[...new Set(versoes.map((v) => v.produto))].map(async (produto) => {
						const r = await fetch(`https://endoflife.date/api/v1/products/${produto}/`, { signal: AbortSignal.timeout(15_000) });
						if (!r.ok) throw new Error(`endoflife.date respondeu ${r.status}`);
						respostas.set(produto, ((await lerJsonDe(r)) as { result: { releases: Lancamento[] } }).result.releases);
					}),
				);
				for (const v of versoes) {
					const item = semSuporte(v, respostas.get(v.produto) ?? []);
					if (item) itens.push({ item });
				}
			}),
		]);
		atualizacoes.clear();
		for (const { item, pacote } of itens) {
			const id = idDe('atualizacao', item.origem, item.nome, item.atual);
			atualizacoes.set(id, { item: { id, ...item }, ...(pacote ? { pacote } : {}) });
		}
		return {
			itens: [...atualizacoes.values()]
				.map((a) => a.item)
				.sort((a, b) => Number(b.importante) - Number(a.importante) || a.nome.localeCompare(b.nome)),
			falhas,
			quando: Date.now(),
		};
	}

	/** Se alguém trocou o endereço do catálogo, o winget poderia baixar programas falsos. */
	async function conferirFonte() {
		const outra = fonteTrocada((await noWinget(['source', 'list'])).saida);
		if (outra)
			throw new Error(
				`O catálogo do winget foi trocado para ${outra}. Para voltar ao da Microsoft, rode como administrador: winget source reset --force`,
			);
	}

	const comPacote = (pacote: string) => ['--id', pacote, '-e', '--source', 'winget', '--disable-interactivity'];
	const fila = criarFila({
		exclusivo: ctx.exclusivo,
		instalar: (pacote, aoFalar) =>
			iniciar(winget(), ['upgrade', ...comPacote(pacote), '--accept-package-agreements', '--accept-source-agreements'], { aoFalar }),
		versaoInstalada: async (pacote) => {
			// Dá tempo de o instalador interrompido soltar o que estava usando.
			await esperar(2000);
			const { codigo, saida } = await noWinget(['list', ...comPacote(pacote)]);
			return versaoQueFicou(codigo, saida, pacote);
		},
		instalarVersao: async (pacote, versao) => {
			const { codigo, saida } = await noWinget([
				'install',
				...comPacote(pacote),
				'--version',
				versao,
				'--accept-package-agreements',
				'--accept-source-agreements',
			]);
			if (codigo !== 0) throw new Error(`${saida.trim().slice(-500)} (código ${codigo})`);
		},
		aoTerminar: (i) => {
			if (i.estado !== 'parado')
				anotarEvento({
					tipo: 'atualizacao',
					gravidade: i.estado === 'feito' ? 'info' : 'atencao',
					alvo: i.nome,
					titulo: i.estado === 'feito' ? `${i.nome} atualizado` : `${i.nome} não atualizou`,
					detalhe: i.estado === 'feito' ? `${i.de} para ${i.para}` : i.texto,
				});
		},
	});

	async function atualizar(ids: string[]) {
		const escolhidos = ids.map((id) => pegar(id, atualizacoes));
		const sem = escolhidos.find((x) => !x.pacote);
		if (sem) throw new Esperado(`${sem.item.nome}: atualize pelo próprio programa`);
		await conferirFonte();
		fila.adicionar(
			escolhidos.map(({ item, pacote }) => ({ id: item.id, nome: item.nome, pacote: pacote!, de: item.atual, para: item.nova })),
		);
		return fila.estado();
	}

	async function origemAtualizacao(id: string): Promise<OrigemAtualizacao> {
		const { pacote } = pegar(id, atualizacoes);
		if (!pacote) throw new Esperado('Esta atualização não passa pelo app');
		return lerOrigem((await noWinget(['show', ...comPacote(pacote)])).saida);
	}

	/** A procura completa olha dentro dos programas abertos e demora mais, então a vigia usa a curta. */
	async function analisarPrivacidade(completo = false): Promise<AnalisePrivacidade> {
		const bruto = await script<PrivacidadeBruta>('privacidade', { completo });
		const codigos = codigosDoPacote();
		bruto.scripts = lista(bruto.scripts).map((s) => ({ ...s, proprio: scriptProprio(s.caminho, codigos, pastas.scripts) }));
		const caminhos = paraAssinar(bruto);
		const assinados = caminhos.length
			? lista(await script<{ caminho: string; assinatura: Assinatura | null }[]>('privacidade', { assinaturas: caminhos }))
			: [];
		const a = avaliarPrivacidade(bruto, new Map(assinados.map((d) => [d.caminho.toLowerCase(), d.assinatura])));
		const itens = await semAceitos(a.itens);
		if (completo) {
			espioes.clear();
			for (const i of itens) espioes.set(i.id, i);
		}
		return { ...a, itens, aceitos: espioesAceitos() };
	}

	const buscar = (termo: string) => ctx.abrirSite(`https://www.google.com/search?q=${encodeURIComponent(termo)}`);
	async function pesquisarEspiao(id: string, onde: 'busca' | 'virustotal') {
		const e = pegar(id, espioes);
		if (onde === 'virustotal') {
			if (!e.caminho) throw new Esperado('Este item não tem um arquivo para conferir');
			const codigo = await codigoDoArquivo(e.caminho).catch(() => '');
			if (!codigo)
				throw new Esperado('O app não consegue ler esse arquivo. Ele pode ter saído do lugar ou estar protegido pelo antivírus.');
			return ctx.abrirSite(`https://www.virustotal.com/gui/file/${codigo}`);
		}
		// Só o nome vai na busca. O caminho teria o nome da pessoa.
		return buscar(`${path.win32.basename(e.caminho) || e.nome} ${e.assinante} é seguro Windows`.replace(/\s+/g, ' '));
	}

	async function conferirIsca() {
		if (!isca) throw new Esperado('Comece o teste de novo');
		const { palavra, desde } = isca;
		isca = null;
		// Alguns só gravam de tempos em tempos.
		await esperar(6000);
		const casa = pastas.casa;
		return noTrabalhador(
			{
				tipo: 'isca',
				palavra,
				desde,
				pastas: [
					...new Set([
						pastas.local,
						pastas.roaming,
						pastas.localLow,
						pastas.programData,
						pastas.documentos,
						pastas.mesa,
						pastas.baixados,
						path.join(path.dirname(casa), 'Public'),
					]),
				].filter(Boolean),
				fora: [pastas.dados],
			},
			ctx.avisar,
		);
	}

	const op = {
		analisarAmeacas: async () => (ctx.analises.ameacas = await analisarAmeacas()),
		isolar,
		verificarComAntivirus,
		abrirFerramentaMicrosoft: async () => {
			// Pede permissão de administrador sozinha.
			await rodar(noSistema('cmd.exe'), ['/d', '/c', 'start', '', noSistema('mrt.exe')]);
		},
		consultarArquivo,
		analisarFirewall,
		confiarEmArquivos: async (ids: string[], nota: string) => {
			const r = vazio();
			for (const a of ids.map((id) => pegar(id, ameacas))) {
				try {
					await confiar(a, String(nota ?? ''));
					r.feitos++;
				} catch (erro) {
					r.avisos.push(`${a.nome}: ${textoDoErro(erro)}`);
				}
			}
			return r;
		},
		excecoes: async () => {
			const itens = listarExcecoes();
			if (!itens.some((e) => e.situacao === 'intrusa')) return itens;
			const abertos = await processosAbertos().catch(() => new Set<string>());
			return itens.map((e) => (e.situacao === 'intrusa' ? { ...e, aberto: abertos.has(path.win32.basename(e.caminho).toLowerCase()) } : e));
		},
		tirarExcecao: async (caminho: string) => deixarDeConfiar(String(caminho)),
		confirmarExcecao: async (caminho: string) => confirmarExcecao(String(caminho)),
		analisarNavegadores: async () => {
			const r = lerNavegadores();
			extensoes = r.itens;
			return r;
		},
		verExtensaoNaLoja: async (id: string) => {
			const e = extensoes.find((x) => x.id === String(id));
			const loja = e && LOJA[e.navegador];
			if (!e || !loja) throw new Esperado('Não sei em qual loja procurar esta extensão');
			await ctx.abrirSite(loja + encodeURIComponent(e.codigo));
		},
		abrirNoWindows: async (pagina: PaginaDoWindows) => {
			if (typeof pagina !== 'string' || !Object.hasOwn(PAGINAS, pagina)) throw new Error('Página desconhecida');
			await ctx.abrirSite(PAGINAS[pagina]);
		},
		analisarPrivacidade: () => analisarPrivacidade(true),
		aceitarEspiao: async (id: string, nota: string) => aceitarEspiao(pegar(id, espioes), String(nota ?? '')),
		tirarEspiaoAceito: async (id: string) => tirarEspiaoAceito(String(id)),
		pesquisarEspiao,
		comecarIsca: async () => {
			isca = { palavra: criarPalavra(), desde: Date.now() - 1000 };
			return isca.palavra;
		},
		conferirIsca,
		abrirPrivacidade: (sensor: 'camera' | 'microfone') =>
			ctx.abrirSite(sensor === 'camera' ? 'ms-settings:privacy-webcam' : 'ms-settings:privacy-microphone'),
		bloqueados: async () => listarBloqueados(),
		identificarOrigens,
		liberarIp,
		esquecerBloqueado: async (ip: string) => esquecerBloqueado(String(ip)),
		mudarPerfil: async (perfil: string, ligar: boolean) => {
			if (!['Domain', 'Private', 'Public'].includes(perfil)) throw new Error('Rede desconhecida');
			return firewall([{ acao: 'perfil', perfil, ligar: ligar === true }], ['Firewall do Windows']);
		},
		abrirFirewallWindows: async () => {
			await rodar(noSistema('cmd.exe'), ['/d', '/c', 'start', '', noSistema('wf.msc')]);
		},
		mudarRegras: async (ids: string[], acao: AcaoRegra) => {
			if (!Object.hasOwn(NOME_DA_ACAO, acao)) throw new Error('Ação desconhecida');
			const alvos = ids.map((id) => pegar(id, regras));
			const r =
				acao === 'apagar'
					? await apagarRegras(alvos)
					: await firewall(
							alvos.map((a) => ({ acao, nome: a.chave })),
							alvos.map((a) => a.regra.nome),
						);
			if (r.feitos)
				anotarEvento({
					tipo: 'app',
					gravidade: 'info',
					lida: true,
					aba: 'firewall',
					alvo: alvos[0]!.regra.nome,
					titulo: `Firewall: ${plural(r.feitos, 'regra mudada', 'regras mudadas')} (${NOME_DA_ACAO[acao]})`,
					detalhe: alvos
						.map((a) => a.regra.nome)
						.join(', ')
						.slice(0, 500),
				});
			return r;
		},
		registrarBloqueios: (ligar: boolean) => firewall([{ acao: 'registrarBloqueios', ligar: ligar === true }], ['Registro de bloqueios']),
		analisarRede,
		medirRede,
		cortarInternet,
		voltarInternet,
		blindar: async (ligar: boolean) => {
			const r = await firewall([{ acao: 'blindar', ligar: ligar === true }], ['Blindagem']);
			if (r.feitos)
				anotarEvento({
					tipo: 'ataque',
					gravidade: 'info',
					lida: true,
					aba: 'rede',
					titulo: ligar ? 'Blindagem ligada' : 'Blindagem desligada',
					detalhe: 'Conexões vindas de fora.',
				});
			return r;
		},
		bloquearIp: (ip: string) => bloquearIp(ip),
		consultarIp: async (ip: string) => {
			if (!isIP(ip)) throw new Error('Endereço inválido');
			await ctx.abrirSite(`https://www.abuseipdb.com/check/${encodeURIComponent(ip)}`);
		},
		analisarAtualizacoes: async () => (ctx.analises.atualizacoes = await analisarAtualizacoes()),
		atualizar,
		filaAtualizacao: async () => fila.estado(),
		pararAtualizacao: async (id: string, deixarParaOFim: boolean) => {
			await fila.parar(String(id), deixarParaOFim === true);
			return fila.estado();
		},
		limparFila: async () => {
			fila.limpar();
			return fila.estado();
		},
		origemAtualizacao,
		atualizarExtensao: (ids: string[]) =>
			ctx.exclusivo('atualização de extensões', ['vscode'], async () => {
				const r = vazio();
				for (const id of ids) {
					const e = ctx.analises.extensoes?.find((x) => x.id === id);
					if (!e?.nova) throw new Esperado('A lista mudou. Analise de novo antes de continuar.');
					ctx.avisar(e.nome);
					try {
						await instalarExtensao(e.id, e.nova);
						r.feitos++;
					} catch (erro) {
						r.avisos.push(`${e.nome}: ${textoDoErro(erro)}`);
						registrarErro(`atualizar extensão ${e.id}`, erro);
					}
				}
				return r;
			}),
		atualizarExtensoes: () =>
			ctx.exclusivo('atualização de extensões', ['vscode'], async () => {
				ctx.avisar('O VS Code está atualizando as extensões');
				await atualizarTodasExtensoes();
				return { ...vazio(), feitos: 1 };
			}),
		abrirWindowsUpdate: () => ctx.abrirSite('ms-settings:windowsupdate'),
		eventos: async () => lerEventos(),
		marcarEventos: async (ids: string[], lida: boolean) => {
			marcarEventos(ids, lida === true);
			return lerEventos();
		},
		apagarEventos: async (ids: string[]) => {
			apagarEventos(ids);
			return lerEventos();
		},
	} satisfies Partial<Api>;

	return {
		op,
		avaliarArquivos,
		intrusos,
		procurarAtaque,
		bloquearIp,
		liberarTemporarios,
		analisarPrivacidade,
		enderecoDoRoteador,
		antivirus,
	};
}

export type Protecao = ReturnType<typeof criarProtecao>;
