import fs from 'node:fs';
import path from 'node:path';
import type { Extensao } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { noTrabalhador, rodar } from './executar.ts';
import { Esperado } from './log.ts';
import { ID_EXTENSAO } from './extensoes-lidas.ts';
import { avaliarExtensao, consultarLoja, type Consulta } from './loja-vscode.ts';

const VERSAO = /^\d+\.\d+\.\d+[\w.-]*$/;

/** Lê do disco e confere na loja. Sem internet, a lista sai igual, só sem a conferência. */
export async function analisarExtensoes(avisar: (texto: string) => void, aoFalhar: (erro: unknown) => void): Promise<Extensao[]> {
	const lidas = await noTrabalhador({ tipo: 'extensoes' });
	if (!lidas.length) return [];
	avisar('Conferindo na loja do VS Code');
	const consulta: Consulta | null = await consultarLoja(lidas.map((e) => e.id)).catch((erro: unknown) => {
		aoFalhar(erro);
		return null;
	});
	return lidas.map(({ manifesto, ...e }) => {
		const { nova, ...seguranca } = avaliarExtensao(e.id, e.versao, manifesto, consulta);
		return { ...e, seguranca, nova };
	});
}

let administrador = false;
export const vscodeComoAdministrador = (sim: boolean) => (administrador = sim);

function comandoCode(): string {
	const achado = [path.join(pastas.local, 'Programs'), pastas.programas]
		.map((p) => path.join(p, 'Microsoft VS Code', 'bin', 'code.cmd'))
		.find((p) => fs.existsSync(p));
	if (!achado) throw new Error('Não encontrei o VS Code neste PC');
	// Como administrador, o app não roda o que fica em uma pasta que qualquer programa consegue mudar.
	if (administrador && achado.toLowerCase().startsWith(pastas.local.toLowerCase()))
		throw new Esperado('O VS Code está instalado só para a sua conta. Abra o PC Cleaner sem administrador para mexer nas extensões.');
	return achado;
}

async function code(...args: string[]) {
	// As aspas de fora são do cmd.exe; id e versão já passaram pela validação.
	const { codigo, saida } = await rodar(
		path.join(pastas.windows, 'System32', 'cmd.exe'),
		['/d', '/s', '/c', `""${comandoCode()}" ${args.join(' ')}"`],
		true,
	);
	if (codigo !== 0) throw new Error(saida.trim().split('\n').at(-1) || `O VS Code respondeu com o código ${codigo}`);
}

export async function removerExtensao(id: string) {
	if (!ID_EXTENSAO.test(id)) throw new Error('Extensão inválida');
	await code('--uninstall-extension', id);
}

export async function instalarExtensao(id: string, versao: string) {
	if (!ID_EXTENSAO.test(id) || !VERSAO.test(versao)) throw new Error('Extensão inválida');
	await code('--install-extension', `${id}@${versao}`, '--force');
}

export const atualizarTodasExtensoes = () => code('--update-extensions');
