import path from 'node:path';
import { pastas } from './caminhos.ts';

// Última barreira antes de mover ou apagar. Vale para qualquer caminho, mesmo os que o próprio app sugeriu.

const normalizar = (p: string) =>
	path
		.resolve(p)
		.replace(/[\\/]+$/, '')
		.toLowerCase();

const dentroDe = (caminho: string, pasta: string) => {
	const c = normalizar(caminho);
	const p = normalizar(pasta);
	return c === p || c.startsWith(p + path.sep);
};

/** Dentro do Windows, só os temporários podem ser mexidos. */
const liberadosNoWindows = () => [path.join(pastas.windows, 'Temp')];

/** Podem ter o conteúdo limpo por outras regras, mas nunca são apagadas inteiras. */
const intocaveis = () => [
	pastas.casa,
	path.dirname(pastas.casa),
	path.join(pastas.casa, 'AppData'),
	pastas.local,
	pastas.roaming,
	pastas.localLow,
	pastas.programData,
	...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive', '.ssh', '.gnupg'].map((n) =>
		path.join(pastas.casa, n),
	),
	path.join(pastas.local, 'Programs'),
	path.join(pastas.local, 'Packages'),
	path.join(pastas.local, 'Microsoft'),
	path.join(pastas.roaming, 'Microsoft'),
];

const proibidas = () => [
	pastas.programas,
	pastas.programas86,
	path.join(pastas.programData, 'Microsoft'),
	path.join(pastas.programData, 'Package Cache'),
	path.join(pastas.roaming, 'Microsoft', 'Protect'),
	path.join(pastas.roaming, 'Microsoft', 'Credentials'),
	path.join(pastas.local, 'Microsoft', 'Credentials'),
	path.join(pastas.casa, '.ssh'),
	path.join(pastas.casa, '.gnupg'),
	pastas.dados,
];

const DO_SISTEMA =
	/^(pagefile|hiberfil|swapfile)\.sys$|^(\$recycle\.bin|system volume information|recovery|\$winreagent|windowsapps|boot|bootmgr|config\.msi|\.pc-cleaner-backups)$/i;

/** Devolve o motivo da proteção, ou null se o caminho pode ser mexido. */
export function motivoProtegido(caminho: string): string | null {
	if (!path.isAbsolute(caminho)) return 'Caminho incompleto';
	const alvo = path.resolve(caminho);
	if (alvo === path.parse(alvo).root) return 'É a raiz do disco';
	if (alvo.split(/[\\/]/).some((parte) => DO_SISTEMA.test(parte))) return 'Arquivo do sistema';
	if (dentroDe(alvo, pastas.windows) && !liberadosNoWindows().some((p) => dentroDe(alvo, p))) return 'Faz parte do Windows';
	if (proibidas().some((p) => p && dentroDe(alvo, p))) return 'Pasta protegida. Use a aba Programas para desinstalar';
	// Também barra quem contém uma pasta protegida, como C:\Users.
	if ([...intocaveis(), ...proibidas(), pastas.windows].some((p) => p && dentroDe(p, alvo)))
		return 'Pasta essencial do Windows ou do seu usuário';
	return null;
}
