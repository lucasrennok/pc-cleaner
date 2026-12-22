import path from 'node:path';
import type { Jogo, ProgramaPesado } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';

// Reconhece jogos e diz o que cada programa em segundo plano faz.

const PASTAS_DE_JOGOS =
	/\\steamapps\\common\\|\\xboxgames\\|\\gog galaxy\\games\\|\\gog games\\|\\ubisoft game launcher\\games\\|\\ea games\\|\\origin games\\|\\riot games\\(?!riot client)|\\epic games\\(?!launcher)|\\hoyoplay\\games\\|\\battlestate games\\|\\rockstar games\\(?!launcher)/i;
const JOGOS =
	/^(robloxplayerbeta|minecraft\.windows|fortniteclient.*|valorant.*|leagueoflegends|league of legends|starrail|genshinimpact|zenlesszonezero|wutheringwaves|cs2|overwatch|osu!|gta5.*|rdr2|fivem.*|eldenring|dota2|rocketleague)\.exe$/i;
/** Ficam em pastas de jogos, mas não são jogos. */
const NAO_SAO =
	/wallpaper_engine|wallpaper(32|64)\.exe|soundpad|blender|\\steamvr\\|obs-studio|crashpad|crashhandler|crashreport|launcher|easyanticheat|battleye|beservice|setup|unins|redist|updater|helper|webhelper/i;

export function ehJogo(caminho: string, adicionados: Jogo[] = []): boolean {
	const c = caminho.toLowerCase();
	if (!c) return false;
	if (adicionados.some((j) => j.caminho.toLowerCase() === c)) return true;
	const exe = path.win32.basename(c);
	// O Minecraft Java roda dentro do Java que o launcher baixou, ou do instalado, com nome genérico.
	if (exe === 'javaw.exe') return /minecraft|tlauncher|prismlauncher|curseforge|modrinth/.test(c);
	return !NAO_SAO.test(c) && (JOGOS.test(exe) || PASTAS_DE_JOGOS.test(c));
}

const NUNCA_JOGO =
	/^(chrome|msedge|firefox|opera|brave|vivaldi|vlc|mpc-.*|potplayer.*|stremio.*|spotify|netflix|powerpnt|acrord32|acrobat|explorer|code|devenv|windowsterminal|discord.*|obs64|zoom|teams|ms-teams|photos|wps|wpp|fl64|fl|ableton.*|reaper|mstsc|anydesk|virtualboxvm|vmware.*|applicationframehost|lockapp|searchapp|pc cleaner|electron)\.exe$/i;
/** Um programa em tela cheia que pode ser um jogo desconhecido. */
export const podeSerJogo = (caminho: string) =>
	!!caminho &&
	!NUNCA_JOGO.test(path.win32.basename(caminho)) &&
	!NAO_SAO.test(caminho) &&
	!caminho.toLowerCase().startsWith(pastas.windows.toLowerCase());

/** "C:\...\common\Hollow Knight\hollow_knight.exe" vira "Hollow Knight". */
export function nomeDoJogo(caminho: string): string {
	const m = /\\(?:common|xboxgames|games|riot games|epic games|gog games|ea games|rockstar games)\\([^\\]+)\\/i.exec(caminho);
	return m?.[1] ?? path.win32.basename(caminho).replace(/\.exe$/i, '');
}

