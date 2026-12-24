import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
	AnaliseDisco,
	Api,
	Disco,
	ItemInicializacao,
	ItemLimpeza,
	ItemRegistro,
	ItemSeguranca,
	Programa,
	Resultado,
	TipoRegistro,
} from '../compartilhado/tipos.ts';
import { diaDe, plural } from '../compartilhado/formato.ts';
import * as bk from './backup.ts';
import { pastaRelatorios, pastas } from './caminhos.ts';
import { lerConfig } from './config.ts';
import { noTrabalhador, processosAbertos, script } from './executar.ts';
import { nomesInstalados, possiveisRestos, regras, type Regra } from './limpeza.ts';
import { Esperado, registrarErro, registrarInfo, textoDoErro } from './log.ts';
import * as prog from './programas.ts';
import { motivoProtegido, motivoProtegidoDeVerdade } from './protecao.ts';
import { montarRelatorio, type Analises } from './relatorio.ts';
import { avaliar, type DadosSeguranca } from './seguranca.ts';
import type { Exclusivo } from './travas.ts';
import { temExtensao } from './extensoes-lidas.ts';
import { analisarExtensoes, instalarExtensao, removerExtensao } from './vscode.ts';

// A tela só manda ids. Caminhos, chaves e comandos vêm sempre do que foi achado aqui na última análise.

export interface Contexto {
	administrador: boolean;
	avisar(texto: string): void;
	exclusivo: Exclusivo;
}

const DIA = 86_400_000;
const idDe = (...partes: string[]) => createHash('sha1').update(partes.join('\0').toLowerCase()).digest('hex').slice(0, 16);

type InicializacaoBruta = {
	nome: string;
	caminho: string;
	chave: string | null;
	/** Onde e com que nome o Gerenciador de Tarefas guarda se o item vale. */
	aprovacao: string | null;
	registro: string;
	atalho: string | null;
	existe: boolean;
	ativo: boolean;
	resto: boolean;
};
type RegistroBruto = { tipo: TipoRegistro; nome: string; alvo: string; chave: string };
type RespostaRegistro = { ok: boolean; erro: string | null; dados: unknown };

