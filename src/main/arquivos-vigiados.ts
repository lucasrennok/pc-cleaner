import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AnaliseIntegridade, Antivirus, Api, ArquivoVigiado, NovoEvento, Resultado } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import type { Assinatura } from './espioes.ts';
import { codigoDoArquivo } from './excecoes.ts';
import { guardadoCifrado, objeto } from './guardar.ts';
import { Esperado, registrarErro, textoDoErro } from './log.ts';

// Monitoramento de integridade. Na primeira vez o app anota o código SHA-256 de cada arquivo; depois, compara.
// Nos do sistema, quem decide se uma mudança é normal é a assinatura digital: o Windows Update troca o arquivo, mas o
// novo também vem assinado. Nos que quase nunca mudam, quem decide é a pessoa.
// Um rootkit já ativo no núcleo pode mentir para qualquer programa que rode dentro do Windows. Por isso a tela também
// ensina a verificação do antivírus feita antes de o Windows abrir.

const DIA = 86_400_000;
const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const chaveDe = (c: string) => c.toLowerCase();
const idDe = (c: string) =>
	createHash('sha1')
		.update(`vigiado\0${chaveDe(c)}`)
		.digest('hex')
		.slice(0, 16);
const DA_MICROSOFT = /^microsoft (windows|corporation)/i;

/** O coração do Windows. Todos precisam ser assinados pela Microsoft. */
const NUCLEO: Record<string, string> = {
	'ntoskrnl.exe': 'Núcleo do Windows',
	'hal.dll': 'Liga o núcleo às peças do PC',
	'ci.dll': 'Confere a assinatura dos drivers',
	'winload.efi': 'Carrega o Windows ao ligar o PC',
	'winload.exe': 'Carrega o Windows ao ligar o PC',
	'smss.exe': 'Primeiro programa que abre',
	'csrss.exe': 'Base de todos os programas',
	'wininit.exe': 'Inicia os serviços do Windows',
	'winlogon.exe': 'Tela de entrada',
	'logonui.exe': 'Tela de entrada',
	'userinit.exe': 'Abre a área de trabalho',
	'services.exe': 'Controla os serviços',
	'lsass.exe': 'Confere a sua senha do Windows',
	'svchost.exe': 'Roda os serviços do Windows',
	'ntdll.dll': 'Usada por todos os programas',
	'kernel32.dll': 'Usada por todos os programas',
	'kernelbase.dll': 'Usada por todos os programas',
	'user32.dll': 'Janelas, teclado e mouse',
	'win32k.sys': 'Janelas, teclado e mouse',
	'win32kbase.sys': 'Janelas, teclado e mouse',
	'win32kfull.sys': 'Janelas, teclado e mouse',
	'advapi32.dll': 'Registro e permissões',
	'ws2_32.dll': 'Internet dos programas',
	'dnsapi.dll': 'Endereços dos sites',
	'crypt32.dll': 'Certificados e assinaturas',
	'wintrust.dll': 'Confere assinaturas',
	'cmd.exe': 'Prompt de comando',
	'taskmgr.exe': 'Gerenciador de Tarefas',
	'rundll32.exe': 'Roda partes do Windows',
	'consent.exe': 'Pergunta de permissão de administrador',
	// Abrem na tela de entrada, antes da senha. Trocar um deles por outro programa é um truque antigo de invasão.
	'utilman.exe': 'Acessibilidade na tela de entrada',
	'sethc.exe': 'Teclas de aderência na tela de entrada',
	'osk.exe': 'Teclado virtual na tela de entrada',
	'magnify.exe': 'Lupa na tela de entrada',
	'narrator.exe': 'Narrador na tela de entrada',
};

interface Alvo {
	caminho: string;
	grupo: ArquivoVigiado['grupo'];
	oQue: string;
	nucleo?: boolean;
	carregado?: boolean;
	/** A pessoa pediu para vigiar. */
	extra?: boolean;
}

