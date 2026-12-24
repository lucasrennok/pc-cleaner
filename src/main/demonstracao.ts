import type {
	AcaoPrograma,
	AnaliseUsb,
	AparelhoUsb,
	ExtensaoNavegador,
	Api,
	Backup,
	Bloqueado,
	Espiao,
	EspiaoAceito,
	EstadoJogo,
	Evento,
	Excecao,
	IdentidadeOrigem,
	ItemFila,
	MedidaRede,
	Resultado,
} from '../compartilhado/tipos.ts';

import { Esperado } from './log.ts';
import { criarDemonstracaoExtra } from './demonstracao-extra.ts';
import { avaliarExtensao } from './navegadores.ts';
import { lerBloqueios } from './origens.ts';
import { problemasDoPc } from './problemas.ts';

// Dados inventados para ver as telas sem mexer no PC (npm run demo) e para as imagens do README.

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const DIA = 86_400_000;
const ha = (dias: number) => Date.now() - dias * DIA;
const C = 'C:\\Users\\Ana\\AppData\\';

/** Um registro do firewall como o do Windows, com um roteador falante, uma TV e uma varredura da internet. */
const LOG_DE_EXEMPLO = [
	...Array.from({ length: 640 }, () => ['UDP 192.168.0.1 239.255.255.250 1900 1900', '-']),
	...Array.from({ length: 41 }, () => ['UDP 192.168.0.12 192.168.0.255 57621 57621', '-']),
	...Array.from({ length: 6 }, () => ['ICMP 1.0.168.192 192.168.0.5 - -', '-']),
	...Array.from({ length: 96 }, (_v, i) => [`TCP 203.0.113.40 192.168.0.5 51000 ${1000 + i}`, 'S']),
	...Array.from({ length: 12 }, () => ['TCP 198.51.100.7 192.168.0.5 443 50123', 'FA']),
]
	.map(([linha, sinais]) => `2026-12-22 10:15:00 DROP ${linha} 40 ${sinais} 0 0 0 - - - RECEIVE`)
	.join('\n');
const quemE = (ip: string, q: Partial<IdentidadeOrigem>): IdentidadeOrigem => ({
	ip,
	papel: 'internet',
	nomes: [],
	mac: '',
	macInventado: false,
	fabricante: '',
	modelo: '',
	responde: false,
	dono: '',
	pais: '',
	...q,
});
const ORIGENS_DE_EXEMPLO = [
	quemE('192.168.0.1', {
		papel: 'roteador',
		nomes: ['Roteador de Exemplo'],
		mac: '02:00:5E:10:00:01',
		fabricante: 'Fabricante Fictício',
		modelo: 'AX-1',
		responde: true,
	}),
	quemE('192.168.0.12', {
		papel: 'aparelho',
		nomes: ['TV da sala'],
		mac: '02:00:5E:10:00:0C',
		fabricante: 'TVs Fictícias',
		responde: true,
	}),
	quemE('1.0.168.192', { papel: 'roteador', nomes: ['Roteador de Exemplo'], mac: '02:00:5E:10:00:01', responde: true }),
	quemE('203.0.113.40', { nomes: ['host-40.exemplo.net'], dono: 'Provedor de Exemplo', pais: 'NL' }),
	quemE('198.51.100.7', { dono: 'Nuvem de Exemplo', pais: 'US' }),
];

const EXTENSOES_DO_NAVEGADOR: ExtensaoNavegador[] = [
	{
		manifesto: { permissions: ['cookies', 'tabs'], host_permissions: ['<all_urls>'] },
		origem: 'pasta' as const,
		nome: 'Cupons Grátis Turbo',
		descricao: 'Descontos em todas as lojas',
		navegador: 'Opera GX',
	},
	{
		manifesto: { permissions: ['webRequest', 'storage'], host_permissions: ['<all_urls>'] },
		origem: 'loja' as const,
		nome: 'Bloqueador de Exemplo',
		descricao: 'Tira anúncios das páginas',
		navegador: 'Opera GX',
	},
	{ manifesto: { permissions: ['storage'] }, origem: 'loja' as const, nome: 'Tema de Exemplo', descricao: '', navegador: 'Microsoft Edge' },
].map(({ manifesto, origem, ...e }, i) => ({
	...e,
	id: `x${i}`,
	codigo: 'abcdefghijklmnop'.repeat(2),
	perfil: 'Principal',
	versao: '1.0.0',
	ligada: true,
	origem,
	endereco: `${e.navegador === 'Opera GX' ? 'opera' : 'edge'}://extensions/?id=${'abcdefghijklmnop'.repeat(2)}`,
	caminho: 'C:\\Users\\Ana\\Downloads\\cupons',
	...avaliarExtensao({ manifesto, origem }),
}));
const USB_DE_EXEMPLO = (): AparelhoUsb[] => {
	const base = {
		apelido: '',
		fabricante: '',
		temSerie: true,
		primeira: ha(40),
		motivos: [],
		ligado: true,
		travado: false,
		letras: [],
		bytes: 0,
	};
	return [
		{ ...base, id: 'u1', nome: 'Pendrive de Exemplo 32 GB', tipo: 'armazenamento', situacao: 'novo', ultima: Date.now(), travado: true },
		{
			...base,
			id: 'u2',
			nome: 'Teclado USB',
			tipo: 'teclado',
			situacao: 'novo',
			temSerie: false,
			ultima: Date.now(),
			motivos: ['Diz que é teclado e pendrive ao mesmo tempo, um truque usado para digitar comandos sozinho'],
		},
		{ ...base, id: 'u3', nome: 'Mouse sem fio', apelido: 'Mouse do trabalho', tipo: 'mouse', situacao: 'confiavel', ultima: Date.now() },
		{
			...base,
			id: 'u4',
			nome: 'HD Externo 1 TB',
			apelido: 'HD de backup',
			tipo: 'armazenamento',
			situacao: 'confiavel',
			ligado: false,
			ultima: ha(6),
		},
	];
};

/** Respostas inventadas no lugar do Have I Been Pwned e do XposedOrNot. */
export const buscarFalso = async (url: string): Promise<Response> =>
	url.includes('pwnedpasswords')
		? new Response('')
		: Response.json({
				ExposedBreaches: {
					breaches_details: [
						{
							breach: 'Loja de Exemplo',
							domain: 'loja.exemplo',
							xposed_date: '2021',
							xposed_data: 'Email addresses;Passwords;Names',
							password_risk: 'easytocrack',
						},
						{
							breach: 'Rede Social Fictícia',
							domain: 'social.exemplo',
							xposed_date: '2019',
							xposed_data: 'Email addresses;Phone numbers',
							password_risk: 'unknown',
						},
					],
				},
			});