const DICAS: [RegExp, string][] = [
	[/medal/i, 'Grava a tela o tempo todo para guardar os clipes. Costuma tirar bastante FPS.'],
	[/overwolf|outplayed/i, 'Mostra janelas por cima do jogo e pode gravar partidas.'],
	[/obs(64|32)?\.exe$|streamlabs/i, 'Pesa quando está gravando, transmitindo ou com o replay ligado.'],
	[/wallpaper(32|64)|wallpaper_engine/i, 'Papel de parede animado. Dá para pausar em tela cheia nas opções dele.'],
	[/discord/i, 'Leve sem chamada. Em Configurações, desligue a sobreposição e a aceleração de hardware se travar.'],
	[/gamebar|gamebarftserver|bcastdvr/i, 'É a gravação do Xbox. Desligue em Ajustes, logo abaixo.'],
	[
		/nvidia overlay|nvcontainer|nvsphelper|shadowplay/i,
		'Sobreposição da NVIDIA. O replay instantâneo grava o tempo todo: desligue com Alt+Z.',
	],
	[/chrome|msedge|opera|firefox|brave/i, 'Abas com vídeo e anúncios usam processador e placa de vídeo.'],
	[/docker|vmmem|wsl/i, 'Máquina virtual do Docker ou do WSL. Segura memória mesmo parada. Feche o Docker Desktop ou rode wsl --shutdown.'],
	[/virtualbox|vmware/i, 'Máquina virtual. Desligue antes de jogar.'],
	[/utorrent|bittorrent|btweb/i, 'Usa disco e internet, e aumenta o ping.'],
	[/onedrive|googledrivefs|dropbox/i, 'Sincroniza arquivos e pode usar disco e internet no meio do jogo.'],
	[/steamwebhelper|steam\.exe/i, 'Os jogos da Steam precisam dela aberta.'],
	[/epicgameslauncher|battle\.net|ubisoftconnect|eadesktop/i, 'Pode fechar depois que o jogo abrir, se ele não reclamar.'],
	[/icue|razer|lghub|armourycrate|signalrgb|openrgb/i, 'Controla luzes e periféricos. Alguns gastam mais do que deviam.'],
	[/teams|slack|zoom/i, 'Feche se não estiver em uma chamada.'],
	[/kaspersky|\\avp|msmpeng|avast|bitdefender/i, 'É o antivírus. Não feche: use o modo de jogo dele.'],
];
export const dicaDoPrograma = (alvo: string) => DICAS.find(([re]) => re.test(alvo))?.[1] ?? '';

const PROTEGIDOS =
	/kaspersky|\\avp|msmpeng|windows defender|avast|bitdefender|malwarebytes|\\eset\\|easyanticheat|battleye|vanguard|vgc\.exe|vgtray/i;
const DE_PECAS =
	/\\nvidia corporation\\|\\nvidia\\|\\realtek\\|\\intel\\|\\amd\\|nahimic|controlcenter|control center|synaptics|elantech|afterburner|rivatuner/i;

export function motivoIntocavel(caminho: string): string | null {
	if (!caminho) return 'O Windows não mostra qual é o arquivo dele';
	const c = caminho.toLowerCase();
	if (c === process.execPath.toLowerCase()) return 'É o próprio app';
	if (c.startsWith(pastas.windows.toLowerCase() + '\\') || /\\windowsapps\\microsoft\.(windows|ui|desktop)/.test(c))
		return 'Faz parte do Windows';
	if (PROTEGIDOS.test(c)) return 'Proteção do PC ou do jogo';
	if (DE_PECAS.test(c)) return 'Cuida de uma peça do PC';
	return null;
}

export interface ProcessoBruto {
	nome: string;
	caminho: string;
	descricao: string;
	memoria: number;
	cpu: number;
}

export function agruparProcessos(
	processos: ProcessoBruto[],
	idDe: (caminho: string) => string,
	regra: (caminho: string) => ProgramaPesado['noJogo'],
): ProgramaPesado[] {
	const grupos = new Map<string, ProgramaPesado>();
	for (const p of processos) {
		const chave = (p.caminho || p.nome).toLowerCase();
		const g = grupos.get(chave) ?? {
			id: idDe(chave),
			nome: p.descricao.trim() || p.nome,
			caminho: p.caminho,
			cpu: 0,
			memoria: 0,
			processos: 0,
			dica: dicaDoPrograma(p.caminho || p.nome),
			noJogo: regra(p.caminho),
			bloqueio: motivoIntocavel(p.caminho),
			aberto: true,
		};
		g.cpu += p.cpu;
		g.memoria += p.memoria;
		g.processos++;
		grupos.set(chave, g);
	}
	// Quem não pesa nem é conhecido só faria barulho na lista.
	return [...grupos.values()]
		.filter((g) => g.noJogo || g.cpu >= 1 || g.memoria >= 300 * 1024 ** 2 || (g.dica && !g.bloqueio))
		.sort((a, b) => peso(b) - peso(a));
}
/** 1% de processador vale tanto quanto 250 MB na ordem da lista. */
export const peso = (p: Pick<ProgramaPesado, 'cpu' | 'memoria'>) => p.cpu + p.memoria / (250 * 1024 ** 2);
