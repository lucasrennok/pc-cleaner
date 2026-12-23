import path from 'node:path';
import type { ItemInicializacao, Programa } from '../compartilhado/tipos.ts';
import { simplificar } from './limpeza.ts';

export interface ProgramaBruto {
	chave: string;
	nome: string;
	versao: string;
	empresa: string;
	instaladoEm: string;
	kb: number;
	pasta: string;
}
export interface AppLoja {
	pacote: string;
	nome: string;
	versao: string;
	empresa: string;
}
export interface Uso {
	nome: string;
	quando: number;
}

const DIA = 86_400_000;

/** O Windows embaralha os nomes do UserAssist com ROT13. */
export const rot13 = (texto: string) =>
	texto.replace(/[a-z]/gi, (c) => {
		const base = c <= 'Z' ? 65 : 97;
		return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
	});

/** Tira versão, arquitetura e parênteses: "Git 2.56 (64-bit)" vira "Git". */
export const nomeCurto = (nome: string) =>
	nome
		.replace(/\(.*?\)/g, ' ')
		.replace(/\b(v?\d+(\.\d+)+\w*|x64|x86|64-?bit|32-?bit|version|versão)\b/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();

export function ultimoUso(p: Pick<ProgramaBruto, 'nome' | 'pasta'>, usos: Uso[]): number | null {
	const nome = simplificar(nomeCurto(p.nome));
	const pasta = p.pasta
		.replace(/["\\/]+$/, '')
		.replace(/^"/, '')
		.toLowerCase();
	let maior: number | null = null;
	for (const u of usos) {
		const caminho = u.nome.toLowerCase();
		// Abrir o desinstalador não conta como usar o programa.
		if (/unins|setup|install/.test(path.win32.basename(caminho))) continue;
		const bate = (pasta.length > 3 && caminho.startsWith(pasta + '\\')) || (nome.length >= 4 && simplificar(u.nome).includes(nome));
		if (bate) maior = Math.max(maior ?? 0, u.quando);
	}
	return maior;
}

const SISTEMA: [RegExp, string][] = [
	[
		/redistributable|\bruntime\b|\.net |windows desktop runtime|directx|xna framework|physx|openal|webview/i,
		'Outros programas e jogos dependem dele',
	],
	[
		/driver|chipset|management engine|serial io|hid event|realtek|bluetooth|graphics command|control ?center|nahimic/i,
		'Faz parte do funcionamento de uma peça do PC',
	],
	[/kaspersky|avast|\bavg\b|bitdefender|\beset\b|norton|mcafee|malwarebytes|antivirus|antivírus/i, 'É o seu antivírus'],
	[/^microsoft edge/i, 'Componente do Windows'],
	[/update for|health tools|integridade do pc|windows software development kit|windows sdk|subsystem for linux/i, 'Componente do Windows'],
	[
		/^(microsoft\.(desktopappinstaller|windowsstore|storepurchaseapp|vclibs|ui\.xaml|net\.|winappruntime|languageexperience|gamingservices|xboxidentityprovider|heif|hevc|vp9|webp|webmedia|mpeg2|secHealth))|winappruntime|winget/i,
		'Componente do Windows',
	],
];

const ATENCAO: [RegExp, string][] = [
	[/anydesk|teamviewer|rustdesk|parsec|logmein|hamachi|ultraviewer/i, 'Dá acesso remoto ao PC. Mantenha só se usa'],
	[/utorrent|bittorrent/i, 'Compartilha arquivos em segundo plano enquanto está aberto'],
	[
		/driver booster|iobit|advanced systemcare|ccleaner|registry cleaner|driver ?easy/i,
		'Limpador ou atualizador automático, que costuma causar mais problema do que resolve',
	],
];

export function classificar(
	nome: string,
	usadoEm: number | null,
	diasSemUso: number,
	agora = Date.now(),
): Pick<Programa, 'risco' | 'motivo'> {
	for (const [re, motivo] of SISTEMA) if (re.test(nome)) return { risco: 'protegido', motivo };
	for (const [re, motivo] of ATENCAO) if (re.test(nome)) return { risco: 'atencao', motivo };
	if (usadoEm && agora - usadoEm > diasSemUso * DIA)
		return { risco: 'seguro', motivo: `Sem uso há ${Math.floor((agora - usadoEm) / DIA)} dias` };
	return { risco: 'seguro', motivo: '' };
}

/** "20261222" ou "2026-12-22" viram "2026-12-22". O que não for data vira null. */
export function dataInstalacao(texto: string): string | null {
	const m = /^(20\d\d)-?(0[1-9]|1[0-2])-?(0[1-9]|[12]\d|3[01])$/.exec(texto);
	return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const INICIALIZACAO_PROTEGIDA = /securityhealth|rtkaud|realtek|nahimic|kaspersky|avast|avg|bitdefender|vanguard|synaptics|touchpad/i;

export const riscoInicializacao = (nome: string): ItemInicializacao['risco'] =>
	INICIALIZACAO_PROTEGIDA.test(nome) ? 'protegido' : 'seguro';
