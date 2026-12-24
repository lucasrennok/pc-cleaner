import os from 'node:os';
import path from 'node:path';

const casa = os.homedir();
/** Onde o Windows está instalado, que nem sempre é o C. */
const sistema = process.env.SystemDrive ?? path.parse(casa).root.replace(/[\\/]+$/, '');

/** Pastas do Windows. Ficam em um lugar só para os testes poderem trocar por pastas falsas. */
export const pastas = {
	casa,
	local: process.env.LOCALAPPDATA ?? path.join(casa, 'AppData', 'Local'),
	roaming: process.env.APPDATA ?? path.join(casa, 'AppData', 'Roaming'),
	localLow: path.join(casa, 'AppData', 'LocalLow'),
	programData: process.env.ProgramData ?? `${sistema}\\ProgramData`,
	windows: process.env.SystemRoot ?? `${sistema}\\Windows`,
	programas: process.env.ProgramFiles ?? `${sistema}\\Program Files`,
	programas86: process.env['ProgramFiles(x86)'] ?? `${sistema}\\Program Files (x86)`,
	temp: os.tmpdir(),
	/** Downloads e Área de Trabalho podem ter sido movidos para outro disco. O Windows diz onde estão, quando o app abre. */
	baixados: path.join(casa, 'Downloads'),
	mesa: path.join(casa, 'Desktop'),
	/** Preenchidas quando o app abre. */
	dados: '',
	documentos: '',
	scripts: '',
	trabalhador: '',
};

export const pastaBackups = () => path.join(pastas.dados, 'backups');
export const pastaRelatorios = () => path.join(pastas.documentos, 'PC Cleaner');
export const arquivoLog = () => path.join(pastas.dados, 'logs.txt');
export const arquivoErros = () => path.join(pastas.dados, 'erros.jsonl');
