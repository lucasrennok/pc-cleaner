import path from 'node:path';
import type { AnalisePrivacidade, Espiao, EspiaoAceito, UsoDeSensor } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { listaComSelo } from './confianca.ts';
import { codigoDoArquivo } from './excecoes.ts';
import { ipPublico } from './rede.ts';

// Procura quem pode estar vendo, ouvindo, controlando ou usando o PC para minerar. Quase tudo aqui tem uso legítimo:
// o app mostra o que existe e o que faz, e a pessoa diz se foi ela que pôs.

export interface Assinatura {
	situacao: string;
	dono: string;
}
export interface PrivacidadeBruta {
	usos: { recurso: 'webcam' | 'microphone'; programa: string; inicio: number | null; fim: number | null; emUso: boolean }[];
	processos: { pid: number; nome: string; caminho: string; minera: boolean }[];
	programas: string[];
	servicos: string[];
	filtros: { nome: string; caminho: string; assinatura: Assinatura | null }[];
	ganchos: { caminho: string; assinatura: Assinatura | null }[];
	senhasDoWindows: { nome: string; caminho: string; assinatura: Assinatura | null }[];
	/** Só na procura completa. */
	capturas?: { caminho: string; funcoes: string[]; assinatura: Assinatura | null }[];
	scripts?: { caminho: string; programa: string; proprio?: 'igual' | 'mudado' | 'outro' }[];
	injetadas?: { caminho: string; programas: number; assinatura: Assinatura | null }[];
	completo?: boolean;
	login: { shell: string; entrada: string };
	conexoes: { pid: number; ip: string; porta: number }[];
}

const CONTROLE =
	/anydesk|teamviewer|rustdesk|parsec|ultravnc|tightvnc|tigervnc|realvnc|vnc (server|viewer|connect)|\bvnc|screenconnect|connectwise control|splashtop|supremo|ultraviewer|ammyy|aeroadmin|netsupport|logmein|gotomypc|radmin|dameware|chrome remote desktop|chromoting|\batera\b|getscreen|hoptodesk|dwservice|remote utilities|rutserv|iperius remote/i;
const VIGILANCIA =
	/mspy|flexispy|spyrix|refog|ardamax|revealer keylogger|kidlogger|actual keylogger|elite keylogger|perfect keylogger|spyagent|spytech|webwatcher|teramind|activtrak|hubstaff|veriato|sentrypc|imonitor|staffcop|kickidler|interguard|time ?doctor|desktime|softactivity|clevguard|net nanny|qustodio|wolfeye|keylogger/i;
const MINERADOR =
	/xmrig|nbminer|\bt-rex\b|trexminer|phoenixminer|lolminer|ethminer|cgminer|bfgminer|nicehash|minergate|\bgminer\b|teamredminer|srbminer|cpuminer|ccminer|claymore|minerd|nanominer|bzminer|onezerominer|wildrig|xmr-stak/i;
/** Portas que quase só os grupos de mineração usam. */
const PORTAS_DE_MINERACAO = new Set([3333, 4444, 5555, 7777, 9999, 14433, 14444, 45560, 45700]);

/** Quem costuma ter motivo para ficar entre o teclado e o Windows. */
const FILTRO_COMUM = /kaspersky|synaptics|elan|logitech|razer|corsair|steelseries|clevo|insyde|microsoft|asus|dell|lenovo|hp inc/i;
/** Os pacotes que vêm com o Windows. Os outros passam pela assinatura. */
const SENHAS_COMUM = /^(scecli|rassfm|kerberos|msv1_0|schannel|wdigest|tspkg|pku2u|cloudap|livessp|negoexts|sfapm)$/i;
const DA_MICROSOFT = /^microsoft (windows|corporation)/i;
const valida = (a: Assinatura | null | undefined) => a?.situacao === 'Valid';

const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const nome = (c: string) => path.win32.basename(c).replace(/\.exe$/i, '');

