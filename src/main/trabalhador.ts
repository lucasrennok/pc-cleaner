import { parentPort, workerData } from 'node:worker_threads';
import * as backup from './backup.ts';
import { pastas } from './caminhos.ts';
import { estaVazia, medir, varrer } from './disco.ts';
import { lerExtensoes } from './extensoes-lidas.ts';
import { procurarIsca } from './isca.ts';
import { textoDoErro } from './log.ts';
import { receberSelo, type dadosDoSelo } from './selo.ts';

// Roda fora do processo principal para a janela não travar enquanto lê, move ou apaga arquivos.

export type Pedido =
	| { tipo: 'medir'; alvos: { caminho: string; antesDe?: number }[] }
	| { tipo: 'extensoes' }
	| { tipo: 'isca'; palavra: string; desde: number; pastas: string[]; fora: string[] }
	| { tipo: 'vazias'; pastas: string[] }
	| { tipo: 'varrer'; raiz: string; minimoPasta: number; minimoArquivo: number }
	/** Sem `backup`, apaga de vez. */
	| { tipo: 'mover'; backup: string | null; caminho: string; opcoes?: backup.Opcoes }
	| { tipo: 'restaurar'; backup: string; confiar: boolean }
	| { tipo: 'excluir'; backup: string };

const avisar = (texto: string) => parentPort!.postMessage({ progresso: texto });

function executar(p: Pedido) {
	switch (p.tipo) {
		case 'medir':
			return p.alvos.map((a) => {
				avisar(a.caminho);
				return medir(a.caminho, a.antesDe);
			});
		case 'isca':
			return procurarIsca({ ...p, avisar });
		case 'extensoes':
			return lerExtensoes();
		case 'vazias':
			return p.pastas.filter((pasta) => estaVazia(pasta));
		case 'varrer':
			return varrer(p.raiz, p.minimoPasta, p.minimoArquivo, avisar);
		case 'mover':
			return p.backup ? backup.moverParaBackup(p.backup, p.caminho, p.opcoes) : backup.apagarSemBackup(p.caminho, p.opcoes);
		case 'restaurar':
			return backup.restaurarArquivos(p.backup, p.confiar);
		case 'excluir':
			return backup.excluirBackup(p.backup);
	}
}

const dados = workerData as { pedido: Pedido; pastas: typeof pastas; selo: ReturnType<typeof dadosDoSelo> };
receberSelo(dados.selo);
Object.assign(pastas, dados.pastas);
try {
	parentPort!.postMessage({ resultado: executar(dados.pedido) });
} catch (erro) {
	parentPort!.postMessage({ erro: textoDoErro(erro) });
}
