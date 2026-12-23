import type { Ajuste, PlanoDeEnergia } from '../compartilhado/tipos.ts';

// Ajustes do Windows que mudam o desempenho em jogos. Cada mudança é uma lista de operações, e desfazer é
// outra lista igual, montada com os valores que estavam antes.

export type Op =
	| { tipo: 'valor'; chave: string; nome: string; valor: number | string | null }
	| { tipo: 'servico'; nome: string; inicio: string | null; rodar: boolean }
	| { tipo: 'plano'; guid: string }
	/** Economia de energia do Wi-Fi na tomada, de 0 (nenhuma) a 3. */
	| { tipo: 'wifi'; nivel: number }
	| { tipo: 'recurso'; nome: string; ligar: boolean };

export interface EstadoWindows {
	valores: { chave: string; nome: string; valor: number | string | null }[];
	servicos: { nome: string; estado: { inicio: string; rodando: boolean } | null }[];
	plano: string;
	planos: string[];
	nomes?: { guid: string; nome: string }[];
	/** Controle deslizante de energia do Windows. Vazio quando está no meio, em "Equilibrado". */
	sobreposicao?: string;
	naTomada?: boolean;
	/** Null quando o PC não tem Wi-Fi. */
	wifi?: number | null;
	recursos?: { nome: string; ligado: boolean }[];
	/** Docker ou WSL neste PC, que usam a máquina virtual do Windows. */
	usaMaquinaVirtual?: boolean;
}

interface Definicao extends Pick<Ajuste, 'id' | 'nome' | 'explicacao' | 'precisaAdmin'> {
	valores?: {
		chave: string;
		nome: string;
		valor: number | string;
		/** Como o Windows entende quando o valor não existe. */ ausente: number | string | null;
	}[];
	servico?: string;
	plano?: true;
	wifi?: true;
	/** Recurso opcional do Windows que fica melhor desligado. */
	recurso?: string;
	/** Muda o próprio jogo enquanto ele está aberto, e não o Windows. */
	prioridade?: true;
	ganhoPequeno?: true;
	reiniciar?: true;
	soNoJogo?: true;
	/** Só mostra se o Windows já tiver o valor, sinal de que a peça aceita. */
	soSeExiste?: true;
}

const CV = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion';
export const ALTO_DESEMPENHO = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const MOUSE = 'HKCU:\\Control Panel\\Mouse';
const DESEMPENHO_MAXIMO = 'e9a42b02-d5df-448d-aa00-03f14749eb61';