type SoTela =
	| 'estado'
	| 'salvarConfig'
	| 'restaurarConfig'
	| 'abrirPasta'
	| 'mostrarNoExplorador'
	| 'reabrirComoAdministrador'
	| 'registrarErroDaTela'
	| 'estadoVigia'
	| 'pausarVigia'
	| 'verificarAgora'
	| 'gerarRelatorio'
	| 'versaoNova'
	| 'abrirVersaoNova'
	// Senhas e temperaturas usam o código de verdade, com uma pasta à parte e um notebook de mentira.
	| 'estadoCofre'
	| 'criarSenhaMestra'
	| 'confirmarSenhaMestra'
	| 'abrirCofre'
	| 'trancarCofre'
	| 'trocarSenhaMestra'
	| 'esqueciSenhaMestra'
	| 'recuperarCofreAntigo'
	| 'apagarCofreAntigo'
	| 'senhas'
	| 'verSenha'
	| 'copiarSenha'
	| 'salvarSenha'
	| 'excluirSenha'
	| 'verCodigos'
	| 'salvarCodigos'
	| 'riscarCodigo'
	| 'copiarCodigo'
	| 'gerarSenha'
	| 'salvarCopiaCofre'
	| 'copiaAutomatica'
	| 'ligarCopiaAutomatica'
	| 'desligarCopiaAutomatica'
	| 'usarCopiaCofre'
	| 'juntarCopiaCofre'
	| 'senhasNaTela'
	| 'importarSenhas'
	| 'apagarImportado'
	| 'conferirSenhas'
	| 'conferirSenhaSolta'
	| 'emailsVigiados'
	| 'conferirEmail'
	| 'esquecerEmail'
	| 'destino'
	| 'erros'
	| 'limparErros'
	| 'logBruto'
	| 'sair'
	| 'estadoTermico'
	| 'historicoTermico'
	| 'ajustarTermica'
	| 'pararTermica'
	| 'testarVentoinha'
	| 'iniciarEstresse'
	| 'pararEstresse';