function fixos(): Alvo[] {
	const w = pastas.windows;
	const s = (...p: string[]) => path.join(w, 'System32', ...p);
	const de = (oQue: string, ...caminhos: string[]) => caminhos.map((caminho): Alvo => ({ caminho, grupo: 'fixo', oQue }));
	return [
		...de(
			'Diz para onde cada site leva. Um vírus muda para mandar você a um site falso. O Docker e alguns programas também mexem.',
			s('drivers', 'etc', 'hosts'),
		),
		...de('Nomes de computadores da rede. Quase ninguém usa.', s('drivers', 'etc', 'lmhosts'), s('drivers', 'etc', 'networks')),
		...de('Lista de portas e protocolos. Só muda com o Windows.', s('drivers', 'etc', 'services'), s('drivers', 'etc', 'protocol')),
		...de('Configuração antiga do Windows. Ficou só por compatibilidade.', path.join(w, 'win.ini'), path.join(w, 'system.ini')),
		...de(
			'Programas que rodam ao ligar o PC ou ao entrar, definidos por quem administra. Em casa, não deveria existir.',
			s('GroupPolicy', 'Machine', 'Scripts', 'scripts.ini'),
			s('GroupPolicy', 'User', 'Scripts', 'scripts.ini'),
		),
		...de(
			'Roda sozinho toda vez que o PowerShell abre. Só deveria existir se você criou.',
			s('WindowsPowerShell', 'v1.0', 'profile.ps1'),
			s('WindowsPowerShell', 'v1.0', 'Microsoft.PowerShell_profile.ps1'),
			...(pastas.documentos
				? ['profile.ps1', 'Microsoft.PowerShell_profile.ps1'].flatMap((n) => [
						path.join(pastas.documentos, 'WindowsPowerShell', n),
						path.join(pastas.documentos, 'PowerShell', n),
					])
				: []),
		),
		...de(
			'Quem pode entrar neste PC por SSH sem senha. Uma chave a mais aqui é uma porta aberta.',
			path.join(pastas.programData, 'ssh', 'administrators_authorized_keys'),
			path.join(pastas.casa, '.ssh', 'authorized_keys'),
		),
		...de('Configuração do acesso por SSH a este PC.', path.join(pastas.programData, 'ssh', 'sshd_config')),
	];
}

