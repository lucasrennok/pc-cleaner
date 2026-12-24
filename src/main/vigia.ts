import fs from 'node:fs';
import path from 'node:path';
import type {
	AnalisePrivacidade,
	AvisoPlaca,
	AnaliseAtualizacoes,
	Ameaca,
	Ataque,
	Config,
	Destino,
	EstadoVigia,
	Evento,
	ExtensaoNavegador,
	NovoEvento,
	MedidaRede,
	Resultado,
	Ritmo,
	TarefaVigia,
} from '../compartilhado/tipos.ts';
import { plural } from '../compartilhado/formato.ts';
import { pastas } from './caminhos.ts';
import { gravarInteiro, guardado, objeto, textos } from './guardar.ts';
import { Esperado, registrarErro } from './log.ts';
import { avaliarDiscos, discosVistos, type DiscoBruto } from './saude-discos.ts';

// Verificações em segundo plano. Tudo o que toca no Windows vem de fora, para os testes trocarem por versões falsas.

export interface Retrato {
	programas: string[];
	inicializacao: string[];
	servicos: string[];
	tarefas: string[];
	/** Quando cada programa foi instalado, para os que dizem. No formato 20261223. */
	datas?: { nome: string; data: string }[];
	/** Firewall, antivírus, DNS fixo, arquivo hosts, proxy e administradores. */
	defesas?: string[];
	/** Programas que aceitam conexões de fora. */
	portas?: string[];
}

export interface Ferramentas {
	config(): Config;
	administrador: boolean;
	retrato(): Promise<Retrato>;
	medirRede(): Promise<MedidaRede>;
	procurarAtaque(completo: boolean): Promise<Ataque | null>;
	bloquearIp(ip: string, motivo: { motivo: string; ate: number }): Promise<Resultado>;
	/** A pessoa disse que este endereço é conhecido. */
	ehConfiavel?(ip: string): boolean;
	liberarIp(ip: string): Promise<void>;
	avaliarArquivos(arquivos: string[]): Promise<Ameaca[]>;
	analisarAtualizacoes(): Promise<AnaliseAtualizacoes>;
	analisarPrivacidade?(): Promise<AnalisePrivacidade>;
	procurarVazamentos?(): Promise<{ titulo: string; detalhe: string; alvo: string }[]>;
	/** Estes dois avisam sozinhos, pelo `contar` que recebem. */
	vigiarArquivos?(): Promise<void>;
	vigiarAparelhos?(): Promise<void>;
	/** O que cada disco diz da própria saúde. */
	lerDiscos?(): Promise<DiscoBruto[]>;
	extensoesNovas?(): ExtensaoNavegador[];
	vigiarUsb?(): Promise<void>;
	/** O que entrou nas listas de confiança sem passar pelo app. */
	intrusos?(): Promise<{ nome: string; caminho: string; aberto: boolean }[]>;
	/** Lembrete de conferir o driver da placa de vídeo, ou null. */
	avisoPlaca?(): Promise<AvisoPlaca | null>;
	anotar(e: NovoEvento): Evento | void;
	notificar(titulo: string, texto: string, destino?: Destino): void;
	agora?: () => number;
}

const MIN = 60_000;
const HORA = 60 * MIN;
/** Depois de uma falha, como estar sem internet, espera isto e não o intervalo inteiro. */
const TENTAR_DE_NOVO = 15 * MIN;

