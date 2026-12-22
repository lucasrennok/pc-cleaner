import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Os scripts ficam fora do pacote do app, porque o PowerShell precisa ler eles do disco. Como podem rodar como
// administrador, o app confere se são os mesmos de quando foi gerado antes de cada uso.

declare const CODIGOS_DOS_SCRIPTS: Record<string, string> | undefined;

/** Não depende do tipo de quebra de linha, que o Git pode trocar. */
export const codigoDe = (conteudo: string) => createHash('sha256').update(conteudo.replaceAll('\r\n', '\n')).digest('hex');

export function conferirScript(arquivo: string, nome: string, codigos: Record<string, string> | undefined) {
	if (!codigos) return;
	if (codigos[nome] !== codigoDe(fs.readFileSync(arquivo, 'utf8')))
		throw new Error(`O arquivo ${nome}.ps1 foi mudado depois da instalação, então o app não vai usar. Instale o PC Cleaner de novo.`);
}

export const codigosDoPacote = () => (typeof CODIGOS_DOS_SCRIPTS === 'undefined' ? undefined : CODIGOS_DOS_SCRIPTS);

/** Se um script aberto é um dos do próprio app. O nome não basta: só o conteúdo idêntico vale. */
export function scriptProprio(arquivo: string, codigos: Record<string, string> | undefined, pasta: string): 'igual' | 'mudado' | 'outro' {
	const nome = path.win32.basename(arquivo).replace(/\.ps1$/i, '');
	const daPasta = path.win32.normalize(path.win32.dirname(arquivo)).toLowerCase() === path.win32.normalize(pasta).toLowerCase();
	// No modo de desenvolver não há códigos para comparar.
	if (!codigos) return daPasta ? 'igual' : 'outro';
	let codigo: string;
	try {
		codigo = codigoDe(fs.readFileSync(arquivo, 'utf8'));
	} catch {
		return 'outro';
	}
	if (Object.hasOwn(codigos, nome) && codigos[nome] === codigo) return 'igual';
	return daPasta ? 'mudado' : 'outro';
}
