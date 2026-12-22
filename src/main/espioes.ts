import path from 'node:path';
import type { AnalisePrivacidade, Espiao, UsoDeSensor } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { ipPublico } from './rede.ts';

// Procura quem pode estar vendo, ouvindo, controlando ou usando o PC para minerar. Quase tudo aqui tem uso legítimo:
// o app mostra o que existe e o que faz, e a pessoa diz se foi ela que pôs.

export interface PrivacidadeBruta {
	usos: { recurso: 'webcam' | 'microphone'; programa: string; inicio: number | null; fim: number | null; emUso: boolean }[];
	processos: { pid: number; nome: string; caminho: string; minera: boolean }[];
	programas: string[];
	servicos: string[];
	filtros: { nome: string; caminho: string; assinatura: { situacao: string; dono: string } | null }[];
	ganchos: string[];
	senhasDoWindows: string[];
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
/** Os pacotes que vêm com o Windows. */
const SENHAS_COMUM = /^(scecli|rassfm|kerberos|msv1_0|schannel|wdigest|tspkg|pku2u|cloudap|livessp|negoexts|sfapm)$/i;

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

export function avaliarPrivacidade(b: PrivacidadeBruta): AnalisePrivacidade {
	const itens = new Map<string, Espiao>();
	const por = (e: Omit<Espiao, 'id'>) => {
		const id = `${e.tipo}:${e.nome.toLowerCase()}`;
		const antes = itens.get(id);
		if (!antes || (!antes.aberto && e.aberto)) itens.set(id, { id, ...e });
	};
	const processos = lista(b.processos);
	const porPid = new Map(processos.map((p) => [p.pid, p]));

	const familias: [RegExp, Espiao['tipo'], Espiao['nivel'], string][] = [
		[CONTROLE, 'controle', 'atencao', 'Deixa alguém ver e usar este PC de longe. Se não foi você que instalou, tire agora.'],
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
			if (re.test(p.nome) || re.test(p.caminho)) por({ tipo, nivel, texto, nome: nome(p.caminho), caminho: p.caminho, aberto: true });
		for (const p of lista(b.programas)) {
			// O programa aberto já apareceu acima, com o caminho.
			const m = re.exec(p);
			if (m && ![...itens.values()].some((i) => i.tipo === tipo && i.nome.toLowerCase().includes(m[0].toLowerCase())))
				por({
					tipo,
					nivel,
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
			nome: nome(p.caminho),
			caminho: p.caminho,
			aberto: true,
			texto: `Está ligado a ${c.ip} na porta ${c.porta}, muito usada por grupos de mineração. Jogos e outros programas também podem usar.`,
		});
	}

	for (const f of lista(b.filtros)) {
		const ok = f.assinatura?.situacao === 'Valid';
		if (ok && FILTRO_COMUM.test(f.assinatura!.dono)) continue;
		por({
			tipo: 'teclado',
			nivel: ok ? 'atencao' : 'perigo',
			nome: f.nome,
			caminho: f.caminho,
			aberto: true,
			texto: ok
				? `Este driver, assinado por ${f.assinatura!.dono}, fica entre o teclado e o Windows e vê cada tecla. Teclados e notebooks gamer usam para macros.`
				: 'Este driver fica entre o teclado e o Windows, vê cada tecla e não tem assinatura válida. É assim que age um keylogger.',
		});
	}
	for (const g of lista(b.ganchos))
		por({
			tipo: 'teclado',
			nivel: 'perigo',
			nome: path.win32.basename(g),
			caminho: g,
			aberto: true,
			texto: 'Esta biblioteca é carregada em todos os programas que abrem. É um jeito antigo de ver teclas e senhas.',
		});
	for (const s of lista(b.senhasDoWindows))
		if (!SENHAS_COMUM.test(s))
			por({
				tipo: 'senha',
				nivel: 'atencao',
				nome: s,
				caminho: '',
				aberto: true,
				texto: 'Recebe a sua senha quando você entra no Windows ou troca ela. Só programas de empresa e de login costumam fazer isso.',
			});
	const shell = b.login?.shell ?? '';
	const entrada = (b.login?.entrada ?? '').replace(/,\s*$/, '');
	if (shell && !/^explorer\.exe$/i.test(shell.trim()))
		por({
			tipo: 'senha',
			nivel: 'perigo',
			nome: 'Área de trabalho trocada',
			caminho: shell,
			aberto: true,
			texto: 'O Windows abre outro programa junto ou no lugar da área de trabalho.',
		});
	if (entrada && entrada.trim().toLowerCase() !== path.win32.join(pastas.windows, 'system32', 'userinit.exe').toLowerCase())
		por({
			tipo: 'senha',
			nivel: 'perigo',
			nome: 'Entrada do Windows trocada',
			caminho: entrada,
			aberto: true,
			texto: 'Outro programa abre antes da área de trabalho, toda vez que você entra.',
		});

	const peso = { perigo: 0, atencao: 1 };
	return { usos: usos(b), itens: [...itens.values()].sort((a, c) => peso[a.nivel] - peso[c.nivel] || a.nome.localeCompare(c.nome)) };
}