/** De quanto em quanto tempo cada verificação roda. */
export const INTERVALOS: Record<Ritmo, Record<Exclude<TarefaVigia, 'arquivos'>, number>> = {
	economico: {
		navegadores: 24 * HORA,
		usb: 30 * MIN,
		espioes: 30 * MIN,
		integridade: 24 * HORA,
		aparelhos: 3 * HORA,
		vazamentos: 7 * 24 * HORA,
		defesas: 30 * MIN,
		programas: 60 * MIN,
		rede: 30 * MIN,
		trafego: 15 * MIN,
		atualizacoes: 24 * HORA,
		discos: 24 * HORA,
	},
	normal: {
		navegadores: 6 * HORA,
		usb: 10 * MIN,
		espioes: 10 * MIN,
		integridade: 24 * HORA,
		aparelhos: 60 * MIN,
		vazamentos: 7 * 24 * HORA,
		defesas: 10 * MIN,
		programas: 20 * MIN,
		rede: 10 * MIN,
		trafego: 3 * MIN,
		atualizacoes: 24 * HORA,
		discos: 24 * HORA,
	},
	continuo: {
		navegadores: HORA,
		usb: 2 * MIN,
		espioes: 2 * MIN,
		integridade: 6 * HORA,
		aparelhos: 15 * MIN,
		vazamentos: 3 * 24 * HORA,
		defesas: 2 * MIN,
		programas: 5 * MIN,
		rede: 2 * MIN,
		trafego: 20_000,
		atualizacoes: 12 * HORA,
		discos: 12 * HORA,
	},
};

const TIPO_ESPIAO: Record<AnalisePrivacidade['itens'][number]['tipo'], string> = {
	controle: 'Controle remoto',
	vigilancia: 'Programa de vigilância',
	mineracao: 'Possível mineração',
	teclado: 'Vê o que você digita',
	senha: 'Vê a senha do Windows',
};

const EXECUTAVEL = /\.(exe|scr|com|pif|bat|cmd|vbs|vbe|jse|wsf|hta|ps1|msi)$/i;
type ListaDeInstalados = 'programas' | 'inicializacao' | 'servicos' | 'tarefas';
const NOMES: Record<ListaDeInstalados, [Evento['tipo'], string]> = {
	programas: ['programa', 'Programa novo'],
	inicializacao: ['inicializacao', 'Passou a abrir com o Windows'],
	servicos: ['inicializacao', 'Serviço novo'],
	tarefas: ['inicializacao', 'Tarefa agendada nova'],
};

/** O que apareceu em relação ao retrato anterior. Atualizar a versão no nome não conta como programa novo. */
const base = (n: string) =>
	n
		.toLowerCase()
		.replace(/\d+([._]\d+)*/g, '#')
		.replace(/\{[^}]*\}/g, '');
export function novidades(antes: Retrato, agora: Retrato): { chave: ListaDeInstalados; nome: string }[] {
	return (Object.keys(NOMES) as ListaDeInstalados[]).flatMap((chave) => {
		const conhecidos = new Set(antes[chave].map(base));
		return [...new Set(agora[chave])].filter((n) => !conhecidos.has(base(n)) && !/pc cleaner/i.test(n)).map((nome) => ({ chave, nome }));
	});
}

/** O que mudou nas defesas. Aqui cada letra conta, então não há tolerância como nos nomes de programas. */
export function mudancasNasDefesas(antes: Retrato, agora: Retrato): { titulo: string; detalhe: string; gravidade: Evento['gravidade'] }[] {
	// Um retrato de uma versão antiga do app não tem estas listas: nada para comparar.
	if (!antes.defesas || !agora.defesas) return [];
	const antigas = new Set(antes.defesas);
	const portas = new Set(antes.portas);
	const assunto = (d: string) => d.slice(0, d.indexOf(':'));
	return [
		...agora.defesas
			.filter((d) => !antigas.has(d))
			.map((d) => {
				const era = antes.defesas!.find((x) => assunto(x) === assunto(d) && !agora.defesas!.includes(x));
				const religou = / ligado$/.test(d);
				return {
					titulo: religou ? `Voltou: ${d}` : `Mudou uma defesa do PC: ${assunto(d)}`,
					detalhe: `${d}${era ? `. Antes: ${era.slice(era.indexOf(':') + 2)}` : ''}.${religou ? '' : ' Se não foi você, confira na aba Segurança.'}`,
					gravidade: religou ? ('info' as const) : / desligado$|^Administrador/.test(d) ? ('perigo' as const) : ('atencao' as const),
				};
			}),
		...(agora.portas ?? [])
			.filter((p) => antes.portas && !portas.has(p))
			.map((p) => ({
				titulo: `Aceitando conexões de fora: ${p}`,
				detalhe: 'Se não reconhece, corte a internet dele na aba Rede.',
				gravidade: 'atencao' as const,
			})),
	];
}