export function criarDemonstracao(avisar: (texto: string) => void): Omit<Api, SoTela> {
	const espera = async <T>(valor: T, texto = 'Lendo'): Promise<T> => {
		avisar(texto);
		await new Promise((ok) => setTimeout(ok, 300));
		return valor;
	};
	let backups: Backup[] = [
		{
			id: '20261220-101500-a1b2c3',
			tipo: 'arquivos',
			titulo: 'Limpeza de 4 itens',
			criadoEm: ha(2),
			venceEm: ha(-28),
			bytes: 6.4 * GB,
			porDisco: { 'C:': 6.4 * GB },
			itens: 212,
			semProva: 1,
			restauravel: true,
		},
		{
			id: '20261210-090000-d4e5f6',
			tipo: 'extensoes',
			titulo: '3 extensões do VS Code',
			criadoEm: ha(12),
			venceEm: ha(-18),
			bytes: 0,
			porDisco: {},
			itens: 3,
			semProva: 0,
			restauravel: true,
		},
		{
			id: '20261101-080000-0a9b8c',
			tipo: 'programas',
			titulo: 'Editor antigo',
			criadoEm: ha(51),
			venceEm: ha(21),
			bytes: 0,
			porDisco: {},
			itens: 1,
			semProva: 0,
			restauravel: false,
		},
	];
	const feito = (ids: string[], bytes = 0): Promise<Resultado> =>
		espera({ feitos: ids.length, bytes, avisos: [], backupId: backups[0]?.id ?? null }, 'Guardando no backup');
	let fila: ItemFila[] = [];
	let excecoes: Excecao[] = [
		{
			caminho: 'C:\\Users\\Ana\\AppData\\Roaming\\svchost32.exe',
			codigo: 'c'.repeat(64),
			motivos: ['Tem nome de programa do Windows, mas está em outra pasta'],
			quando: ha(1),
			nota: '',
			situacao: 'intrusa',
			aberto: true,
		},
	];
	let usb: AparelhoUsb[] = USB_DE_EXEMPLO();
	const estadoUsb = async (): Promise<AnaliseUsb> => ({
		itens: usb,
		historico: usb.map((u) => ({ quando: u.ultima, id: u.id, nome: u.apelido || u.nome })),
		podeTravar: true,
	});
	const mudarUsb = (id: string, m: Partial<AparelhoUsb>) => {
		usb = usb.map((u) => (u.id === id ? { ...u, ...m } : u));
		return estadoUsb();
	};
	let aceitos: EspiaoAceito[] = [];
	const cortados = new Map<string, string>();
	const desativados = new Set(['i1']);
	const apagadas = new Set<string>();
	let bloqueados: Bloqueado[] = [
		{
			ip: '203.0.113.40',
			motivo: 'Um mesmo endereço abriu conexões demais',
			sozinho: true,
			desde: Date.now() - 20 * 60_000,
			ate: Date.now() + 40 * 60_000,
			liberadoEm: null,
			vezes: 2,
			confiavel: false,
		},
		{
			ip: '198.51.100.7',
			motivo: 'Bloqueado por você',
			sozinho: false,
			desde: ha(4),
			ate: null,
			liberadoEm: ha(3),
			vezes: 1,
			confiavel: false,
		},
	];
	const evento = (
		id: string,
		minutos: number,
		e: Pick<Evento, 'tipo' | 'gravidade' | 'titulo' | 'detalhe' | 'aba' | 'alvo'>,
		lida = false,
	): Evento => ({
		id,
		quando: Date.now() - minutos * 60_000,
		lida,
		...e,
	});
	let eventos: Evento[] = [
		evento('e0', 12, {
			tipo: 'arquivo',
			gravidade: 'perigo',
			titulo: 'Confira antes de abrir: boleto.pdf.exe',
			detalhe: 'É um programa disfarçado de documento, foto ou vídeo',
			aba: 'ameacas',
			alvo: 'boleto.pdf.exe',
		}),
		evento('e1', 34, {
			tipo: 'espiao',
			gravidade: 'atencao',
			titulo: 'Controle remoto: AnyDesk',
			detalhe: 'Deixa alguém ver e usar este PC de longe.',
			aba: 'seguranca',
			alvo: 'AnyDesk',
		}),
		evento('e2', 70, {
			tipo: 'rede',
			gravidade: 'atencao',
			titulo: 'Internet instável',
			detalhe: 'Está perdendo 20% dos pacotes depois do roteador.',
			aba: 'rede',
			alvo: '',
		}),
		evento(
			'e3',
			1440,
			{
				tipo: 'programa',
				gravidade: 'atencao',
				titulo: 'Programa novo: Editor de Vídeo Pro',
				detalhe: 'Se não foi você que instalou, confira na aba Ameaças.',
				aba: 'programas',
				alvo: 'Editor de Vídeo Pro',
			},
			true,
		),
	];
	const limpeza = [
		[
			'sistema',
			'Cache de shaders da placa de vídeo',
			'Os jogos recriam. A primeira abertura depois da limpeza fica mais lenta.',
			`${C}Local\\NVIDIA\\DXCache`,
			18.2 * GB,
			'seguro',
			null,
		],
		[
			'sistema',
			'Seus arquivos temporários',
			'Restos de instalações e programas. Os recentes ficam.',
			`${C}Local\\Temp`,
			7.3 * GB,
			'seguro',
			null,
		],
		[
			'sistema',
			'Temporários do Windows',
			'O mesmo, na pasta do sistema. Os recentes ficam.',
			'C:\\Windows\\Temp',
			340 * MB,
			'seguro',
			'Precisa abrir como administrador',
		],
		[
			'navegadores',
			'Google Chrome',
			'Cópias de páginas e imagens. Senhas, favoritos, histórico e logins não são tocados.',
			`${C}Local\\Google\\Chrome\\User Data\\Default\\Cache`,
			1.9 * GB,
			'seguro',
			'Feche o Google Chrome para limpar',
		],
		[
			'navegadores',
			'Microsoft Edge',
			'Cópias de páginas e imagens. Senhas, favoritos, histórico e logins não são tocados.',
			`${C}Local\\Microsoft\\Edge\\User Data\\Default\\Cache`,
			620 * MB,
			'seguro',
			null,
		],
		[
			'programacao',
			'Cache do npm',
			'O npm baixa de novo quando você instalar pacotes.',
			`${C}Local\\npm-cache\\_cacache`,
			6.1 * GB,
			'seguro',
			null,
		],
		[
			'programacao',
			'Cache do pip',
			'O Python baixa de novo quando você instalar pacotes.',
			`${C}Local\\pip\\cache`,
			4.8 * GB,
			'seguro',
			null,
		],
		[
			'aplicativos',
			'Cache do Discord',
			'O programa baixa de novo o que precisar.',
			`${C}Roaming\\discord\\Cache`,
			430 * MB,
			'seguro',
			null,
		],
		[
			'restos',
			'JogoAntigo',
			'Não achei um programa instalado com este nome. Pode ter save de jogo ou configuração.',
			`${C}LocalLow\\JogoAntigo`,
			2.2 * GB,
			'atencao',
			null,
		],
		['vazias', 'EditorVelho', 'Não tem nenhum arquivo dentro.', `${C}Roaming\\EditorVelho`, 0, 'seguro', null],
	] as const;
	const programas = [
		['Jogo de Corrida', 'Estúdio Exemplo', 42 * GB, 240, 'seguro', 'Sem uso há 240 dias'],
		['Editor de Vídeo Pro', 'Exemplo Software', 3.1 * GB, 12, 'seguro', ''],
		['Acesso Remoto (AnyDesk)', 'AnyDesk Software GmbH', 2 * MB, 25, 'atencao', 'Dá acesso remoto ao PC. Mantenha só se usa'],
		['Git', 'The Git Development Community', 342 * MB, 1, 'seguro', ''],
		['Leitor de PDF', 'Exemplo Software', 980 * MB, null, 'seguro', ''],
		[
			'Microsoft Visual C++ 2015-2022 Redistributable (x64)',
			'Microsoft Corporation',
			21 * MB,
			null,
			'protegido',
			'Outros programas e jogos dependem dele',
		],
	] as const;
	const extensoes = [
		['ms-vscode.cpptools', 'C/C++', 'C/C++ IntelliSense, debugging, and code browsing.', 264, 'manter', 'Suporte a C e C++'],
		['visualstudioexptteam.vscodeintellicode', 'IntelliCode', 'AI-assisted development', 65, 'remover', 'Abandonada pela Microsoft'],
		['exemplo.ferramenta', 'Ferramenta de exemplo', 'Uma extensão que o app não conhece.', 12, 'avaliar', ''],
		['esbenp.prettier-vscode', 'Prettier - Code formatter', 'Code formatter using prettier', 9, 'manter', 'Formata o código ao salvar'],
		['dracula-theme.theme-dracula', 'Dracula Theme Official', 'A dark theme', 1, 'opcional', 'Tema de cores'],
	] as const;

	const medida = (minutos: number): MedidaRede => {
		const ruim = minutos > 60 && minutos < 80;
		const ms = 14 + ((minutos * 7) % 9);
		return {
			quando: Date.now() - minutos * 60_000,
			roteador: { ms: 2, perda: 0, oscilacao: 1 },
			internet: { ms: ruim ? 96 : ms, perda: ruim ? 20 : 0, oscilacao: ruim ? 48 : 3 },
			dnsMs: 21,
			situacao: ruim ? 'provedor' : 'boa',
			texto: ruim ? 'Está perdendo 20% dos pacotes depois do roteador.' : 'Conexão estável.',
		};
	};

	return {
		analisarAmeacas: () =>
			espera({
				antivirus: [{ nome: 'Windows Defender', ligado: true, atualizado: true }],
				verificados: 412,
				itens: [
					{
						id: 't0',
						nome: 'boleto.pdf.exe',
						caminho: 'C:\\Users\\Ana\\Downloads\\boleto.pdf.exe',
						nivel: 'alto',
						motivos: ['É um programa disfarçado de documento, foto ou vídeo', 'Não tem assinatura digital', 'Foi baixado há pouco tempo'],
						onde: ['recente'],
						bytes: 2 * MB,
						aberto: false,
						bloqueio: null,
					},
					{
						id: 't1',
						nome: 'instalador-jogo.exe',
						caminho: 'C:\\Users\\Ana\\Downloads\\instalador-jogo.exe',
						nivel: 'medio',
						motivos: ['Não tem assinatura digital', 'Foi baixado há pouco tempo'],
						onde: ['recente'],
						bytes: 48 * MB,
						aberto: false,
						bloqueio: null,
					},
				],
				sistema: [
					{
						nome: 'Inicialização segura (Secure Boot)',
						situacao: 'ok',
						valor: 'Ligada',
						explicacao: 'Impede que um rootkit carregue antes do Windows. Liga na BIOS.',
					},
					{
						nome: 'Modo de teste de drivers',
						situacao: 'ok',
						valor: 'Desligado',
						explicacao: 'Ligado, o Windows aceita drivers sem assinatura.',
					},
				],
			}),
		isolar: (ids) => feito(ids, 2 * MB),
		confiarEmArquivos: (ids, nota) => {
			const novas = ids.map((id) => ({
				caminho: id === 't0' ? 'C:\\Users\\Ana\\Downloads\\boleto.pdf.exe' : 'C:\\Users\\Ana\\Downloads\\instalador-jogo.exe',
				codigo: 'b'.repeat(64),
				motivos: ['Não tem assinatura digital'],
				quando: Date.now(),
				nota,
			}));
			excecoes = [...excecoes, ...novas];
			return feito(ids);
		},
		excecoes: async () => excecoes,
		tirarExcecao: async (caminho) => void (excecoes = excecoes.filter((e) => e.caminho !== caminho)),
		confirmarExcecao: async (caminho) => {
			excecoes = excecoes.map(({ situacao, aberto: _, ...e }) => (e.caminho === caminho || !situacao ? e : { ...e, situacao }));
		},
		analisarNavegadores: () => espera({ navegadores: ['Opera GX', 'Microsoft Edge'], itens: EXTENSOES_DO_NAVEGADOR }),
		verExtensaoNaLoja: async () => {},
		abrirNoWindows: async () => {},
		analisarUsb: () => estadoUsb(),
		permitirUsb: (id) => mudarUsb(id, { situacao: 'confiavel', travado: false }),
		recusarUsb: (id) => mudarUsb(id, { situacao: 'recusado' }),
		apelidarUsb: (id, apelido) => mudarUsb(id, { apelido: apelido.slice(0, 60) }),
		esquecerUsb: (id) => {
			usb = usb.filter((u) => u.id !== id);
			return estadoUsb();
		},
		analisarPrivacidade: () =>
			espera({
				completo: true,
				aceitos,
				usos: [
					{ sensor: 'microfone', programa: 'Discord', caminho: `${C}Local\\Discord\\Discord.exe`, emUso: true, ultimo: null },
					{
						sensor: 'camera',
						programa: 'chrome',
						caminho: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
						emUso: false,
						ultimo: ha(3),
					},
				],
				itens: [
					{
						id: 'controle:anydesk',
						tipo: 'controle',
						nivel: 'atencao',
						nome: 'AnyDesk',
						caminho: 'C:\\Program Files (x86)\\AnyDesk\\AnyDesk.exe',
						aberto: true,
						certeza: 'conhecido' as const,
						assinante: 'AnyDesk Software GmbH',
						texto:
							'Não é vírus: é um programa de acesso remoto. Aparece aqui porque golpistas também usam. Se foi você que instalou, marque como conhecido. Se não foi, tire agora.',
					},
					{
						id: 'teclado:atalhos',
						tipo: 'teclado' as const,
						nivel: 'atencao' as const,
						nome: 'atalhos',
						caminho: 'C:\\Users\\Ana\\Downloads\\atalhos.exe',
						aberto: true,
						certeza: 'suspeita' as const,
						assinante: '',
						texto:
							'Está aberto sem mostrar janela, não tem assinatura válida e sabe ler o teclado (GetAsyncKeyState). Programas de atalhos e de jogos caseiros também são assim.',
					},
				].filter((i) => !aceitos.some((a) => a.id === i.id)) as Espiao[],
			}),
		aceitarEspiao: async (id, nota) => {
			const nome = id === 'controle:anydesk' ? 'AnyDesk' : 'atalhos';
			aceitos = [...aceitos, { id, nome, caminho: '', assinante: '', certeza: 'conhecido', codigo: '', nota, quando: Date.now() }];
		},
		tirarEspiaoAceito: async (id) => void (aceitos = aceitos.filter((a) => a.id !== id)),
		pesquisarEspiao: async () => {},
		comecarIsca: async () => 'kfmpqrtsnxvhdw',
		conferirIsca: () => espera({ achados: [], lidos: 184, terminou: true }, 'Procurando a palavra'),
		abrirPrivacidade: async () => {},
		bloqueados: async () => bloqueados,
		identificarOrigens: () => espera(ORIGENS_DE_EXEMPLO),
		liberarIp: (ip, confiar) => {
			bloqueados = bloqueados.map((b) => (b.ip === ip ? { ...b, liberadoEm: Date.now(), confiavel: confiar } : b));
			return feito([ip]);
		},
		esquecerBloqueado: async (ip) => void (bloqueados = bloqueados.filter((b) => b.ip !== ip)),
		mudarPerfil: (perfil) => feito([perfil]),
		abrirFirewallWindows: async () => {},
		verificarComAntivirus: () => espera('O Microsoft Defender terminou a verificação rápida e não achou ameaças.'),
		abrirFerramentaMicrosoft: async () => {},
		consultarArquivo: async () => {},
		analisarFirewall: () =>
			espera({
				perfis: ['Domain', 'Private', 'Public'].map((nome) => ({ nome, ligado: true, registra: true })),
				outros: [],
				doWindows: 318,
				bloqueios: lerBloqueios(LOG_DE_EXEMPLO),
				regras: [
					{
						id: 'f0',
						nome: 'Jogo removido',
						programa: 'D:\\Jogos\\removido\\jogo.exe',
						entrada: true,
						permite: true,
						ativa: true,
						portas: 'Todas',
						protocolo: 'TCP',
						publica: false,
						doApp: false,
						motivos: ['O programa não existe mais'],
					},
					{
						id: 'f1',
						nome: 'Servidor local',
						programa: 'C:\\Program Files\\nodejs\\node.exe',
						entrada: true,
						permite: true,
						ativa: true,
						portas: 'Todas',
						protocolo: 'TCP',
						publica: true,
						doApp: false,
						motivos: ['Aceita conexões até em redes públicas, como Wi-Fi de rua'],
					},
					{
						id: 'f2',
						nome: 'PC Cleaner: IP 203.0.113.40 bloqueado',
						programa: '',
						entrada: true,
						permite: false,
						ativa: true,
						portas: 'Todas',
						protocolo: 'TCP',
						publica: false,
						doApp: true,
						motivos: [],
					},
					{
						id: 'f3',
						nome: 'Steam',
						programa: 'C:\\Program Files (x86)\\Steam\\steam.exe',
						entrada: true,
						permite: true,
						ativa: true,
						portas: 'Todas',
						protocolo: 'TCP',
						publica: false,
						doApp: false,
						motivos: [],
					},
				].filter((x) => !apagadas.has(x.id)),
			}),
		mudarRegras: (ids, acao) => {
			if (acao === 'apagar') for (const id of ids) apagadas.add(id);
			return feito(ids);
		},
		registrarBloqueios: () => feito(['x']),
		analisarRede: () =>
			espera({
				roteador: '192.168.0.1',
				adaptador: 'Wi-Fi',
				dns: ['1.1.1.1', '8.8.8.8'],
				trafego: { recebido: 1.8 * MB, enviado: 0.2 * MB, pacotes: 1650 },
				ataque: null,
				cortados: [...cortados].map(([id, programa]) => ({ id, programa, caminho: `C:\\Program Files\\${programa}\\${programa}.exe` })),
				blindado: false,
				medidas: Array.from({ length: 40 }, (_v, i) => medida((39 - i) * 5)),
				programas: [
					{
						id: 'n0',
						programa: 'chrome',
						caminho: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
						conexoes: 24,
						remotos: ['142.250.1.1', '151.101.1.1'],
						escutando: [],
						doWindows: false,
					},
					{
						id: 'n1',
						programa: 'Discord',
						caminho: 'C:\\Users\\Ana\\AppData\\Local\\Discord\\Discord.exe',
						conexoes: 6,
						remotos: ['162.159.1.1'],
						escutando: [],
						doWindows: false,
					},
					{
						id: 'n2',
						programa: 'steam',
						caminho: 'C:\\Program Files (x86)\\Steam\\steam.exe',
						conexoes: 3,
						remotos: ['155.133.1.1'],
						escutando: [27036],
						doWindows: false,
					},
				],
			}),
		medirRede: () => espera(medida(0)),
		cortarInternet: (id) => {
			cortados.set(id, { n0: 'chrome', n1: 'Discord', n2: 'steam' }[id] ?? id);
			return feito([id]);
		},
		voltarInternet: (id) => {
			cortados.delete(id);
			return feito([id]);
		},
		blindar: () => feito(['x']),
		bloquearIp: (ip) => {
			bloqueados = [
				{ ip, motivo: 'Bloqueado por você', sozinho: false, desde: Date.now(), ate: null, liberadoEm: null, vezes: 1, confiavel: false },
				...bloqueados.filter((b) => b.ip !== ip),
			];
			return feito([ip]);
		},
		consultarIp: async () => {},
		analisarAtualizacoes: () =>
			espera({
				quando: Date.now(),
				falhas: [],
				itens: [
					{
						id: 'u0',
						origem: 'windows',
						nome: 'Atualização cumulativa para Windows 11',
						atual: '',
						nova: '',
						importante: true,
						nota: 'Correção de segurança',
						automatica: false,
						fonte: 'Microsoft, pelo Windows Update',
					},
					{
						id: 'u1',
						origem: 'programa',
						nome: '7-Zip',
						atual: '23.01',
						nova: '26.02',
						importante: true,
						nota: 'Abre conteúdo de fora, então atualize logo',
						automatica: true,
						fonte: 'Catálogo winget da Microsoft, pacote Exemplo.Programa',
					},
					{
						id: 'u2',
						origem: 'suporte',
						nome: 'Python 3.8.0 (64-bit)',
						atual: '3.8.150',
						nova: 'versão 3.14',
						importante: true,
						nota: 'Não recebe mais correções de segurança desde 07/10/2024. Antes de trocar, veja se algum programa depende dela.',
						automatica: false,
						fonte: 'Datas do endoflife.date',
					},
					{
						id: 'u3',
						origem: 'programa',
						nome: 'Editor de Vídeo Pro',
						atual: '4.1',
						nova: '4.2',
						importante: false,
						nota: '',
						automatica: true,
						fonte: 'Catálogo winget da Microsoft, pacote Exemplo.Programa',
					},
				],
			}),
		atualizar: async (ids) => {
			fila = ids.map((id, i) => ({
				id,
				nome: id === 'u1' ? '7-Zip' : 'Editor de Vídeo Pro',
				de: id === 'u1' ? '23.01' : '4.1',
				para: id === 'u1' ? '26.02' : '4.2',
				estado: i === 0 ? ('instalando' as const) : ('esperando' as const),
				comecou: i === 0 ? Date.now() - 95_000 : null,
				terminou: null,
				texto: '',
				log: i === 0 ? 'Baixando https://exemplo.com/instalador.exe\nHash do instalador verificado\nIniciando a instalação' : '',
			}));
			return fila;
		},
		filaAtualizacao: async () => fila,
		pararAtualizacao: async (id) => {
			fila = fila.map((f) =>
				f.id === id ? { ...f, estado: 'parado', texto: `Parado. Continua na versão ${f.de}.`, terminou: Date.now() } : f,
			);
			const proximo = fila.find((f) => f.estado === 'esperando');
			if (proximo) Object.assign(proximo, { estado: 'baixando', comecou: Date.now() });
			return fila;
		},
		limparFila: async () => (fila = fila.filter((f) => ['esperando', 'baixando', 'instalando'].includes(f.estado))),
		origemAtualizacao: () =>
			espera({
				editor: 'Exemplo Software',
				site: 'https://exemplo.com',
				arquivo: 'https://exemplo.com/instalador.exe',
				codigo: 'a'.repeat(64),
				mesmoSite: true,
			}),
		atualizarExtensao: (ids) => feito(ids),
		atualizarExtensoes: () => feito(['x']),
		abrirWindowsUpdate: async () => {},
		eventos: async () => eventos,
		marcarEventos: async (ids, lida) => (eventos = eventos.map((e) => (ids.includes(e.id) ? { ...e, lida } : e))),
		apagarEventos: async (ids) => (eventos = eventos.filter((e) => !ids.includes(e.id))),
		discos: () =>
			espera([
				{ letra: 'C:', nome: 'Sistema', total: 462 * GB, livre: 34.8 * GB },
				{ letra: 'D:', nome: 'Jogos', total: 931 * GB, livre: 458 * GB },
			]),
		analisarLimpeza: () =>
			espera(
				limpeza.map(([grupo, nome, explicacao, caminho, bytes, risco, bloqueio], i) => ({
					id: `l${i}`,
					grupo,
					nome,
					explicacao,
					caminhos: [caminho],
					bytes,
					arquivos: bytes ? 1200 : 0,
					ultimaMudanca: ha(i * 20),
					risco,
					recriavel: grupo !== 'restos' && grupo !== 'vazias',
					bloqueio,
				})),
			),
		limpar: (ids) => feito(ids, 5 * GB),
		analisarExtensoes: () =>
			espera(
				extensoes.map(([id, nome, descricao, mb, sugestao, motivo]) => ({
					id,
					nome,
					descricao,
					versao: '1.4.0',
					bytes: mb * MB,
					atualizadaEm: ha(40),
					sugestao,
					motivo,
					seguranca:
						id === 'exemplo.ferramenta'
							? { nivel: 'avaliar' as const, motivos: ['Roda código, o autor não é verificado e só tem 812 instalações'] }
							: { nivel: 'ok' as const, motivos: [] },
					nova: id === 'ms-vscode.cpptools' ? '1.5.2' : null,
				})),
			),
		removerExtensoes: (ids) => feito(ids),
		analisarProgramas: () =>
			espera(
				programas.map(([nome, empresa, bytes, uso, risco, motivo], i) => ({
					id: `p${i}`,
					tipo: 'programa' as const,
					nome,
					versao: '2.1',
					empresa,
					instaladoEm: '2025-03-10',
					bytes,
					ultimoUso: uso === null ? null : ha(uso),
					risco,
					motivo,
				})),
			),
		desinstalar: (ids) => feito(ids),
		analisarInicializacao: () =>
			espera(
				[
					{
						id: 'i0',
						nome: 'Steam',
						caminho: 'C:\\Program Files (x86)\\Steam\\steam.exe',
						origem: 'Registro',
						existe: true,
						ativo: true,
						resto: false,
						precisaAdmin: false,
						risco: 'seguro' as const,
					},
					{
						id: 'i1',
						nome: 'AtualizadorAntigo',
						caminho: 'C:\\Program Files\\Antigo\\update.exe',
						origem: 'Registro',
						existe: false,
						ativo: false,
						resto: false,
						precisaAdmin: true,
						risco: 'seguro' as const,
					},
					{
						id: 'i2',
						nome: 'SecurityHealth',
						caminho: 'C:\\Windows\\System32\\SecurityHealthSystray.exe',
						origem: 'Registro',
						existe: true,
						ativo: true,
						resto: false,
						precisaAdmin: true,
						risco: 'protegido' as const,
					},
				]
					.filter((x) => !apagadas.has(x.id))
					.map((x) => ({ ...x, ativo: !desativados.has(x.id) })),
			),
		mudarInicializacao: (ids, ativar) => {
			for (const id of ids)
				if (ativar) desativados.delete(id);
				else desativados.add(id);
			return feito(ids);
		},
		removerInicializacao: (ids) => {
			for (const id of ids) apagadas.add(id);
			return feito(ids);
		},
		analisarRegistro: () =>
			espera([
				{ id: 'r0', tipo: 'path' as const, nome: 'C:\\Python27', alvo: 'C:\\Python27', local: 'PATH do usuário', precisaAdmin: false },
				{
					id: 'r1',
					tipo: 'firewall' as const,
					nome: 'Jogo removido',
					alvo: 'D:\\Jogos\\removido\\jogo.exe',
					local: 'Firewall do Windows',
					precisaAdmin: true,
				},
				{
					id: 'r2',
					tipo: 'desinstalador' as const,
					nome: 'Programa que já saiu',
					alvo: 'C:\\Program Files\\Saiu\\unins000.exe',
					local: 'HKLM:\\Software\\...\\Uninstall',
					precisaAdmin: true,
				},
			]),
		limparRegistro: (ids) => feito(ids),
		analisarSeguranca: () =>
			espera([
				{ nome: 'Antivírus', situacao: 'ok' as const, valor: 'Windows Defender', explicacao: 'Precisa haver um ligado e atualizado.' },
				{ nome: 'Firewall', situacao: 'ok' as const, valor: 'Ligado', explicacao: 'Bloqueia conexões que você não pediu.' },
				{
					nome: 'Atualizações do Windows',
					situacao: 'atencao' as const,
					valor: 'Windows 11 Home, última há 62 dia(s)',
					explicacao: 'Mais de 45 dias sem atualizar deixa falhas conhecidas abertas.',
				},
				{
					nome: 'Portas abertas para a rede',
					situacao: 'info' as const,
					valor: '135  svchost\n445  System\n27036  steam',
					explicacao: 'Programas esperando conexões. 135, 445 e 5040 são do próprio Windows.',
				},
			]),
		analisarDiscos: () =>
			espera([
				{
					disco: 'C:',
					semAcesso: [
						{ caminho: 'C:\\System Volume Information', motivo: 'Protegida pelo Windows' },
						{ caminho: 'C:\\Windows\\CSC', motivo: 'Protegida pelo Windows' },
						{ caminho: 'C:\\ProgramData\\Microsoft\\Windows Defender\\Scans', motivo: 'Protegida pelo Windows' },
					],
					pastas: [
						['C:\\', 427],
						['C:\\Users', 214],
						['C:\\Users\\Ana', 214],
						['C:\\Users\\Ana\\AppData', 171],
						['C:\\Users\\Ana\\VirtualBox VMs', 21],
						['C:\\Windows', 38],
						['C:\\Program Files', 62],
						['C:\\Program Files (x86)', 48],
					].map(([caminho, gb]) => ({ caminho: caminho as string, bytes: (gb as number) * GB })),
					arquivos: [
						{ id: 'a0', caminho: 'C:\\Users\\Ana\\VirtualBox VMs\\Linux\\Linux.vdi', bytes: 18.4 * GB, mudadoEm: ha(54), bloqueio: null },
						{ id: 'a1', caminho: 'C:\\Users\\Ana\\Downloads\\fedora.iso', bytes: 2.7 * GB, mudadoEm: ha(200), bloqueio: null },
						{ id: 'a2', caminho: 'C:\\pagefile.sys', bytes: 8 * GB, mudadoEm: ha(0), bloqueio: 'Arquivo do sistema' },
					],
				},
				{
					disco: 'D:',
					semAcesso: [],
					pastas: [
						['D:\\', 473],
						['D:\\Jogos', 402],
						['D:\\Videos', 71],
					].map(([caminho, gb]) => ({ caminho: caminho as string, bytes: (gb as number) * GB })),
					arquivos: [{ id: 'a3', caminho: 'D:\\Videos\\gravacao.mkv', bytes: 12 * GB, mudadoEm: ha(90), bloqueio: null }],
				},
			]),
		apagarArquivos: (ids) => feito(ids, 2.7 * GB),
		backups: () => espera(backups),
		detalharBackup: async (id) => {
			const backup = backups.find((b) => b.id === id);
			if (!backup) throw new Esperado('Este backup não existe mais');
			return {
				backup,
				total: 2,
				linhas: [
					{ origem: `${C}Local\\Temp\\instalador`, bytes: backup.bytes * 0.7, observacao: '' },
					{ origem: `${C}Local\\npm-cache\\_cacache\\content-v2`, bytes: backup.bytes * 0.3, observacao: '' },
				],
			};
		},
		restaurarBackup: async (id) => {
			backups = backups.filter((b) => b.id !== id);
			return espera({ feitos: 1, bytes: 0, avisos: [], backupId: null }, 'Devolvendo');
		},
		excluirVencidos: async () => {
			const antes = backups.length;
			backups = backups.filter((b) => b.venceEm >= Date.now());
			return espera({ feitos: antes - backups.length, bytes: 0, avisos: [], backupId: null });
		},
		excluirBackup: async (id) => {
			const bytes = backups.find((b) => b.id === id)?.bytes ?? 0;
			backups = backups.filter((b) => b.id !== id);
			return espera({ feitos: 1, bytes, avisos: [], backupId: null });
		},
		...desempenho(espera, feito),
	};
}