function usos(b: PrivacidadeBruta): UsoDeSensor[] {
	const porPrograma = new Map<string, UsoDeSensor>();
	for (const u of lista(b.usos)) {
		const daLoja = !/^[a-z]:\\/i.test(u.programa);
		const programa = daLoja ? u.programa.split('_')[0]!.split('.').slice(1).join('.') || u.programa : nome(u.programa);
		const sensor = u.recurso === 'webcam' ? 'camera' : 'microfone';
		const k = `${sensor}|${u.programa.toLowerCase()}`;
		const antes = porPrograma.get(k);
		const ultimo = u.emUso ? null : (u.fim ?? u.inicio);
		if (antes && (antes.emUso || (antes.ultimo ?? 0) >= (ultimo ?? Infinity))) continue;
		porPrograma.set(k, { sensor, programa, caminho: daLoja ? '' : u.programa, emUso: u.emUso, ultimo });
	}
	return [...porPrograma.values()].sort((a, c) => Number(c.emUso) - Number(a.emUso) || (c.ultimo ?? 0) - (a.ultimo ?? 0));
}

/** `assinaturas` diz de quem é cada programa aberto que chamou atenção pelo nome. */
export function avaliarPrivacidade(
	b: PrivacidadeBruta,
	assinaturas = new Map<string, Assinatura | null>(),
): Omit<AnalisePrivacidade, 'aceitos'> {
	const itens = new Map<string, Espiao>();
	const por = (e: Omit<Espiao, 'id' | 'assinante'> & { assinante?: string }) => {
		const id = `${e.tipo}:${e.nome.toLowerCase()}`;
		const antes = itens.get(id);
		if (!antes || (!antes.aberto && e.aberto)) itens.set(id, { id, assinante: '', ...e });
	};
	const processos = lista(b.processos);
	const porPid = new Map(processos.map((p) => [p.pid, p]));

	const familias: [RegExp, Espiao['tipo'], Espiao['nivel'], string][] = [
		[
			CONTROLE,
			'controle',
			'atencao',
			'Não é vírus: é um programa de acesso remoto. Aparece aqui porque golpistas também usam. Se foi você que instalou, marque como conhecido. Se não foi, tire agora.',
		],
		[
			VIGILANCIA,
			'vigilancia',
			'perigo',
			'É feito para registrar o que se faz no PC, como teclas, telas e sites. Se não é um PC do trabalho ou de uma criança que você acompanha, tire.',
		],
		[MINERADOR, 'mineracao', 'perigo', 'Usa o processador ou a placa de vídeo para gerar criptomoeda. Se não foi você, é um invasor.'],
	];
	for (const [re, tipo, nivel, texto] of familias) {
		for (const p of processos)
			if (re.test(p.nome) || re.test(p.caminho)) {
				const a = assinaturas.get(p.caminho.toLowerCase());
				const falso = tipo === 'controle' && a !== undefined && !valida(a);
				por({
					tipo,
					nivel: falso ? 'perigo' : nivel,
					certeza: tipo === 'controle' ? (falso ? 'suspeita' : 'conhecido') : 'forte',
					texto: falso ? 'Tem nome de programa de acesso remoto, mas não tem assinatura válida. Pode ser uma cópia mexida.' : texto,
					nome: nome(p.caminho),
					caminho: p.caminho,
					aberto: true,
					assinante: valida(a) ? a!.dono : '',
				});
			}
		for (const p of lista(b.programas)) {
			// O programa aberto já apareceu acima, com o caminho.
			const m = re.exec(p);
			if (m && ![...itens.values()].some((i) => i.tipo === tipo && i.nome.toLowerCase().includes(m[0].toLowerCase())))
				por({
					tipo,
					nivel,
					certeza: tipo === 'controle' ? 'conhecido' : 'forte',
					texto,
					nome: p,
					caminho: '',
					aberto: lista(b.servicos).some((s) => re.exec(s)?.[0].toLowerCase() === m[0].toLowerCase()),
				});
		}
	}

	for (const p of processos)
		if (p.minera)
			por({
				tipo: 'mineracao',
				nivel: 'perigo',
				certeza: 'forte',
				nome: nome(p.caminho),
				caminho: p.caminho,
				aberto: true,
				texto: 'Foi aberto com um comando típico de mineração de criptomoeda.',
			});
	for (const c of lista(b.conexoes)) {
		const p = porPid.get(c.pid);
		if (!p || !PORTAS_DE_MINERACAO.has(c.porta) || !ipPublico(c.ip) || itens.has(`mineracao:${nome(p.caminho).toLowerCase()}`)) continue;
		por({
			tipo: 'mineracao',
			nivel: 'atencao',
			certeza: 'suspeita',
			nome: nome(p.caminho),
			caminho: p.caminho,
			aberto: true,
			texto: `Está ligado a ${c.ip} na porta ${c.porta}, muito usada por grupos de mineração. Jogos e outros programas também podem usar.`,
		});
	}

	for (const f of lista(b.filtros)) {
		const ok = valida(f.assinatura);
		if (ok && FILTRO_COMUM.test(f.assinatura!.dono)) continue;
		por({
			tipo: 'teclado',
			nivel: ok ? 'atencao' : 'perigo',
			certeza: ok ? 'suspeita' : 'forte',
			assinante: ok ? f.assinatura!.dono : '',
			nome: f.nome,
			caminho: f.caminho,
			aberto: true,
			texto: ok
				? `Este driver, assinado por ${f.assinatura!.dono}, fica entre o teclado e o Windows e vê cada tecla. Teclados e notebooks gamer usam para macros.`
				: 'Este driver fica entre o teclado e o Windows, vê cada tecla e não tem assinatura válida. É assim que age um keylogger.',
		});
	}
	for (const { caminho, assinatura: a } of lista(b.ganchos))
		por({
			tipo: 'teclado',
			nivel: valida(a) ? 'atencao' : 'perigo',
			certeza: valida(a) ? 'suspeita' : 'forte',
			assinante: valida(a) ? a!.dono : '',
			nome: path.win32.basename(caminho),
			caminho,
			aberto: true,
			texto: `Esta biblioteca é carregada em todos os programas que abrem${valida(a) ? `, e é assinada por ${a!.dono}` : ' e não tem assinatura válida'}. É um jeito antigo de ver teclas e senhas.`,
		});
	for (const { nome: n, caminho, assinatura: a } of lista(b.senhasDoWindows)) {
		// O próprio Windows põe vários aqui, como o do acesso por SSH. Assinado pela Microsoft, não há o que conferir.
		if (SENHAS_COMUM.test(n) || (valida(a) && DA_MICROSOFT.test(a!.dono))) continue;
		por({
			tipo: 'senha',
			nivel: a && !valida(a) ? 'perigo' : 'atencao',
			certeza: a && !valida(a) ? 'forte' : 'suspeita',
			assinante: valida(a) ? a!.dono : '',
			nome: n,
			caminho,
			aberto: true,
			texto: !a
				? 'Está na lista de quem recebe a senha do Windows, mas o arquivo não existe. Costuma ser sobra de um programa removido.'
				: valida(a)
					? `Recebe a sua senha quando você entra no Windows ou troca ela. É assinado por ${a.dono}. Programas de empresa e de login fazem isso.`
					: 'Recebe a sua senha quando você entra no Windows e não tem assinatura válida. É um jeito conhecido de roubar senhas.',
		});
	}
	for (const c of lista(b.capturas))
		por({
			tipo: 'teclado',
			nivel: 'atencao',
			certeza: 'suspeita',
			nome: nome(c.caminho),
			caminho: c.caminho,
			aberto: true,
			texto: `Está aberto sem mostrar janela, não tem assinatura válida e sabe ler o teclado (${lista(c.funcoes).join(', ')}). Programas de atalhos e de jogos caseiros também são assim.`,
		});
	for (const s of lista(b.scripts)) {
		// O app também usa scripts, e este de procurar keylogger cita as funções que procura.
		if (s.proprio === 'igual') continue;
		por({
			tipo: 'teclado',
			nivel: 'perigo',
			certeza: s.proprio === 'mudado' ? 'forte' : 'suspeita',
			nome: path.win32.basename(s.caminho),
			caminho: s.caminho,
			aberto: true,
			texto:
				s.proprio === 'mudado'
					? 'Este script está na pasta do PC Cleaner, mas não é o original: alguém mudou ele. Instale o app de novo.'
					: `Este script está rodando no ${s.programa} e lê o teclado. Se não é uma automação sua, é um keylogger.`,
		});
	}
	for (const i of lista(b.injetadas))
		por({
			tipo: 'teclado',
			nivel: 'atencao',
			certeza: 'suspeita',
			nome: path.win32.basename(i.caminho),
			caminho: i.caminho,
			aberto: true,
			texto: `Esta biblioteca sem assinatura válida está dentro de programas de ${i.programas} pastas diferentes. É assim que um gancho de teclado se espalha. Programas de sobreposição em jogos também fazem isso.`,
		});
	const shell = b.login?.shell ?? '';
	const entrada = (b.login?.entrada ?? '').replace(/,\s*$/, '');
	if (shell && !/^explorer\.exe$/i.test(shell.trim()))
		por({
			tipo: 'senha',
			nivel: 'perigo',
			certeza: 'forte',
			nome: 'Área de trabalho trocada',
			caminho: shell,
			aberto: true,
			texto: 'O Windows abre outro programa junto ou no lugar da área de trabalho.',
		});
	if (entrada && entrada.trim().toLowerCase() !== path.win32.join(pastas.windows, 'system32', 'userinit.exe').toLowerCase())
		por({
			tipo: 'senha',
			nivel: 'perigo',
			certeza: 'forte',
			nome: 'Entrada do Windows trocada',
			caminho: entrada,
			aberto: true,
			texto: 'Outro programa abre antes da área de trabalho, toda vez que você entra.',
		});

	const peso = { perigo: 0, atencao: 1 };
	return {
		completo: b.completo === true,
		usos: usos(b),
		itens: [...itens.values()].sort((a, c) => peso[a.nivel] - peso[c.nivel] || a.nome.localeCompare(c.nome)),
	};
}