/** Uma atualização tira o programa da lista por um instante e põe de volta. Lembrar dele evita chamar o antigo de novo. */
const LEMBRAR = 60 * 24 * HORA;
const jaVistos = guardado('programas-vistos.json', (b) =>
	Object.fromEntries(Object.entries(objeto(b)).filter((x): x is [string, number] => typeof x[1] === 'number')),
);
const dia = (data: string | undefined) => {
	const m = /^(20\d\d)(\d\d)(\d\d)$/.exec(data ?? '');
	return m ? { quando: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime(), texto: `${m[3]}/${m[2]}/${m[1]}` } : null;
};

/** Quando cada verificação rodou. Fica no disco, senão as semanais e diárias rodariam toda vez que o app abre. */
const agenda = guardado('vigia.json', (b) => {
	const o = objeto(b);
	const quando = objeto(o.ultima);
	return {
		ultima: Object.fromEntries(Object.entries(quando).filter(([, v]) => typeof v === 'number')),
		placa: typeof o.placa === 'number' ? o.placa : 0,
	};
});

export function criarVigia(f: Ferramentas) {
	const agora = f.agora ?? Date.now;
	const guardada = agenda.ler();
	const ultima: EstadoVigia['ultima'] = guardada.ultima;
	const avisados = new Map<string, number>();
	const bloqueados = new Map<string, number>();
	const intrusosAvisados = new Set<string>();
	let pausadaAte: number | null = null;
	let relogio: NodeJS.Timeout | null = null;
	let observador: fs.FSWatcher | null = null;
	let trabalhando = false;
	let ultimaCompleta = 0;
	let ruins = 0;
	let redeRuim = false;
	let lembreteDaPlaca = guardada.placa;
	const chegando = new Map<string, NodeJS.Timeout>();

	/** Anota sempre; notifica no máximo uma vez por hora sobre a mesma coisa. */
	function contar(e: NovoEvento, mostrar = e.gravidade !== 'info') {
		const { aba, alvo = '' } = f.anotar(e) ?? { aba: null };
		if (!mostrar || !f.config().notificar) return;
		const t = avisados.get(e.titulo);
		if (t && agora() - t < HORA) return;
		avisados.set(e.titulo, agora());
		f.notificar(e.titulo, e.detalhe, aba ? { aba, alvo } : undefined);
	}

	/** Tira um retrato e devolve junto com o anterior. Cada parte guarda o seu, para uma não esconder a mudança da outra. */
	async function lerRetrato(parte: 'instalados' | 'defesas') {
		const novo = await f.retrato();
		const arquivo = path.join(pastas.dados, parte === 'instalados' ? 'retrato.json' : 'retrato-defesas.json');
		let antes: Retrato | null = null;
		let tirado = 0;
		try {
			// A data e o conteúdo saem do mesmo arquivo aberto.
			const d = fs.openSync(arquivo, 'r');
			try {
				tirado = fs.fstatSync(d).mtimeMs;
				antes = JSON.parse(fs.readFileSync(d, 'utf8')) as Retrato;
			} finally {
				fs.closeSync(d);
			}
		} catch {
			// Primeira vez: só guarda, sem avisar de tudo o que já estava aqui.
		}
		gravarInteiro(arquivo, JSON.stringify(novo));
		return { antes, novo, tirado };
	}

	const tarefas: Record<Exclude<TarefaVigia, 'arquivos'>, () => Promise<void>> = {
		async programas() {
			const { antes, novo, tirado } = await lerRetrato('instalados');
			const vistos = new Map(Object.entries(jaVistos.ler()).filter(([, t]) => agora() - t < LEMBRAR));
			const novos = antes ? novidades(antes, novo).filter((n) => !vistos.has(`${n.chave}:${base(n.nome)}`)) : [];
			for (const chave of Object.keys(NOMES) as ListaDeInstalados[])
				for (const n of [...(antes?.[chave] ?? []), ...novo[chave]]) vistos.set(`${chave}:${base(n)}`, agora());
			jaVistos.gravar(Object.fromEntries(vistos));
			for (const n of novos) {
				const d = n.chave === 'programas' ? dia(novo.datas?.find((x) => x.nome === n.nome)?.data) : null;
				// O próprio programa diz a data, então isto baixa o tom, mas não esconde.
				const antigo = d !== null && d.quando + 24 * HORA < tirado;
				contar({
					tipo: NOMES[n.chave][0],
					gravidade: antigo ? 'info' : 'atencao',
					alvo: n.nome,
					titulo: `${antigo ? 'Programa voltou à lista' : NOMES[n.chave][1]}: ${n.nome}`,
					detalhe: antigo
						? `Diz que foi instalado em ${d.texto}. Costuma ser uma atualização ou um conserto.`
						: `${d ? `Instalado ou atualizado em ${d.texto}. ` : 'Pode ter vindo com outro programa ou com uma atualização. '}Se não foi você, confira na aba Ameaças.`,
				});
			}
		},

		async defesas() {
			const { antes, novo } = await lerRetrato('defesas');
			for (const m of antes ? mudancasNasDefesas(antes, novo) : []) contar({ tipo: 'defesa', ...m });
			for (const i of (await f.intrusos?.()) ?? []) {
				if (intrusosAvisados.has(i.caminho)) continue;
				intrusosAvisados.add(i.caminho);
				contar({
					tipo: 'arquivo',
					gravidade: 'perigo',
					alvo: i.nome,
					titulo: `Tentou se esconder das Ameaças: ${i.nome}`,
					detalhe: `Entrou sozinho na lista de falsos positivos, e o app não aceitou. Está em ${i.caminho}. ${i.aberto ? 'Há um programa com esse nome em execução agora.' : 'Não está em execução.'}`,
				});
			}
		},

		async espioes() {
			if (!f.analisarPrivacidade) return;
			const { usos, itens } = await f.analisarPrivacidade();
			const nomeDoSensor = { camera: 'a câmera', microfone: 'o microfone' };
			const agoraMesmo = [
				...itens.map((i) => ({
					chave: i.id,
					gravidade: i.nivel,
					titulo: `${TIPO_ESPIAO[i.tipo]}: ${i.nome}`,
					detalhe: i.certeza === 'suspeita' ? `Suspeita, vale pesquisar. ${i.texto}` : i.texto,
					alvo: i.nome,
				})),
				...usos.map((u) => ({
					chave: `${u.sensor}:${(u.caminho || u.programa).toLowerCase()}`,
					gravidade: 'atencao' as const,
					titulo: `${u.programa} usou ${nomeDoSensor[u.sensor]} pela primeira vez`,
					detalhe: 'Se não foi você, tire a permissão dele na aba Segurança.',
					alvo: u.programa,
				})),
			];
			const arquivo = path.join(pastas.dados, 'espioes-vistos.json');
			let vistos: string[] | null = null;
			try {
				vistos = textos(JSON.parse(fs.readFileSync(arquivo, 'utf8')));
			} catch {
				// Primeira vez: só avisa do que é perigoso, e não de cada programa que já usou a câmera um dia.
			}
			for (const { chave, ...e } of agoraMesmo)
				if (vistos ? !vistos.includes(chave) : e.gravidade === 'perigo') contar({ tipo: 'espiao', ...e });
			gravarInteiro(arquivo, JSON.stringify([...new Set([...(vistos ?? []), ...agoraMesmo.map((e) => e.chave)])]));
		},

		async vazamentos() {
			for (const v of (await f.procurarVazamentos?.()) ?? []) contar({ tipo: 'vazamento', gravidade: 'atencao', ...v });
		},

		async integridade() {
			await f.vigiarArquivos?.();
		},

		async aparelhos() {
			await f.vigiarAparelhos?.();
		},

		async discos() {
			if (!f.lerDiscos) return;
			const { avisos, vistos } = avaliarDiscos(await f.lerDiscos(), discosVistos.ler());
			discosVistos.gravar(vistos);
			for (const a of avisos) contar(a);
		},

		async navegadores() {
			for (const e of f.extensoesNovas?.() ?? [])
				contar({
					tipo: 'navegador',
					gravidade: e.nivel === 'perigo' ? 'perigo' : e.nivel === 'ok' ? 'info' : 'atencao',
					alvo: e.nome,
					titulo: `Extensão nova no ${e.navegador}: ${e.nome}`,
					detalhe: `${e.motivos[0] ?? 'Veio da loja e pode pouco'}. Se não foi você que pôs, tire.`,
				});
		},

		async usb() {
			await f.vigiarUsb?.();
		},

		async rede() {
			const m = await f.medirRede();
			// Uma medida ruim sozinha é comum. Só avisa quando se repete, e de novo quando volta ao normal.
			ruins = m.situacao === 'boa' ? 0 : ruins + 1;
			if (ruins === 2 && !redeRuim) {
				redeRuim = true;
				contar({ tipo: 'rede', gravidade: 'atencao', titulo: 'Internet instável', detalhe: m.texto });
			} else if (redeRuim && ruins === 0) {
				redeRuim = false;
				contar({ tipo: 'rede', gravidade: 'info', titulo: 'Internet voltou ao normal', detalhe: `${m.internet.ms} ms` });
			}
		},

		async trafego() {
			for (const [ip, ate] of bloqueados) {
				if (agora() < ate) continue;
				await f.liberarIp(ip);
				bloqueados.delete(ip);
			}
			// Ver as conexões custa mais que ver o tráfego, então no máximo uma vez por minuto.
			const completo = f.config().ritmo !== 'economico' && agora() - ultimaCompleta >= MIN;
			if (completo) ultimaCompleta = agora();
			const suspeita = await f.procurarAtaque(completo);
			// Confirma com uma segunda leitura antes de chamar de ataque.
			const ataque = suspeita && (await f.procurarAtaque(true));
			if (!ataque) return;
			const origens = ataque.origens.map((o) => `${o.ip} (${o.conexoes})`).join(', ');
			contar({
				tipo: 'ataque',
				gravidade: 'perigo',
				titulo: 'Possível ataque à sua rede',
				detalhe: `${ataque.motivo}.${origens ? ` Origem: ${origens}` : ' Sem origem identificada.'}`,
			});
			if (!f.config().bloquearAtaques || !f.administrador) return;
			for (const { ip } of ataque.origens.slice(0, 20)) {
				if (bloqueados.has(ip) || f.ehConfiavel?.(ip)) continue;
				const ate = agora() + HORA;
				const r = await f.bloquearIp(ip, { motivo: ataque.motivo, ate });
				if (r.feitos) bloqueados.set(ip, ate);
			}
		},

		async atualizacoes() {
			const { itens, falhas } = await f.analisarAtualizacoes();
			if (!itens.length && falhas.length) throw new Esperado(`Sem resposta. ${falhas.join('. ')}`);
			const placa = await f.avisoPlaca?.().catch(() => null);
			// Uma vez por semana basta: é só um lembrete.
			if (placa && agora() - lembreteDaPlaca > 7 * 24 * HORA) {
				lembreteDaPlaca = agora();
				contar(
					{
						tipo: 'atualizacao',
						gravidade: 'info',
						titulo: 'Pode haver driver novo para a placa de vídeo',
						detalhe: `O ${placa.versao} tem ${placa.meses} meses. Confira no ${placa.app}. Dá para desligar este aviso na aba Otimização.`,
					},
					true,
				);
			}
			const n = itens.filter((i) => i.importante).length;
			if (n)
				contar({
					tipo: 'atualizacao',
					gravidade: 'atencao',
					titulo: `Windows e programas: ${plural(n, 'atualização importante', 'atualizações importantes')}`,
					detalhe: itens
						.filter((i) => i.importante)
						.slice(0, 5)
						.map((i) => i.nome)
						.join(', '),
				});
		},
	};

	async function arquivoNovo(caminho: string) {
		try {
			// O aviso também vem quando um arquivo é apagado ou renomeado.
			if (!fs.statSync(caminho, { throwIfNoEntry: false })?.isFile()) return;
			ultima.arquivos = agora();
			const [a] = await f.avaliarArquivos([caminho]);
			const nome = path.basename(caminho);
			if (a)
				contar({
					tipo: 'arquivo',
					gravidade: a.nivel === 'alto' ? 'perigo' : 'atencao',
					alvo: nome,
					titulo: `Confira antes de abrir: ${nome}`,
					detalhe: a.motivos.join('. '),
				});
			else
				contar({
					tipo: 'arquivo',
					gravidade: 'info',
					titulo: `Programa baixado: ${nome}`,
					detalhe: 'Assinatura conferida, sem sinais suspeitos.',
				});
		} catch (erro) {
			registrarErro(`vigia, ${caminho}`, erro);
		}
	}

	/** O Windows avisa quando algo chega em Downloads, então não é preciso ficar olhando. */
	function observarDownloads(ligar: boolean) {
		if (!ligar) {
			observador?.close();
			observador = null;
			return;
		}
		if (observador) return;
		const pasta = pastas.baixados;
		if (!fs.existsSync(pasta)) return;
		observador = fs.watch(pasta, (_evento, nome) => {
			if (!nome || !EXECUTAVEL.test(nome) || pausada()) return;
			const caminho = path.join(pasta, nome);
			clearTimeout(chegando.get(caminho));
			// Espera o arquivo parar de mudar: o navegador ainda pode estar gravando.
			chegando.set(
				caminho,
				setTimeout(() => {
					chegando.delete(caminho);
					void arquivoNovo(caminho);
				}, 4000),
			);
		});
		observador.on('error', (erro) => {
			registrarErro('observar Downloads', erro);
			observarDownloads(false);
		});
	}

	const pausada = () => pausadaAte !== null && agora() < pausadaAte;

	async function rodada(todas = false) {
		if (trabalhando || (!todas && pausada())) return;
		trabalhando = true;
		try {
			const c = f.config();
			for (const nome of Object.keys(tarefas) as (keyof typeof tarefas)[]) {
				const intervalo = INTERVALOS[c.ritmo][nome];
				const passou = agora() - (ultima[nome] ?? 0);
				// Negativo quer dizer que o relógio do PC foi atrasado.
				if (!c.vigiar[nome] || (!todas && passou >= 0 && passou < intervalo)) continue;
				ultima[nome] = agora();
				try {
					await tarefas[nome]();
				} catch (erro) {
					registrarErro(`vigia, ${nome}`, erro);
					if (intervalo > TENTAR_DE_NOVO) ultima[nome] = agora() - intervalo + TENTAR_DE_NOVO;
				}
				if (intervalo >= HORA) agenda.gravar({ ultima, placa: lembreteDaPlaca });
			}
		} finally {
			trabalhando = false;
		}
	}

	/** Liga, desliga ou ajusta conforme as configurações. Pode ser chamada a qualquer hora. */
	function ajustar() {
		const c = f.config();
		if (relogio) clearInterval(relogio);
		relogio = c.vigia ? setInterval(() => void rodada(), 10_000) : null;
		if (!c.vigia) pausadaAte = null;
		observarDownloads(c.vigia && c.vigiar.arquivos);
	}

	return {
		/** Anota e notifica, com o mesmo limite de uma vez por hora. */
		contar,
		ajustar,
		rodada,
		arquivoNovo,
		pausar(minutos: number) {
			pausadaAte = minutos > 0 ? agora() + Math.min(minutos, 24 * 60) * MIN : null;
		},
		estado: (): EstadoVigia => ({ ligada: f.config().vigia, pausadaAte: pausada() ? pausadaAte : null, ultima: { ...ultima } }),
	};
}