interface Registro {
	caminho: string;
	codigo: string;
	situacao: string;
	dono: string;
	desde: number;
	/** A pessoa conferiu este conteúdo exato. */
	aceito: boolean;
	/** Conteúdo sobre o qual a Vigia já avisou. */
	avisado: string;
}
interface Base {
	criada: number;
	ultima: number;
	arquivos: Record<string, Registro>;
	extras: string[];
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const guarda = guardadoCifrado('arquivos-vigiados.json', (b): Base | null => {
	const o = objeto(b);
	if (!numero(o.criada)) return null;
	const arquivos: Base['arquivos'] = {};
	for (const x of Object.values(objeto(o.arquivos))) {
		const r = objeto(x);
		// Código vazio quer dizer que o arquivo não existia.
		if (!texto(r.caminho) || !/^([0-9a-f]{64})?$/.test(texto(r.codigo))) continue;
		arquivos[chaveDe(texto(r.caminho))] = {
			caminho: texto(r.caminho),
			codigo: texto(r.codigo),
			situacao: texto(r.situacao),
			dono: texto(r.dono),
			desde: numero(r.desde),
			aceito: r.aceito === true,
			avisado: texto(r.avisado),
		};
	}
	return {
		criada: numero(o.criada),
		ultima: numero(o.ultima),
		arquivos,
		extras: lista(o.extras as unknown[]).filter((e): e is string => typeof e === 'string'),
	};
});

interface Leitura {
	drivers: string[];
	assinaturas: { caminho: string; situacao: string; dono: string }[];
	secureBoot: boolean | null;
	modoDeTeste: boolean;
}

export interface FerramentasVigiados {
	/** Lê os drivers carregados e a assinatura de cada arquivo pedido. */
	ler(assinar: string[]): Promise<Leitura>;
	antivirus(): Promise<Antivirus[]>;
	abrirSite(url: string): Promise<void>;
	escolherArquivo(): Promise<string | null>;
	anotar(e: NovoEvento): void;
	avisar(texto: string): void;
	agora?: () => number;
}

/** O código do arquivo, vazio se ele não existe, ou null se não deu para ler. */
async function codigoOuNada(caminho: string): Promise<string | null> {
	try {
		return await codigoDoArquivo(caminho);
	} catch (erro) {
		return (erro as NodeJS.ErrnoException).code === 'ENOENT' ? '' : null;
	}
}

async function emGrupos<T, R>(itens: T[], porVez: number, fazer: (x: T) => Promise<R>): Promise<R[]> {
	const saida: R[] = [];
	for (let i = 0; i < itens.length; i += porVez) saida.push(...(await Promise.all(itens.slice(i, i + porVez).map(fazer))));
	return saida;
}

export const AJUDA_ANTIVIRUS = {
	defender: 'ms-settings:windowsdefender',
	kaspersky: 'https://support.kaspersky.com/krd/26',
	bitdefender: 'https://www.bitdefender.com/consumer/support/',
	eset: 'https://support.eset.com/',
} as const;

/** Como cada antivírus olha o disco sem o Windows aberto, que é quando um rootkit não consegue se esconder. */
export function antesDoWindows(antivirus: Antivirus[]): AnaliseIntegridade['antesDoWindows'] {
	const ligado = antivirus.find((a) => a.ligado && !/defender/i.test(a.nome)) ?? antivirus.find((a) => a.ligado);
	const nome = ligado?.nome ?? '';
	const salvar = 'Salve o que estiver aberto antes, porque o PC reinicia.';
	if (/kaspersky/i.test(nome))
		return {
			nome,
			agenda: false,
			passos: [
				'O Kaspersky faz essa verificação por um pendrive, o Kaspersky Rescue Disk, que liga o PC sem abrir o Windows.',
				'Baixe a imagem no site da Kaspersky, grave em um pendrive vazio e ligue o PC por ele. Deixe o pendrive fazer a verificação.',
				'Antes disso, atualize o Kaspersky e faça a Verificação Completa, que também olha a memória e a inicialização.',
			],
			ajuda: 'kaspersky',
			botao: 'Abrir a página do Rescue Disk',
		};
	if (/avast|avg/i.test(nome))
		return {
			nome,
			agenda: true,
			passos: [
				`No ${nome}, abra Proteção, Escaneamentos e escolha Escaneamento ao iniciar o Windows.`,
				'Clique em Instalar definições, se aparecer, e depois em Executar na próxima reinicialização.',
				salvar,
			],
			ajuda: null,
			botao: '',
		};
	if (/bitdefender/i.test(nome))
		return {
			nome,
			agenda: true,
			passos: [
				'No Bitdefender, abra Proteção, Antivírus e escolha Ambiente de Resgate.',
				'Ele reinicia o PC e verifica fora do Windows.',
				salvar,
			],
			ajuda: 'bitdefender',
			botao: 'Abrir a ajuda do Bitdefender',
		};
	if (/eset/i.test(nome))
		return {
			nome,
			agenda: false,
			passos: ['O ESET faz isso por um pendrive, o ESET SysRescue Live, que liga o PC sem abrir o Windows.', salvar],
			ajuda: 'eset',
			botao: 'Abrir a ajuda do ESET',
		};
	if (!nome || /defender/i.test(nome))
		return {
			nome: nome || 'Microsoft Defender',
			agenda: true,
			passos: [
				'Em Segurança do Windows, abra Proteção contra vírus e ameaças, Opções de verificação.',
				'Escolha Microsoft Defender Antivírus (verificação offline) e clique em Verificar agora.',
				`Leva cerca de 15 minutos. ${salvar}`,
				...(nome
					? []
					: ['Nenhum antivírus está ligado agora. Ligue o Defender primeiro, porque sem ele a verificação offline não funciona.']),
			],
			ajuda: 'defender',
			botao: 'Abrir Segurança do Windows',
		};
	return {
		nome,
		agenda: false,
		passos: [
			`Procure no ${nome} por verificação ao iniciar, verificação offline ou disco de resgate.`,
			'A verificação offline do Windows só funciona com o Microsoft Defender como antivírus principal.',
			salvar,
		],
		ajuda: null,
		botao: '',
	};
}

export function criarArquivosVigiados(f: FerramentasVigiados) {
	const agora = f.agora ?? Date.now;
	let ultimos = new Map<string, { alvo: Alvo; codigo: string }>();
	let emCurso: Promise<AnaliseIntegridade> | null = null;
	/** Verificar leva um minuto e grava tudo no fim. O que a pessoa aceitasse no meio se perderia, então espera a vez. */
	let fila: Promise<unknown> = Promise.resolve();
	const emFila = <T>(fazer: () => T | Promise<T>): Promise<T> => {
		const r = fila.then(fazer);
		fila = r.catch(() => {});
		return r;
	};

	function alvosDoSistema(carregados: string[]): Alvo[] {
		const s32 = path.join(pastas.windows, 'System32');
		const pastaDrivers = path.join(s32, 'drivers');
		const vivos = new Set(carregados.map(chaveDe));
		const alvos = new Map<string, Alvo>();
		const por = (a: Alvo) => void (alvos.has(chaveDe(a.caminho)) || alvos.set(chaveDe(a.caminho), a));
		for (const [nome, oQue] of Object.entries(NUCLEO))
			por({ caminho: path.join(s32, nome), grupo: 'sistema', oQue, nucleo: true, carregado: true });
		por({
			caminho: path.join(pastas.windows, 'explorer.exe'),
			grupo: 'sistema',
			oQue: 'Área de trabalho e pastas',
			nucleo: true,
			carregado: true,
		});
		let nomes: string[] = [];
		try {
			nomes = fs.readdirSync(pastaDrivers).filter((n) => /\.sys$/i.test(n));
		} catch (erro) {
			registrarErro('listar drivers', erro);
		}
		for (const caminho of [...nomes.map((n) => path.join(pastaDrivers, n)), ...carregados])
			por({
				caminho,
				grupo: 'sistema',
				oQue: vivos.has(chaveDe(caminho)) ? 'Driver em uso' : 'Driver parado',
				carregado: vivos.has(chaveDe(caminho)),
			});
		return [...alvos.values()];
	}

	/** `completo` confere a assinatura de todos. A Vigia confere só a do que mudou, que é bem mais rápido. */
	async function verificar(completo: boolean): Promise<{ analise: AnaliseIntegridade; base: Base }> {
		f.avisar('Lendo os arquivos do sistema');
		const antiga = guarda.ler();
		const primeira = !antiga;
		const base: Base = antiga ?? { criada: agora(), ultima: 0, arquivos: {}, extras: [] };
		const { drivers, secureBoot, modoDeTeste } = await f.ler([]);
		const alvos = [
			...alvosDoSistema(lista(drivers)),
			...fixos(),
			...base.extras.map((caminho): Alvo => ({ caminho, grupo: 'fixo', oQue: 'Você pediu para vigiar.', extra: true })),
		];
		const lidos = await emGrupos(alvos, 8, async (alvo) => ({ alvo, codigo: await codigoOuNada(alvo.caminho) }));
		ultimos = new Map(lidos.flatMap((l) => (l.codigo === null ? [] : [[idDe(l.alvo.caminho), { alvo: l.alvo, codigo: l.codigo }]])));

		const assinavel = (c: string) => /\.(exe|dll|sys|efi|scr|ocx|msi|ps1)$/i.test(c);
		const assinar = lidos.filter(({ alvo, codigo }) => {
			if (!codigo || !assinavel(alvo.caminho)) return false;
			const antes = base.arquivos[chaveDe(alvo.caminho)];
			return completo || antes?.codigo !== codigo || !antes.situacao;
		});
		const donos = new Map<string, Assinatura>();
		for (let i = 0; i < assinar.length; i += 150) {
			f.avisar(`Conferindo assinaturas: ${i} de ${assinar.length}`);
			for (const a of lista((await f.ler(assinar.slice(i, i + 150).map((x) => x.alvo.caminho))).assinaturas))
				donos.set(chaveDe(a.caminho), { situacao: a.situacao, dono: a.dono });
		}

		const itens: ArquivoVigiado[] = [];
		const vistos = new Set<string>();
		for (const { alvo, codigo } of lidos) {
			const k = chaveDe(alvo.caminho);
			vistos.add(k);
			const antes = base.arquivos[k];
			// Sem permissão para ler não é sinal de nada, e o que estava anotado continua valendo.
			if (codigo === null) continue;
			const a = donos.get(k) ?? (antes?.codigo === codigo ? { situacao: antes.situacao, dono: antes.dono } : { situacao: '', dono: '' });
			const item = avaliar(alvo, codigo, a, antes, primeira);
			if (!item) {
				if (codigo === '' && alvo.grupo === 'fixo' && !antes) base.arquivos[k] = novoRegistro(alvo.caminho, '', a);
				continue;
			}
			itens.push(item);
			const mudou = antes?.codigo !== codigo;
			// O que precisa ser conferido só entra na base quando a pessoa disser que conhece.
			if (!antes && (primeira || item.nivel === 'ok' || item.nivel === 'info')) base.arquivos[k] = novoRegistro(alvo.caminho, codigo, a);
			else if (antes && (item.nivel === 'ok' || item.nivel === 'info')) {
				if (codigo === '') delete base.arquivos[k];
				else base.arquivos[k] = mudou ? novoRegistro(alvo.caminho, codigo, a) : { ...antes, ...a };
			}
		}
		// Um driver que saiu do PC não faz falta na base.
		for (const [k, r] of Object.entries(base.arquivos))
			if (!vistos.has(k)) {
				delete base.arquivos[k];
				if (r.codigo) itens.push(saiu(r));
			}
		const anterior = base.ultima || null;
		base.ultima = agora();
		guarda.gravar(base);
		const peso = { perigo: 0, atencao: 1, info: 2, ok: 3 };
		return {
			base,
			analise: {
				primeira,
				criada: base.criada,
				anterior,
				completo,
				secureBoot,
				modoDeTeste,
				semAcesso: lidos.filter((l) => l.codigo === null).length,
				itens: itens.sort((x, y) => peso[x.nivel] - peso[y.nivel] || x.nome.localeCompare(y.nome)),
				antesDoWindows: antesDoWindows(completo ? await f.antivirus().catch(() => []) : []),
			},
		};
	}

	const novoRegistro = (caminho: string, codigo: string, a: Assinatura, aceito = false): Registro => ({
		caminho,
		codigo,
		...a,
		desde: agora(),
		aceito,
		avisado: '',
	});
	const saiu = (r: Registro): ArquivoVigiado => ({
		id: idDe(r.caminho),
		nome: path.win32.basename(r.caminho),
		caminho: r.caminho,
		grupo: 'sistema',
		oQue: 'Driver',
		estado: 'sumiu',
		nivel: 'info',
		assinante: r.dono,
		texto: 'Saiu do PC. É o normal quando um programa ou uma peça é removida.',
		desde: r.desde,
		extra: false,
	});

	function avaliar(alvo: Alvo, codigo: string, a: Assinatura, antes: Registro | undefined, primeira: boolean): ArquivoVigiado | null {
		const base = {
			id: idDe(alvo.caminho),
			nome: path.win32.basename(alvo.caminho),
			caminho: alvo.caminho,
			grupo: alvo.grupo,
			oQue: alvo.oQue,
			assinante: a.situacao === 'Valid' ? a.dono : '',
			desde: antes?.codigo === codigo ? antes.desde : agora(),
			extra: alvo.extra === true,
		};
		const dizer = (estado: ArquivoVigiado['estado'], nivel: ArquivoVigiado['nivel'], t: string): ArquivoVigiado => ({
			...base,
			estado,
			nivel,
			texto: t,
		});
		const conhecido = antes !== undefined;
		const igual = antes?.codigo === codigo;

		if (alvo.grupo === 'fixo') {
			if (igual) return codigo ? dizer('igual', 'ok', 'Igual à última vez.') : null;
			if (!codigo) return conhecido ? dizer('sumiu', 'atencao', 'Existia e foi apagado.') : null;
			if (!conhecido)
				return primeira || alvo.extra ? dizer('igual', 'ok', 'Anotado agora.') : dizer('novo', 'atencao', 'Não existia antes.');
			if (a.situacao === 'Valid' && a.dono === antes.dono) return dizer('atualizado', 'info', `Atualizado, com a assinatura de ${a.dono}.`);
			return antes.codigo
				? dizer('mudou', 'atencao', 'O conteúdo mudou. Se não foi você nem um programa que instalou, confira.')
				: dizer('novo', 'atencao', 'Não existia antes. Se não foi você que criou, confira.');
		}

		if (!codigo) {
			// Nem todo Windows tem todos. Só é estranho sumir um que já estava aqui.
			if (!antes?.codigo) return null;
			return alvo.nucleo
				? dizer('sumiu', 'perigo', 'Um arquivo do Windows sumiu. Use Verificar arquivos do Windows, na aba Otimização.')
				: dizer('sumiu', 'info', 'Saiu do PC.');
		}
		if (igual && antes.aceito) return dizer('igual', 'ok', 'Você já conferiu este arquivo.');
		if (!a.situacao) return dizer('igual', 'info', 'Não deu para conferir a assinatura agora.');
		if (a.situacao === 'HashMismatch')
			return dizer(
				'assinatura',
				'perigo',
				'Foi mexido depois de assinado: o conteúdo não bate com a assinatura. É o sinal mais forte de adulteração.',
			);
		if (a.situacao !== 'Valid')
			return dizer(
				'assinatura',
				alvo.nucleo || alvo.carregado ? 'perigo' : 'atencao',
				alvo.nucleo
					? 'É do Windows e não tem a assinatura da Microsoft.'
					: alvo.carregado
						? 'É um driver em uso sem assinatura válida. O Windows normalmente não deixa isso acontecer.'
						: 'É um driver sem assinatura válida, mas não está em uso. Pode ser sobra de um programa antigo.',
			);
		if (alvo.nucleo && !DA_MICROSOFT.test(a.dono))
			return dizer('assinatura', 'perigo', `Deveria ser da Microsoft, mas quem assina é ${a.dono}.`);
		if (igual) return dizer('igual', 'ok', 'Igual à última vez, com assinatura válida.');
		if (!conhecido)
			return dizer(
				primeira ? 'igual' : 'novo',
				primeira ? 'ok' : 'info',
				primeira ? 'Anotado agora, com assinatura válida.' : `Driver novo, assinado por ${a.dono}.`,
			);
		if (antes.dono && antes.dono !== a.dono && !(DA_MICROSOFT.test(antes.dono) && DA_MICROSOFT.test(a.dono)))
			return dizer('mudou', 'atencao', `Quem assina mudou de ${antes.dono} para ${a.dono}.`);
		return dizer('atualizado', 'info', `Atualizado, com a assinatura de ${a.dono}.`);
	}

	const pegar = (id: string) => {
		const x = ultimos.get(id);
		if (!x) throw new Esperado('A lista mudou. Verifique de novo antes de continuar.');
		return x;
	};
	const ler = () => {
		const b = guarda.ler();
		if (!b) throw new Esperado('Verifique os arquivos primeiro');
		return b;
	};

	const op = {
		analisarIntegridade: () =>
			(emCurso ??= emFila(() => verificar(true))
				.then((r) => r.analise)
				.finally(() => (emCurso = null))),
		/** O conteúdo de agora passa a ser o certo. Se mudar de novo, o app avisa de novo. */
		aceitarArquivos: (ids: string[]): Promise<Resultado> =>
			emFila(async () => {
				const b = ler();
				const r: Resultado = { feitos: 0, bytes: 0, avisos: [], backupId: null };
				for (const { alvo, codigo } of ids.map(pegar)) {
					try {
						// Pode ter mudado entre a verificação e o clique, e aí a pessoa não viu o que está aceitando.
						if ((await codigoOuNada(alvo.caminho)) !== codigo) throw new Esperado('Mudou agora há pouco. Verifique de novo.');
						b.arquivos[chaveDe(alvo.caminho)] = novoRegistro(alvo.caminho, codigo, { situacao: '', dono: '' }, true);
						r.feitos++;
					} catch (erro) {
						r.avisos.push(`${path.win32.basename(alvo.caminho)}: ${textoDoErro(erro)}`);
					}
				}
				guarda.gravar(b);
				return r;
			}),
		vigiarArquivo: async (): Promise<string | null> => {
			ler();
			const caminho = await f.escolherArquivo();
			if (!caminho) return null;
			return emFila(async () => {
				const b = ler();
				if (b.extras.some((e) => chaveDe(e) === chaveDe(caminho))) throw new Esperado('Este arquivo já está na lista');
				if (b.extras.length >= 100) throw new Esperado('O limite é de 100 arquivos escolhidos por você');
				const codigo = await codigoOuNada(caminho);
				if (!codigo) throw new Esperado('O app não consegue ler esse arquivo');
				b.extras.push(caminho);
				b.arquivos[chaveDe(caminho)] = novoRegistro(caminho, codigo, { situacao: '', dono: '' });
				guarda.gravar(b);
				return caminho;
			});
		},
		deixarDeVigiar: (id: string) =>
			emFila(() => {
				const b = ler();
				const { alvo } = pegar(String(id));
				if (!alvo.extra) throw new Esperado('Só dá para tirar os arquivos que você adicionou');
				b.extras = b.extras.filter((e) => chaveDe(e) !== chaveDe(alvo.caminho));
				delete b.arquivos[chaveDe(alvo.caminho)];
				guarda.gravar(b);
			}),
		pesquisarVigiado: async (id: string, onde: 'busca' | 'virustotal') => {
			const { alvo, codigo } = pegar(String(id));
			if (onde === 'virustotal') {
				if (!codigo) throw new Esperado('O arquivo não existe mais');
				return f.abrirSite(`https://www.virustotal.com/gui/file/${codigo}`);
			}
			return f.abrirSite(
				`https://www.google.com/search?q=${encodeURIComponent(`${path.win32.basename(alvo.caminho)} arquivo do Windows é seguro`)}`,
			);
		},
		abrirAjudaAntivirus: async (qual: keyof typeof AJUDA_ANTIVIRUS) => {
			if (!Object.hasOwn(AJUDA_ANTIVIRUS, qual)) throw new Error('Página desconhecida');
			await f.abrirSite(AJUDA_ANTIVIRUS[qual]);
		},
	} satisfies Partial<Api>;

	return {
		op,
		/** Para a Vigia: só compara, e avisa uma vez por mudança. Sem uma base feita pela pessoa, não começa sozinha. */
		vigiar: () =>
			emFila(async () => {
				if (!guarda.ler()) return;
				const { analise, base } = await verificar(false);
				let mudou = false;
				for (const i of analise.itens.filter((x) => x.nivel === 'perigo' || x.nivel === 'atencao')) {
					const k = chaveDe(i.caminho);
					const marca = `${i.estado}:${ultimos.get(i.id)?.codigo ?? ''}`;
					const r = base.arquivos[k];
					if (r?.avisado === marca) continue;
					f.anotar({
						tipo: 'integridade',
						gravidade: i.nivel === 'perigo' ? 'perigo' : 'atencao',
						titulo: `${i.estado === 'assinatura' ? 'Arquivo do sistema sem assinatura válida' : 'Arquivo que não deveria mudar'}: ${i.nome}`,
						detalhe: i.texto,
						alvo: i.nome,
					});
					// Um arquivo novo ainda não está na base. Anota um lugar vazio só para não repetir o aviso.
					base.arquivos[k] = r ? { ...r, avisado: marca } : { ...novoRegistro(i.caminho, '', { situacao: '', dono: '' }), avisado: marca };
					mudou = true;
				}
				if (mudou) guarda.gravar(base);
			}),
		/** Dias desde a última verificação, para a tela lembrar. */
		diasParado: () => {
			const b = guarda.ler();
			return b ? Math.floor((agora() - b.ultima) / DIA) : null;
		},
	};
}