export const DEFINICOES: Definicao[] = [
	{
		id: 'gravacao',
		nome: 'Desligar a gravação do Xbox em segundo plano',
		explicacao:
			'O Xbox Game Bar pode ficar gravando a tela o tempo todo para guardar os últimos momentos. Costuma ser o que mais tira FPS.',
		precisaAdmin: false,
		valores: [
			{ chave: `${CV}\\GameDVR`, nome: 'HistoricalCaptureEnabled', valor: 0, ausente: 0 },
			{ chave: `${CV}\\GameDVR`, nome: 'AppCaptureEnabled', valor: 0, ausente: 1 },
			{ chave: 'HKCU:\\System\\GameConfigStore', nome: 'GameDVR_Enabled', valor: 0, ausente: 1 },
		],
	},
	{
		id: 'modo-windows',
		nome: 'Ligar o Modo de Jogo do Windows',
		explicacao: 'Dá prioridade ao jogo e segura as atualizações enquanto você joga.',
		precisaAdmin: false,
		valores: [{ chave: 'HKCU:\\Software\\Microsoft\\GameBar', nome: 'AutoGameModeEnabled', valor: 1, ausente: 1 }],
	},
	{
		id: 'energia',
		nome: 'Usar o plano de energia Alto desempenho',
		explicacao: 'O processador não espera para acelerar. Gasta mais bateria e esquenta mais, então é melhor só durante os jogos.',
		precisaAdmin: false,
		plano: true,
	},
	{
		id: 'segundo-plano',
		nome: 'Impedir apps da loja em segundo plano',
		explicacao: 'Vale para apps da Microsoft Store, como Clima e Fotos. Alguns deixam de mostrar notificações.',
		precisaAdmin: false,
		valores: [{ chave: `${CV}\\BackgroundAccessApplications`, nome: 'GlobalUserDisabled', valor: 1, ausente: 0 }],
	},
	{
		id: 'transparencia',
		nome: 'Desligar as transparências do Windows',
		explicacao: 'Alivia um pouco a placa de vídeo. Faz mais diferença em placas integradas.',
		precisaAdmin: false,
		valores: [{ chave: `${CV}\\Themes\\Personalize`, nome: 'EnableTransparency', valor: 0, ausente: 1 }],
	},
	{
		id: 'agendamento-gpu',
		nome: 'Ligar o agendamento de GPU por hardware',
		explicacao:
			'A placa organiza a própria fila. Pode melhorar o FPS e é exigido pela geração de quadros do DLSS. Se um jogo travar, volte como era.',
		precisaAdmin: true,
		reiniciar: true,
		soSeExiste: true,
		valores: [{ chave: 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', nome: 'HwSchMode', valor: 2, ausente: 1 }],
	},
	{
		id: 'servico-telemetria',
		nome: 'Desligar a telemetria do Windows',
		explicacao: 'Serviço que envia dados de uso para a Microsoft. Nada no PC depende dele.',
		precisaAdmin: true,
		servico: 'DiagTrack',
	},
	{
		id: 'servico-busca',
		nome: 'Pausar a indexação da busca',
		explicacao: 'Lê arquivos para a busca do Windows ser rápida. Desligada de vez, a busca continua, só que mais lenta.',
		precisaAdmin: true,
		servico: 'WSearch',
	},
	{
		id: 'servico-sysmain',
		nome: 'Pausar o SysMain',
		explicacao: 'Carrega programas na memória antes de você abrir. Ajuda em HD e quase não faz falta em SSD.',
		precisaAdmin: true,
		servico: 'SysMain',
	},
	{
		id: 'servico-update',
		nome: 'Pausar o Windows Update',
		explicacao: 'Evita downloads no meio do jogo. Volta sozinho depois, porque desligar de vez deixaria o PC sem correções de segurança.',
		precisaAdmin: true,
		servico: 'wuauserv',
		soNoJogo: true,
	},
	{
		id: 'notificacoes',
		nome: 'Silenciar as notificações do Windows',
		explicacao: 'Nenhum aviso aparece por cima do jogo nem tira ele da frente. Elas voltam quando o modo jogo desliga.',
		precisaAdmin: false,
		soNoJogo: true,
		valores: [{ chave: `${CV}\\PushNotifications`, nome: 'ToastEnabled', valor: 0, ausente: 1 }],
	},
	{
		id: 'prioridade-jogo',
		nome: 'Dar prioridade alta ao jogo',
		explicacao:
			'O Windows atende o jogo antes dos outros programas. Só ajuda quando algo disputa o processador. Alguns jogos com anti-cheat não deixam mudar.',
		precisaAdmin: false,
		soNoJogo: true,
		prioridade: true,
		ganhoPequeno: true,
	},
	{
		id: 'mouse',
		nome: 'Desligar a aceleração do mouse',
		explicacao: 'O ponteiro anda sempre a mesma distância para o mesmo movimento. Ajuda na mira, não no FPS. Leva uns dias para acostumar.',
		precisaAdmin: false,
		ganhoPequeno: true,
		valores: [
			{ chave: MOUSE, nome: 'MouseSpeed', valor: '0', ausente: '1' },
			{ chave: MOUSE, nome: 'MouseThreshold1', valor: '0', ausente: '6' },
			{ chave: MOUSE, nome: 'MouseThreshold2', valor: '0', ausente: '10' },
		],
	},
	{
		id: 'wifi',
		nome: 'Desligar a economia de energia do Wi-Fi',
		explicacao: 'A placa não cochila entre um pacote e outro, e o ping oscila menos. Vale só na tomada. No cabo de rede não muda nada.',
		precisaAdmin: false,
		ganhoPequeno: true,
		wifi: true,
	},
	{
		id: 'maquina-virtual',
		nome: 'Desligar a Plataforma de Máquina Virtual',
		explicacao: 'Em alguns PCs ela tira um pouco de FPS. Docker, WSL e emuladores de Android precisam dela.',
		precisaAdmin: true,
		reiniciar: true,
		ganhoPequeno: true,
		recurso: 'VirtualMachinePlatform',
	},
];

const EQUILIBRADO = '381b4222-f694-41f0-9685-ff5bb260df2e';
const ECONOMIA = 'a1841308-3541-4fab-bc81-f71556f20b4a';
const PLANOS: Record<string, string> = {
	[EQUILIBRADO]: 'Equilibrado',
	[ALTO_DESEMPENHO]: 'Alto desempenho',
	[DESEMPENHO_MAXIMO]: 'Desempenho máximo',
	[ECONOMIA]: 'Economia de energia',
};
const DESLIZANTE: Record<string, string> = {
	'961cc777-2547-4f9d-8174-7d86181b8a7a': 'Melhor eficiência de energia',
	'3af9b8d9-7c97-431d-ad78-34a8bfea439f': 'Mais desempenho',
	'ded574b5-45a0-4f42-8737-46345c09c238': 'Melhor desempenho',
};

/** Qual plano está valendo e qual vale mais a pena para jogar. */
export function avaliarEnergia(e: EstadoWindows): PlanoDeEnergia | null {
	const guid = e.plano.toLowerCase();
	if (!guid) return null;
	const atual = PLANOS[guid] ?? e.nomes?.find((n) => n.guid.toLowerCase() === guid)?.nome ?? 'Personalizado';
	const rapido = planoRapido(e);
	const jaRapido =
		guid === ALTO_DESEMPENHO || guid === DESEMPENHO_MAXIMO || /alto desempenho|desempenho m[aá]ximo|high performance|ultimate/i.test(atual);
	const deslizante = DESLIZANTE[(e.sobreposicao ?? '').toLowerCase()] ?? '';
	const base = { atual, deslizante, naTomada: e.naTomada !== false };
	if (jaRapido)
		return {
			...base,
			recomendado: null,
			texto:
				'É o melhor para FPS. Também esquenta e gasta mais quando você não está jogando, então dá para voltar ao Equilibrado e deixar o modo jogo ligar este sozinho.',
			mudar: false,
		};
	if (rapido)
		return {
			...base,
			recomendado: PLANOS[rapido]!,
			texto: `Para jogar, prefira ${PLANOS[rapido]}: o processador não espera para acelerar, e os FPS mínimos melhoram. Use na tomada. Para o resto do dia, ${guid === ECONOMIA ? 'o Equilibrado' : 'o plano de agora'} esquenta menos.`,
			mudar: true,
		};
	return {
		...base,
		recomendado: deslizante === 'Melhor desempenho' ? null : 'Melhor desempenho',
		texto:
			deslizante === 'Melhor desempenho'
				? 'O controle de energia do Windows já está no máximo, que é o melhor para FPS neste PC.'
				: 'Este PC não tem o plano Alto desempenho. Para jogar, clique no ícone da bateria e leve o controle até "Melhor desempenho", à direita. No Windows 11, fica em Configurações, Sistema, Energia e bateria, Modo de energia.',
		mudar: false,
	};
}

export const definicao = (id: string) => {
	const d = DEFINICOES.find((x) => x.id === id);
	if (!d) throw new Error('Ajuste desconhecido');
	return d;
};

/** O que precisa ser lido do Windows. */
export const paraLer = {
	valores: DEFINICOES.flatMap((d) => (d.valores ?? []).map(({ chave, nome }) => ({ chave, nome }))),
	servicos: DEFINICOES.flatMap((d) => (d.servico ? [d.servico] : [])),
	recursos: DEFINICOES.flatMap((d) => (d.recurso ? [d.recurso] : [])),
};

const planoRapido = (e: EstadoWindows) => [ALTO_DESEMPENHO, DESEMPENHO_MAXIMO].find((g) => e.planos.includes(g)) ?? null;
const valorDe = (e: EstadoWindows, chave: string, nome: string) =>
	e.valores.find((v) => v.chave === chave && v.nome === nome)?.valor ?? null;
const servicoDe = (e: EstadoWindows, nome: string) => e.servicos.find((s) => s.nome === nome)?.estado ?? null;

const recursoDe = (e: EstadoWindows, nome: string) => e.recursos?.find((r) => r.nome === nome)?.ligado ?? null;

export function existe(d: Definicao, e: EstadoWindows): boolean {
	if (d.plano) return planoRapido(e) !== null;
	if (d.servico) return servicoDe(e, d.servico) !== null;
	if (d.prioridade) return true;
	if (d.wifi) return typeof e.wifi === 'number';
	if (d.recurso) return recursoDe(e, d.recurso) !== null;
	return !d.soSeExiste || d.valores!.every((v) => valorDe(e, v.chave, v.nome) !== null);
}

export function estaPronto(d: Definicao, e: EstadoWindows): boolean {
	if (d.plano) return [ALTO_DESEMPENHO, DESEMPENHO_MAXIMO].includes(e.plano);
	if (d.servico) {
		const s = servicoDe(e, d.servico);
		return !s || !s.rodando;
	}
	if (d.prioridade) return false;
	if (d.wifi) return e.wifi === 0;
	if (d.recurso) return recursoDe(e, d.recurso) !== true;
	return d.valores!.every((v) => (valorDe(e, v.chave, v.nome) ?? v.ausente) === v.valor);
}

/** Durante o jogo os serviços só param. De vez, também deixam de abrir com o Windows. */
export function operacoes(d: Definicao, e: EstadoWindows, deVez: boolean): Op[] {
	if (d.plano) return [{ tipo: 'plano', guid: planoRapido(e)! }];
	if (d.servico) return [{ tipo: 'servico', nome: d.servico, inicio: deVez ? 'Disabled' : null, rodar: false }];
	if (d.prioridade) return [];
	if (d.wifi) return [{ tipo: 'wifi', nivel: 0 }];
	if (d.recurso) return [{ tipo: 'recurso', nome: d.recurso, ligar: false }];
	return d.valores!.map(({ chave, nome, valor }) => ({ tipo: 'valor', chave, nome, valor }));
}

export const inverso = (ops: Op[], e: EstadoWindows): Op[] =>
	ops.map((o) => {
		if (o.tipo === 'plano') return { tipo: 'plano', guid: e.plano };
		if (o.tipo === 'valor') return { ...o, valor: valorDe(e, o.chave, o.nome) };
		if (o.tipo === 'wifi') return { tipo: 'wifi', nivel: e.wifi ?? 0 };
		if (o.tipo === 'recurso') return { ...o, ligar: recursoDe(e, o.nome) === true };
		const s = servicoDe(e, o.nome);
		return { tipo: 'servico', nome: o.nome, inicio: o.inicio ? (s?.inicio ?? 'Manual') : null, rodar: s?.rodando ?? false };
	});

/** O que foi guardado em arquivo só é refeito se for uma das mudanças daqui. */
export function opValida(o: unknown): o is Op {
	const x = (o ?? {}) as Record<string, unknown>;
	if (x.tipo === 'plano') return typeof x.guid === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x.guid);
	if (x.tipo === 'servico')
		return (
			paraLer.servicos.includes(x.nome as string) &&
			(x.inicio === null || ['Automatic', 'Manual', 'Disabled'].includes(x.inicio as string)) &&
			typeof x.rodar === 'boolean'
		);
	if (x.tipo === 'wifi') return Number.isInteger(x.nivel) && (x.nivel as number) >= 0 && (x.nivel as number) <= 3;
	if (x.tipo === 'recurso') return paraLer.recursos.includes(x.nome as string) && typeof x.ligar === 'boolean';
	const v = DEFINICOES.flatMap((d) => d.valores ?? []).find((y) => y.chave === x.chave && y.nome === x.nome);
	return (
		x.tipo === 'valor' &&
		v !== undefined &&
		(x.valor === null ||
			(typeof v.valor === 'string' ? typeof x.valor === 'string' && /^\d{1,3}$/.test(x.valor) : Number.isInteger(x.valor)))
	);
}
