import { AsyncLocalStorage } from 'node:async_hooks';
import { Esperado } from './log.ts';

// Quem muda o quê. Duas operações só esperam uma pela outra quando mexem na mesma área.
// Sem deadlock: cada operação pega todas as áreas de uma vez ou nenhuma, e não pode pedir outra no meio.
// Sem starvation: quem espera entra em uma fila, e ninguém que chega depois passa na frente pela mesma área.

export type Area = 'arquivos' | 'registro' | 'firewall' | 'programas' | 'vscode' | 'antivirus' | 'windows';

interface NaFila {
	nome: string;
	areas: readonly Area[];
	comecar(): void;
}

export function criarTravas() {
	const donos = new Map<Area, string>();
	const fila: NaFila[] = [];
	const dentro = new AsyncLocalStorage<string>();

	/** Nome de quem impede, contando quem já está na fila antes. */
	function impede(areas: readonly Area[], antes = fila.length): string | null {
		for (const a of areas) {
			const dono = donos.get(a) ?? fila.slice(0, antes).find((f) => f.areas.includes(a))?.nome;
			if (dono) return dono;
		}
		return null;
	}

	function andar() {
		for (let i = 0; i < fila.length;) {
			const f = fila[i]!;
			if (impede(f.areas, i)) i++;
			else {
				fila.splice(i, 1);
				for (const a of f.areas) donos.set(a, f.nome);
				f.comecar();
			}
		}
	}

	/** Sem `esperar`, avisa na hora se a área estiver ocupada. Com `esperar`, entra na fila. */
	async function exclusivo<T>(nome: string, areas: readonly Area[], fazer: () => Promise<T>, esperar = false): Promise<T> {
		const fora = dentro.getStore();
		if (fora) throw new Error(`"${nome}" foi chamado de dentro de "${fora}"`);
		const ocupado = impede(areas);
		if (ocupado && !esperar) throw new Esperado(`Espere terminar: ${ocupado}`);
		await new Promise<void>((comecar) => {
			fila.push({ nome, areas, comecar });
			andar();
		});
		try {
			return await dentro.run(nome, fazer);
		} finally {
			for (const a of areas) donos.delete(a);
			andar();
		}
	}

	return { exclusivo, ocupadas: () => new Map(donos), esperando: () => fila.length };
}

export type Exclusivo = ReturnType<typeof criarTravas>['exclusivo'];