/** Os programas abertos que chamam atenção pelo nome, para o app conferir a assinatura só deles. */
export const paraAssinar = (b: PrivacidadeBruta) => [
	...new Set(
		lista(b.processos)
			.filter((p) => CONTROLE.test(p.nome) || CONTROLE.test(p.caminho))
			.map((p) => p.caminho),
	),
];

// ---------- O que a pessoa já conferiu ----------

const aceitosPelaPessoa = listaComSelo<EspiaoAceito>('espioes-aceitos.json', (e) => {
	const texto = (k: string) => (typeof e[k] === 'string' ? e[k] : null);
	const [id, nome, caminho, assinante, codigo, certeza, nota] = ['id', 'nome', 'caminho', 'assinante', 'codigo', 'certeza', 'nota'].map(
		texto,
	);
	if (id == null || nome == null || caminho == null || assinante == null || codigo == null || certeza == null || nota == null) return null;
	if (typeof e.quando !== 'number') return null;
	return { id, nome, caminho, assinante, certeza: certeza as Espiao['certeza'], codigo, nota, quando: e.quando };
});
export const espioesAceitos = () => aceitosPelaPessoa.ler();
export const tirarEspiaoAceito = (id: string) => aceitosPelaPessoa.tirar((e) => e.id === id);

/** Com assinatura, vale enquanto o dono e o lugar forem os mesmos, e as atualizações passam. Sem ela, vale o arquivo exato. */
export async function aceitarEspiao(e: Espiao, nota: string) {
	const codigo = e.assinante || !e.caminho ? '' : await codigoDoArquivo(e.caminho).catch(() => '');
	const { id, nome, caminho, assinante, certeza } = e;
	aceitosPelaPessoa.por((x) => x.id === id, {
		id,
		nome,
		caminho,
		assinante,
		certeza,
		codigo,
		nota: nota.trim().slice(0, 500),
		quando: Date.now(),
	});
}

const FORCA = { conhecido: 0, suspeita: 1, forte: 2 };
/** Tira o que já foi aceito. Se algo mudou, volta para a lista dizendo isso. */
export async function semAceitos(itens: Espiao[]): Promise<Espiao[]> {
	const aceitos = aceitosPelaPessoa.validos();
	const saida: Espiao[] = [];
	for (const i of itens) {
		const a = aceitos.find((x) => x.id === i.id);
		if (!a) {
			saida.push(i);
			continue;
		}
		const mesmoLugar = a.caminho.toLowerCase() === i.caminho.toLowerCase() || !a.caminho || !i.caminho;
		const igual = a.codigo ? (await codigoDoArquivo(i.caminho).catch(() => '')) === a.codigo : a.assinante === i.assinante || !i.caminho;
		if (mesmoLugar && igual && FORCA[i.certeza] <= FORCA[a.certeza]) continue;
		saida.push({ ...i, nivel: 'perigo', texto: `Mudou desde que você marcou como conhecido. ${i.texto}` });
	}
	return saida;
}