export function criarOperacoes(ctx: Contexto) {
	const analises: Analises = {};
	const limpeza = new Map<string, { item: ItemLimpeza; regra: Regra }>();
	const programas = new Map<string, { item: Programa; chave?: string; pacote?: string }>();
	const inicializacao = new Map<string, InicializacaoBruta & { item: ItemInicializacao }>();
	const registro = new Map<string, RegistroBruto & { item: ItemRegistro }>();
	const arquivos = new Map<string, string>();
	const { exclusivo } = ctx;

	function escolhidos<T>(ids: string[], mapa: Map<string, T>): T[] {
		const achados = ids.map((id) => mapa.get(id));
		if (!ids.length || achados.some((a) => a === undefined)) throw new Esperado('A lista mudou. Analise de novo antes de continuar.');
		return achados as T[];
	}

	const novoBackup = (tipo: Parameters<typeof bk.criarBackup>[0], titulo: string) => bk.criarBackup(tipo, titulo, lerConfig().diasBackup);

	function bloqueioDe(r: Regra, abertos: Set<string>): string | null {
		if (r.precisaAdmin && !ctx.administrador) return 'Precisa abrir como administrador';
		if (r.processos?.some((p) => abertos.has(p))) return `Feche o ${r.programa} para limpar`;
		return null;
	}

	/** A segunda rede de proteção, além do backup do app. Se o Windows não criar, a pessoa fica sabendo e a mudança segue. */
	async function pontoDeRestauracao(): Promise<string[]> {
		if (!ctx.administrador || !lerConfig().pontoRestauracao) return [];
		ctx.avisar('Criando um ponto de restauração do Windows');
		const erro = await script<{ situacao: string; erro: string | null }>('ponto-restauracao').then(
			(r) => (r.situacao === 'desligado' ? (r.erro ?? 'a Proteção do Sistema está desligada') : ''),
			(e: unknown) => (registrarErro('ponto de restauração', e), textoDoErro(e)),
		);
		if (!erro) return [];
		return [`O Windows não criou o ponto de restauração (${erro}). O backup do app foi feito mesmo assim, na aba Backups.`];
	}

	const lerProgramas = () => script<{ programas: prog.ProgramaBruto[]; loja: prog.AppLoja[]; usos: prog.Uso[] }>('programas');

	const op = {
		discos: () => script<Disco[]>('discos'),

		async analisarLimpeza() {
			const config = lerConfig();
			const [abertos, instalados] = await Promise.all([processosAbertos(), lerProgramas()]);
			const nomes = nomesInstalados([
				...instalados.programas.flatMap((p) => [p.nome, p.empresa, path.win32.basename(p.pasta.replace(/[\\/"]+$/, ''))]),
				...instalados.loja.map((l) => l.nome),
			]);
			const restos = possiveisRestos(nomes);
			ctx.avisar('Procurando pastas vazias');
			const vazias = new Set(await noTrabalhador({ tipo: 'vazias', pastas: restos }, ctx.avisar));
			const todas: Regra[] = [
				...regras(),
				...restos
					.filter((p) => !vazias.has(p))
					.map((p): Regra => ({
						grupo: 'restos',
						nome: path.basename(p),
						explicacao: 'Não achei um programa instalado com este nome. Pode ter save de jogo ou configuração.',
						caminhos: [p],
						risco: 'atencao',
						recriavel: false,
						pastaInteira: true,
					})),
				...[...vazias].map((p): Regra => ({
					grupo: 'vazias',
					nome: path.basename(p),
					explicacao: 'Não tem nenhum arquivo dentro.',
					caminhos: [p],
					risco: 'seguro',
					recriavel: false,
					pastaInteira: true,
				})),
			];
			const antesDe = Date.now() - config.diasTemporarios * DIA;
			const alvos = todas.flatMap((r) => r.caminhos.map((caminho) => (r.soAntigos ? { caminho, antesDe } : { caminho })));
			const medidas = await noTrabalhador({ tipo: 'medir', alvos }, ctx.avisar);
			limpeza.clear();
			let n = 0;
			for (const r of todas) {
				const m = r.caminhos.map(() => medidas[n++]!);
				const bytes = m.reduce((s, x) => s + x.bytes, 0);
				if (r.grupo !== 'vazias' && !m.some((x) => x.arquivos)) continue;
				const caminhos = r.caminhos.filter((_, i) => r.grupo === 'vazias' || m[i]!.arquivos > 0);
				if (caminhos.some((c) => motivoProtegidoDeVerdade(c))) continue;
				const id = idDe('limpeza', r.nome, ...caminhos);
				limpeza.set(id, {
					regra: { ...r, caminhos },
					item: {
						id,
						grupo: r.grupo,
						nome: r.nome,
						explicacao: r.explicacao,
						caminhos,
						bytes,
						arquivos: m.reduce((s, x) => s + x.arquivos, 0),
						ultimaMudanca: m.reduce<number | null>((s, x) => (x.ultimaMudanca ? Math.max(s ?? 0, x.ultimaMudanca) : s), null),
						risco: r.risco,
						recriavel: r.recriavel,
						bloqueio: bloqueioDe(r, abertos),
					},
				});
			}
			return (analises.limpeza = [...limpeza.values()].map((x) => x.item).sort((a, b) => b.bytes - a.bytes));
		},

		limpar: (ids: string[], semBackup: boolean) =>
			exclusivo('limpeza', ['arquivos'], async () => {
				const itens = escolhidos(ids, limpeza);
				const abertos = await processosAbertos();
				const antesDe = Date.now() - lerConfig().diasTemporarios * DIA;
				const backup = novoBackup('arquivos', itens.length === 1 ? itens[0]!.item.nome : `Limpeza de ${itens.length} itens`);
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
				let emUso = 0;
				for (const { item, regra } of itens) {
					const bloqueio = bloqueioDe(regra, abertos);
					if (bloqueio) {
						r.avisos.push(`${item.nome}: ${bloqueio}`);
						continue;
					}
					ctx.avisar(item.nome);
					// Sem backup só vale para o que o próprio programa recria.
					const direto = semBackup && regra.recriavel;
					const opcoes: bk.Opcoes = { manterPasta: !regra.pastaInteira, ...(regra.soAntigos ? { antesDe } : {}) };
					let algo = false;
					for (const caminho of regra.caminhos) {
						try {
							const m = await noTrabalhador({ tipo: 'mover', backup: direto ? null : backup, caminho, opcoes });
							r.bytes += m.bytes;
							emUso += m.emUso;
							algo ||= m.itens > 0;
						} catch (erro) {
							r.avisos.push(`${item.nome}: ${textoDoErro(erro)}`);
							registrarErro(`limpar ${caminho}`, erro);
						}
					}
					if (algo) r.feitos++;
				}
				if (emUso) r.avisos.push(`${plural(emUso, 'arquivo estava', 'arquivos estavam')} em uso e ficaram no lugar`);
				r.backupId = bk.descartarSeVazio(backup);
				registrarInfo(`limpeza: ${r.feitos} itens, ${r.bytes} bytes, ${semBackup ? 'caches sem backup' : 'com backup'}`);
				return r;
			}),

		async analisarExtensoes() {
			return (analises.extensoes = await analisarExtensoes(ctx.avisar, (erro) => {
				registrarErro('conferir extensões na loja', erro);
			}));
		},

		removerExtensoes: (ids: string[]) =>
			exclusivo('remoção de extensões', ['vscode'], async () => {
				const itens = escolhidos(ids, new Map((analises.extensoes ?? []).map((e) => [e.id, e])));
				const backup = novoBackup('extensoes', plural(itens.length, 'extensão do VS Code', 'extensões do VS Code'));
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
				const removidas: bk.Item[] = [];
				for (const e of itens) bk.anotar(backup, { tipo: 'extensao', origem: e.id, versao: e.versao });
				for (const e of itens) {
					ctx.avisar(e.nome);
					try {
						await removerExtensao(e.id);
					} catch (erro) {
						// Remover um pacote leva junto as extensões dele, e o comando seguinte falha. Se saiu, está certo.
						if (temExtensao(e.id)) {
							r.avisos.push(`${e.nome}: ${textoDoErro(erro)}`);
							registrarErro(`remover extensão ${e.id}`, erro);
							continue;
						}
					}
					removidas.push({ tipo: 'extensao', origem: e.id, versao: e.versao });
					r.feitos++;
					r.bytes += e.bytes;
				}
				bk.gravarItens(backup, removidas);
				r.backupId = bk.descartarSeVazio(backup);
				return r;
			}),

		async analisarProgramas() {
			const dias = lerConfig().diasSemUso;
			const bruto = await lerProgramas();
			const usos = bruto.usos.map((u) => ({ ...u, nome: prog.rot13(u.nome) }));
			programas.clear();
			for (const p of bruto.programas) {
				const id = idDe('programa', p.chave);
				const usadoEm = prog.ultimoUso(p, usos);
				programas.set(id, {
					chave: p.chave,
					item: {
						id,
						tipo: 'programa',
						nome: p.nome,
						versao: p.versao,
						empresa: p.empresa,
						instaladoEm: prog.dataInstalacao(p.instaladoEm),
						bytes: p.kb * 1024,
						ultimoUso: usadoEm,
						...prog.classificar(p.nome, usadoEm, dias),
					},
				});
			}
			for (const l of bruto.loja) {
				const id = idDe('loja', l.pacote);
				const usadoEm = prog.ultimoUso({ nome: l.nome, pasta: '' }, usos);
				programas.set(id, {
					pacote: l.pacote,
					item: {
						id,
						tipo: 'loja',
						nome: l.nome,
						versao: l.versao,
						empresa: '',
						instaladoEm: null,
						bytes: 0,
						ultimoUso: usadoEm,
						...prog.classificar(l.nome, usadoEm, dias),
					},
				});
			}
			return (analises.programas = [...programas.values()]
				.map((x) => x.item)
				.sort((a, b) => b.bytes - a.bytes || a.nome.localeCompare(b.nome)));
		},

		desinstalar: (ids: string[]) =>
			exclusivo('desinstalação', ['programas'], async () => {
				const itens = escolhidos(ids, programas);
				if (itens.some((x) => x.item.risco === 'protegido') && !lerConfig().mostrarProtegidos)
					throw new Error('Há um item protegido na lista');
				const backup = novoBackup('programas', itens.length === 1 ? itens[0]!.item.nome : `${itens.length} programas`);
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
				for (const { item, chave, pacote } of itens) {
					ctx.avisar(`Desinstalando ${item.nome}`);
					try {
						const resposta = await script<{ ok: boolean; erro: string | null }>('desinstalar', {
							chave,
							pacote,
							administrador: ctx.administrador,
						});
						if (!resposta.ok) {
							r.avisos.push(`${item.nome}: ${resposta.erro}`);
							continue;
						}
						bk.anotar(backup, { tipo: 'programa', origem: item.nome, versao: item.versao, empresa: item.empresa });
						r.feitos++;
						r.bytes += item.bytes;
					} catch (erro) {
						r.avisos.push(`${item.nome}: ${textoDoErro(erro)}`);
						registrarErro(`desinstalar ${item.nome}`, erro);
					}
				}
				r.backupId = bk.descartarSeVazio(backup);
				return r;
			}),

		async analisarInicializacao() {
			const bruto = await script<InicializacaoBruta[]>('inicializacao');
			inicializacao.clear();
			for (const b of bruto) {
				const id = idDe('inicializacao', b.chave ?? '', b.atalho ?? '', b.nome);
				const precisaAdmin = b.chave ? b.chave.startsWith('HKLM') : !b.atalho!.toLowerCase().startsWith(pastas.roaming.toLowerCase());
				inicializacao.set(id, {
					...b,
					item: {
						id,
						nome: b.nome,
						caminho: b.caminho,
						origem: b.resto ? 'Gerenciador de Tarefas' : b.chave ? 'Registro' : 'Pasta Inicializar',
						existe: b.existe,
						ativo: b.ativo,
						resto: b.resto,
						precisaAdmin,
						risco: prog.riscoInicializacao(b.nome),
					},
				});
			}
			return (analises.inicializacao = [...inicializacao.values()]
				.map((x) => x.item)
				.sort((a, b) => Number(a.existe) - Number(b.existe) || a.nome.localeCompare(b.nome)));
		},

		mudarInicializacao: (ids: string[], ativar: boolean) =>
			exclusivo('inicialização', ['registro'], async () => {
				const itens = escolhidos(ids, inicializacao);
				if (!ativar && itens.some((x) => x.item.risco === 'protegido') && !lerConfig().mostrarProtegidos)
					throw new Error('Há um item protegido na lista');
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
				const podem = itens.filter((i) => {
					const motivo =
						i.resto || !i.aprovacao
							? 'É só uma sobra, não abre nada'
							: i.item.precisaAdmin && !ctx.administrador
								? 'Precisa abrir como administrador'
								: '';
					if (motivo) r.avisos.push(`${i.nome}: ${motivo}`);
					return !motivo;
				});
				if (!podem.length) return r;
				const respostas = await script<RespostaRegistro[]>('registro-aplicar', {
					acao: 'alternar',
					itens: podem.map((i) => ({ chave: i.aprovacao, nome: i.registro, ativar: ativar === true })),
				});
				podem.forEach((i, n) => {
					if (respostas[n]?.ok) r.feitos++;
					else r.avisos.push(`${i.nome}: ${respostas[n]?.erro ?? 'Sem resposta'}`);
				});
				return r;
			}),

		removerInicializacao: (ids: string[]) =>
			exclusivo('inicialização', ['registro'], async () => {
				const itens = escolhidos(ids, inicializacao);
				if (itens.some((x) => x.item.risco === 'protegido') && !lerConfig().mostrarProtegidos)
					throw new Error('Há um item protegido na lista');
				const avisos = itens.some((i) => i.item.precisaAdmin) ? await pontoDeRestauracao() : [];
				const backup = novoBackup('registro', `Inicialização: ${itens.map((i) => i.nome).join(', ')}`.slice(0, 120));
				const r: Resultado = { feitos: 0, bytes: 0, avisos, backupId: null };
				for (const i of itens) {
					try {
						if (i.item.precisaAdmin && !ctx.administrador) throw new Error('Precisa abrir como administrador');
						if (i.atalho) {
							if (!bk.moverAtalho(backup, i.atalho)) throw new Error('O atalho está em uso');
						} else {
							const [resposta] = await script<RespostaRegistro[]>('registro-aplicar', {
								acao: 'remover',
								itens: [{ tipo: i.resto ? 'aprovacao' : 'inicializacao', chave: i.chave, nome: i.nome, forcar: true }],
							});
							if (!resposta?.ok) throw new Error(resposta?.erro ?? 'Sem resposta');
							bk.anotar(backup, { tipo: 'registro', origem: i.nome, dados: resposta.dados });
						}
						r.feitos++;
					} catch (erro) {
						r.avisos.push(`${i.nome}: ${textoDoErro(erro)}`);
						registrarErro(`remover da inicialização ${i.nome}`, erro);
					}
				}
				r.backupId = bk.descartarSeVazio(backup);
				return r;
			}),

		async analisarRegistro() {
			const bruto = await script<RegistroBruto[]>('registro-ler');
			registro.clear();
			for (const b of bruto) {
				const id = idDe('registro', b.tipo, b.chave, b.nome);
				const precisaAdmin = b.tipo === 'firewall' || b.chave.startsWith('HKLM');
				registro.set(id, {
					...b,
					item: {
						id,
						tipo: b.tipo,
						nome: b.nome,
						alvo: b.alvo,
						local:
							b.tipo === 'firewall'
								? 'Firewall do Windows'
								: b.tipo === 'path'
									? b.chave === 'HKCU'
										? 'PATH do usuário'
										: 'PATH do sistema'
									: b.chave,
						precisaAdmin,
					},
				});
			}
			return (analises.registro = [...registro.values()].map((x) => x.item));
		},

		limparRegistro: (ids: string[]) =>
			exclusivo('registro', ['registro', 'firewall'], async () => {
				const itens = escolhidos(ids, registro);
				if (itens.some((i) => i.item.precisaAdmin) && !ctx.administrador)
					throw new Error('Alguns itens precisam do app aberto como administrador');
				const avisos = await pontoDeRestauracao();
				const backup = novoBackup('registro', plural(itens.length, 'entrada do registro', 'entradas do registro'));
				const r: Resultado = { feitos: 0, bytes: 0, avisos, backupId: null };
				// Em blocos pequenos: se algo parar no meio, o que já saiu está anotado no backup.
				for (let n = 0; n < itens.length; n += 20) {
					const bloco = itens.slice(n, n + 20);
					ctx.avisar(`${Math.min(n + 20, itens.length)} de ${itens.length}`);
					const respostas = await script<RespostaRegistro[]>('registro-aplicar', {
						acao: 'remover',
						itens: bloco.map(({ tipo, chave, nome }) => ({ tipo, chave, nome })),
					});
					bloco.forEach((i, k) => {
						const x = respostas[k];
						if (x?.ok) {
							bk.anotar(backup, { tipo: 'registro', origem: `${i.nome} (${i.alvo})`, dados: x.dados });
							r.feitos++;
						} else r.avisos.push(`${i.nome}: ${x?.erro ?? 'Sem resposta'}`);
					});
				}
				r.backupId = bk.descartarSeVazio(backup);
				return r;
			}),

		async analisarSeguranca(): Promise<ItemSeguranca[]> {
			return (analises.seguranca = avaliar(await script<DadosSeguranca>('seguranca')));
		},

		async analisarDiscos() {
			const config = lerConfig();
			const discos = (await op.discos()).filter((d) => !config.discos.length || config.discos.includes(d.letra));
			const minimoArquivo = config.minimoArquivoMB * 1024 * 1024;
			const saida: AnaliseDisco[] = [];
			arquivos.clear();
			// Um disco por vez: ler dois ao mesmo tempo em um HD é mais lento.
			for (const d of discos) {
				const v = await noTrabalhador({ tipo: 'varrer', raiz: `${d.letra}\\`, minimoPasta: 100 * 1024 * 1024, minimoArquivo }, ctx.avisar);
				saida.push({
					disco: d.letra,
					pastas: v.pastas.slice(0, 5000),
					semAcesso: v.semAcesso.slice(0, 2000),
					arquivos: v.arquivos.slice(0, 1000).map((a) => {
						const id = idDe('arquivo', a.caminho);
						arquivos.set(id, a.caminho);
						return { id, ...a, bloqueio: motivoProtegido(a.caminho) };
					}),
				});
			}
			return (analises.discos = saida);
		},

		apagarArquivos: (ids: string[]) =>
			exclusivo('arquivos', ['arquivos'], async () => {
				const itens = escolhidos(ids, arquivos);
				const backup = novoBackup('arquivos', plural(itens.length, 'arquivo grande', 'arquivos grandes'));
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
				for (const caminho of itens) {
					try {
						const m = await noTrabalhador({ tipo: 'mover', backup, caminho });
						if (!m.itens) throw new Error('Está em uso ou sem permissão');
						r.feitos++;
						r.bytes += m.bytes;
					} catch (erro) {
						r.avisos.push(`${caminho}: ${textoDoErro(erro)}`);
						registrarErro(`apagar ${caminho}`, erro);
					}
				}
				r.backupId = bk.descartarSeVazio(backup);
				return r;
			}),

		backups: async () => bk.listarBackups(),
		detalharBackup: async (id: string) => bk.detalharBackup(id),

		restaurarBackup: (id: string, confiar = false) =>
			exclusivo('restauração', ['arquivos', 'registro', 'firewall', 'vscode'], async () => {
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: id };
				if (bk.detalharBackup(id, 0).backup.tipo === 'programas')
					throw new Error('Programas precisam ser instalados de novo pelo site ou pela loja');
				const a = await noTrabalhador({ tipo: 'restaurar', backup: id, confiar: confiar === true });
				r.feitos += a.feitos;
				r.avisos.push(...a.avisos);
				const restantes: bk.Item[] = [];
				for (const item of bk.lerItens(id)) {
					try {
						if (item.tipo === 'registro') {
							if (confiar !== true && bk.semProva(id, item)) throw new Esperado(bk.SEM_PROVA);
							const [x] = await script<RespostaRegistro[]>('registro-aplicar', { acao: 'devolver', itens: [item.dados] });
							if (!x?.ok) throw new Error(x?.erro ?? 'Sem resposta');
						} else if (item.tipo === 'extensao') {
							ctx.avisar(`Instalando ${item.origem}`);
							await instalarExtensao(item.origem, item.versao);
						} else {
							restantes.push(item);
							continue;
						}
						r.feitos++;
					} catch (erro) {
						restantes.push(item);
						r.avisos.push(`${item.origem}: ${textoDoErro(erro)}`);
						registrarErro(`restaurar ${item.origem}`, erro);
					}
				}
				bk.gravarItens(id, restantes);
				r.backupId = bk.descartarSeVazio(id);
				return r;
			}),

		excluirBackup: (id: string) =>
			exclusivo('exclusão do backup', ['arquivos'], async (): Promise<Resultado> => ({
				feitos: 1,
				bytes: await noTrabalhador({ tipo: 'excluir', backup: id }),
				avisos: [],
				backupId: null,
			})),

		excluirVencidos: () => exclusivo('exclusão dos backups vencidos', ['arquivos'], tirarVencidos),

		async gerarRelatorio() {
			if (!Object.keys(analises).length) throw new Error('Faça pelo menos uma análise antes de gerar o relatório');
			fs.mkdirSync(pastaRelatorios(), { recursive: true });
			const agora = new Date();
			const nome = `relatorio-${diaDe(agora)}-${agora.toTimeString().slice(0, 8).replaceAll(':', '')}.html`;
			const arquivo = path.join(pastaRelatorios(), nome);
			fs.writeFileSync(arquivo, montarRelatorio(analises, agora));
			return arquivo;
		},
	} satisfies Partial<Api>;

	/** Caminho de um item já analisado, para abrir no Explorador. */
	const caminhoDoItem = (id: string) => limpeza.get(id)?.item.caminhos[0] ?? arquivos.get(id) ?? null;

	async function tirarVencidos(): Promise<Resultado> {
		const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
		for (const b of vencidos()) {
			r.bytes += await noTrabalhador({ tipo: 'excluir', backup: b.id });
			r.feitos++;
			registrarInfo(`backup vencido apagado: ${b.id}`);
		}
		return r;
	}
	const vencidos = () => bk.listarBackups().filter((x) => x.venceEm < Date.now());

	/** Só apaga sozinho se a pessoa ligou essa opção. Senão, devolve quais esperam a decisão dela. */
	async function cuidarDosVencidos() {
		if (!lerConfig().apagarVencidos) return vencidos();
		await exclusivo('exclusão dos backups vencidos', ['arquivos'], tirarVencidos, true);
		return [];
	}

	return { op, pontoDeRestauracao, caminhoDoItem, cuidarDosVencidos, analises };
}