type Espera = <T>(valor: T, texto?: string) => Promise<T>;

function desempenho(espera: Espera, feito: (ids: string[], bytes?: number) => Promise<Resultado>) {
	let avisoVisto = false;
	const prontos = new Set(['modo-windows']);
	const mudados = new Set<string>();
	const noJogo = new Set(['gravacao', 'energia', 'servico-update']);
	const acoes = new Map<string, AcaoPrograma>([['Medal', 'fechar']]);
	let jogo: EstadoJogo = {
		ligado: false,
		ate: null,
		desde: null,
		jogo: { caminho: 'D:\\Jogos\\steamapps\\common\\Aventura Espacial\\jogo.exe', nome: 'Aventura Espacial' },
		duvida: null,
		adicionados: [],
		feito: [],
		avisos: [],
	};
	const ajustes: [string, string, string, boolean, boolean, boolean][] = [
		[
			'gravacao',
			'Desligar a gravação do Xbox em segundo plano',
			'O Xbox Game Bar pode ficar gravando a tela o tempo todo para guardar os últimos momentos. Costuma ser o que mais tira FPS.',
			false,
			false,
			false,
		],
		[
			'modo-windows',
			'Ligar o Modo de Jogo do Windows',
			'Dá prioridade ao jogo e segura as atualizações enquanto você joga.',
			false,
			false,
			false,
		],
		[
			'energia',
			'Usar o plano de energia Alto desempenho',
			'O processador não espera para acelerar. Gasta mais bateria e esquenta mais, então é melhor só durante os jogos.',
			false,
			false,
			false,
		],
		[
			'agendamento-gpu',
			'Ligar o agendamento de GPU por hardware',
			'A placa organiza a própria fila. Se um jogo travar, volte como era.',
			true,
			true,
			false,
		],
		['servico-update', 'Pausar o Windows Update', 'Evita downloads no meio do jogo. Volta sozinho depois.', true, false, true],
		[
			'notificacoes',
			'Silenciar as notificações do Windows',
			'Nenhum aviso aparece por cima do jogo. Elas voltam quando o modo jogo desliga.',
			false,
			false,
			true,
		],
		['mouse', 'Desligar a aceleração do mouse', 'Ajuda na mira, não no FPS. Leva uns dias para acostumar.', false, false, false],
		['maquina-virtual', 'Desligar a Plataforma de Máquina Virtual', 'Em alguns PCs ela tira um pouco de FPS.', true, true, false],
	];
	const programas: [string, string, number, number, number, string, string | null][] = [
		[
			'Medal',
			'C:\\Users\\Ana\\AppData\\Local\\Medal\\Medal.exe',
			9.4,
			0.9,
			7,
			'Grava a tela o tempo todo para guardar os clipes. Costuma tirar bastante FPS.',
			null,
		],
		[
			'vmmem',
			'',
			1.2,
			3.1,
			1,
			'Máquina virtual do Docker ou do WSL. Segura memória mesmo parada.',
			'O Windows não mostra qual é o arquivo dele',
		],
		[
			'Google Chrome',
			'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
			3.8,
			2.2,
			24,
			'Abas com vídeo e anúncios usam processador e placa de vídeo.',
			null,
		],
		[
			'Discord',
			'C:\\Users\\Ana\\AppData\\Local\\Discord\\Discord.exe',
			1.1,
			0.4,
			6,
			'Leve sem chamada. Em Configurações, desligue a sobreposição e a aceleração de hardware se travar.',
			null,
		],
	];
	return {
		...criarDemonstracaoExtra(espera),
		analisarGuias: () =>
			espera([
				{
					id: 'g0',
					nome: 'Dados do Docker',
					bytes: 24.2 * GB,
					caminho: `${C}Local\\Docker\\wsl\\disk\\docker_data.vhdx`,
					explicacao: 'Imagens, containers, volumes e cache de build. O arquivo cresce sozinho, mas não encolhe quando você apaga imagens.',
					passos: [
						'Para apagar só o que não usa, rode o comando abaixo. Ele não mexe nos volumes, onde ficam os bancos de dados.',
						'Para zerar tudo e recuperar o espaço, abra o Docker Desktop, clique em ? ou nos três pontinhos do rodapé, depois em Troubleshoot e Clean / Purge data.',
						'O segundo caminho apaga também os volumes, e não tem volta.',
					],
					comando: 'docker system prune -a',
				},
				{
					id: 'g1',
					nome: 'torch no Python311',
					bytes: 4.1 * GB,
					caminho: `${C}Local\\Programs\\Python\\Python311\\Lib\\site-packages\\torch`,
					explicacao: 'Pacote grande do Python. Projetos que usam ele param até você instalar de novo.',
					passos: ['Rode o comando abaixo. O Python continua instalado.', 'Para voltar, use pip install com o mesmo nome.'],
					comando: 'python -m pip uninstall torch',
				},
			]),
		analisarOtimizacao: () =>
			espera({
				energia: mudados.has('energia')
					? { atual: 'Alto desempenho', deslizante: '', naTomada: true, recomendado: null, texto: 'É o melhor para FPS.', mudar: false }
					: {
							atual: 'Equilibrado',
							deslizante: '',
							naTomada: true,
							recomendado: 'Alto desempenho',
							texto:
								'Para jogar, prefira Alto desempenho: o processador não espera para acelerar, e os FPS mínimos melhoram. Use na tomada. Para o resto do dia, o plano de agora esquenta menos.',
							mudar: true,
						},
				ajustes: ajustes.map(([id, nome, explicacao, precisaAdmin, reiniciar, soNoJogo]) => ({
					id,
					nome,
					explicacao,
					precisaAdmin,
					reiniciar,
					soNoJogo,
					podeNoJogo: !reiniciar,
					pronto: prontos.has(id) || mudados.has(id),
					mudado: mudados.has(id),
					noJogo: noJogo.has(id),
					ganhoPequeno: id === 'mouse' || id === 'maquina-virtual',
					alerta: id === 'maquina-virtual' ? 'O Docker ou o WSL está neste PC. Eles param de funcionar até você voltar como era.' : '',
				})),
				programas: programas.map(([nome, caminho, cpu, gb, processos, dica, bloqueio]) => ({
					id: nome,
					nome,
					caminho,
					cpu,
					memoria: gb * GB,
					processos,
					dica,
					bloqueio,
					noJogo: acoes.get(nome) ?? null,
					aberto: true,
				})),
				estabilidade: [
					{
						nome: 'Sobreposição ligada: Medal',
						texto: 'Desenhar por cima do jogo pode tirar FPS e causar travadas. Medal: grava o tempo todo para guardar os clipes.',
						tom: 'atencao' as const,
					},
				],
				dicas: [
					{
						nome: 'A tela está em 60 Hz e aceita 144 Hz',
						texto: 'Mude em Configurações, Sistema, Tela, Configurações de vídeo avançadas. É a melhoria mais fácil de notar.',
						tom: 'atencao' as const,
					},
					{
						nome: 'Jogue com o notebook na tomada',
						texto: 'Na bateria, a placa de vídeo e o processador trabalham bem abaixo do que podem.',
						tom: 'info' as const,
					},
				],
			}),
		mudarAjuste: (id: string, acao: 'aplicar' | 'voltar') => {
			if (acao === 'aplicar') mudados.add(id);
			else mudados.delete(id);
			return feito([id]);
		},
		ajusteNoJogo: async (id: string, ligar: boolean) => void (ligar ? noJogo.add(id) : noJogo.delete(id)),
		programaNoJogo: async (id: string, acao: AcaoPrograma | null) => void (acao ? acoes.set(id, acao) : acoes.delete(id)),
		fecharProgramas: (ids: string[]) => feito(ids, 0.9 * GB),
		estadoJogo: async () => jogo,
		ligarModoJogo: async (minutos: number) =>
			(jogo = {
				...jogo,
				ligado: true,
				desde: Date.now(),
				ate: minutos ? Date.now() + minutos * 60_000 : null,
				feito: ['Desligar a gravação do Xbox em segundo plano', 'Usar o plano de energia Alto desempenho', 'Medal fechado'],
				avisos: ['Pausar o Windows Update: precisa do app aberto como administrador'],
			}),
		desligarModoJogo: async () => (jogo = { ...jogo, ligado: false, desde: null, ate: null, feito: [], avisos: [] }),
		marcarComoJogo: async () => jogo,
		esquecerJogo: async () => jogo,
		analisarDrivers: () =>
			espera({
				drivers: [
					{
						nome: 'NVIDIA GeForce RTX 3060 Laptop GPU',
						tipo: 'Placa de vídeo',
						fabricante: 'NVIDIA',
						versao: '551.23',
						data: '2026-06-10',
						site: 'nvidia' as const,
						nota: 'Tem 6 meses. Vale ver se há um novo.',
					},
					{
						nome: 'Intel(R) Wi-Fi 6 AX201',
						tipo: 'Rede',
						fabricante: 'Intel',
						versao: '23.60.1.2',
						data: '2026-03-02',
						site: 'intel' as const,
						nota: '',
					},
					{
						nome: 'Realtek High Definition Audio',
						tipo: 'Som',
						fabricante: 'Realtek',
						versao: '6.0.9',
						data: '2025-02-11',
						site: 'realtek' as const,
						nota: '',
					},
				],
				problemas: [{ nome: 'Leitor de cartão', codigo: 28, texto: 'O driver não está instalado.' }],
				avisoPlaca: avisoVisto
					? null
					: { marca: 'nvidia' as const, placa: 'NVIDIA GeForce RTX 3060 Laptop GPU', app: 'NVIDIA App', versao: '551.23', meses: 6 },
				novos: ['Intel Corporation - Bluetooth - 23.70.0.3'],
				componentes: [
					{
						id: 'directx',
						nome: 'DirectX antigo (2010)',
						explicacao: 'Jogos de 2005 a 2012 pedem essas peças. Não troca o DirectX 12 do Windows.',
						faltando: ['d3dx9_43.dll', 'xinput1_3.dll'],
					},
				],
				reclamacoes: [{ programa: 'jogo_antigo.exe', dll: 'd3dx9_43.dll', quando: ha(3) }],
				falhas: [],
			}),
		responderAvisoPlaca: async (r: string) => void (avisoVisto = r !== 'voltar'),
		instalarComponentes: (ids: string[]) => feito(ids),
		verificarWindows: () => espera('Nenhum arquivo do Windows está faltando ou estragado.', 'Conferindo os arquivos do Windows'),
		abrirSiteOficial: async () => {},
		abrirFonte: async () => {},
		analisarProblemas: () =>
			espera(
				problemasDoPc(
					{
						pc: { fabricante: 'GIGABYTE', modelo: 'G5 KC', notebook: true },
						placaMae: { fabricante: 'GIGABYTE', modelo: 'G5 KC', versao: '' },
						bios: { fabricante: 'INSYDE', versao: 'FB06', data: '2021-08-12' },
						windows: { nome: 'Windows 11 Home', versao: '25H2', arquitetura: '64 bits' },
						processadores: [
							{
								nome: 'Intel(R) Core(TM) i5-10500H CPU @ 2.50GHz',
								fabricante: 'GenuineIntel',
								nucleos: 6,
								threads: 12,
								mhz: 2496,
								soquete: '',
								l2: 0,
								l3: 0,
								descricao: '',
							},
						],
						pentes: [],
						encaixes: 2,
						videos: ['NVIDIA GeForce RTX 3060 Laptop GPU', 'Intel(R) UHD Graphics'].map((nome) => ({
							nome,
							fabricante: '',
							versao: '',
							data: null,
							memoria: 0,
						})),
						telas: [],
						discos: [],
						redes: [],
						sons: [],
						bateria: { saude: 71 },
						isolamento: false,
					},
					{ secureBoot: true, certificados: 'NotStarted', ultimaAtualizacao: Date.now(), drivers: [], clevo: true },
				),
			),
		analisarHardware: () =>
			espera({
				grupos: [
					{
						nome: 'Computador',
						itens: [
							['Fabricante', 'Exemplo'],
							['Modelo', 'Notebook X15'],
							['Windows', 'Windows 11 Home'],
							['Versão', '25H2 (26200.4351)'],
						] as [string, string][],
					},
					{
						nome: 'Processador',
						itens: [
							['Nome', 'Intel Core i7-12700H'],
							['Núcleos', '14 núcleos, 20 threads'],
							['Clock base', '2,30 GHz'],
							['Cache L3', '24 MB'],
						] as [string, string][],
					},
					{
						nome: 'Placa de vídeo',
						itens: [
							['Nome', 'NVIDIA GeForce RTX 3060 Laptop GPU'],
							['Fabricante', 'NVIDIA'],
							['Memória', '6 GB'],
							['Driver', '551.23'],
						] as [string, string][],
					},
					{
						nome: 'Memória RAM',
						itens: [
							['Total', '16 GB'],
							['Encaixes', '2 de 2 em uso'],
							['Slot 1', '8 GB, DDR4, 3200 MT/s, Kingston'],
							['Slot 2', '8 GB, DDR4, 3200 MT/s, Kingston'],
						] as [string, string][],
					},
					{
						nome: 'Tela',
						itens: [
							['Resolução', '1920 x 1080'],
							['Taxa de atualização', '60 Hz (aceita 144 Hz)'],
						] as [string, string][],
					},
				],
			}),
	} satisfies Partial<Api>;
}
