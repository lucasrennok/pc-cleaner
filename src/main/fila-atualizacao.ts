import type { ItemFila } from '../compartilhado/tipos.ts';
import { registrarErro, textoDoErro } from './log.ts';
import type { Exclusivo } from './travas.ts';

// Atualiza um programa por vez, em segundo plano. Cada um pode ser parado ou deixado para depois, e a fila segue.

export interface Instalacao {
	fim: Promise<{ codigo: number; saida: string }>;
	parar(): Promise<void>;
}
export interface FerramentasFila {
	exclusivo: Exclusivo;
	instalar(pacote: string, aoFalar: (texto: string) => void): Instalacao;
	/** Null quando o programa não está mais no PC. */
	versaoInstalada(pacote: string): Promise<string | null>;
	instalarVersao(pacote: string, versao: string): Promise<void>;
	aoTerminar(item: ItemFila): void;
	agora?: () => number;
}

const LIMITE_LOG = 20_000;

/** Tira as barras de progresso, que o winget redesenha dezenas de vezes por segundo. */
export function limparSaida(texto: string): string {
	return texto
		.split(/\r?\n/)
		.map((l) => l.split('\r').at(-1)!.trimEnd())
		.filter((l) => l.trim() && !/[█▒▏▎▍▌▋▊▉]/.test(l) && !/^[\s\\|/-]+$/.test(l))
		.join('\n');
}

/** Depois de conferir o código do arquivo baixado, o winget chama o instalador. Antes disso, nada mudou no PC. */
export const jaInstala = (saida: string) => /hash/i.test(saida);

export function criarFila(f: FerramentasFila) {
	const agora = f.agora ?? Date.now;
	const itens: (ItemFila & { pacote: string })[] = [];
	let atual: { item: ItemFila & { pacote: string }; instalacao: Instalacao; parar: 'parado' | 'adiado' | null } | null = null;
	let andando: Promise<void> | null = null;

	const achar = (id: string) => {
		const i = itens.find((x) => x.id === id);
		if (!i) throw new Error('Esse programa não está na fila');
		return i;
	};
	const paraFim = (i: (typeof itens)[number]) => {
		itens.splice(itens.indexOf(i), 1);
		itens.push(i);
	};

	/** Depois de interromper, confere o que ficou no PC e, se o programa sumiu, põe a versão antiga de volta. */
	async function conferirDepoisDeParar(i: (typeof itens)[number]): Promise<Pick<ItemFila, 'estado' | 'texto'>> {
		const versao = await f.versaoInstalada(i.pacote);
		if (versao === i.para) return { estado: 'feito', texto: 'Já tinha terminado quando você parou.' };
		if (versao) return { estado: 'parado', texto: `Parado. Continua na versão ${versao}.` };
		try {
			await f.instalarVersao(i.pacote, i.de);
			return { estado: 'parado', texto: `Parado no meio. O app instalou de novo a versão ${i.de}.` };
		} catch (erro) {
			registrarErro(`voltar ${i.pacote} para ${i.de}`, erro);
			return { estado: 'falhou', texto: 'Parado no meio, e a versão antiga não voltou. Baixe o programa no site dele.' };
		}
	}

	async function fazer(i: (typeof itens)[number]) {
		i.estado = 'baixando';
		i.comecou = agora();
		i.terminou = null;
		i.texto = '';
		const instalacao = f.instalar(i.pacote, (t) => {
			i.log = limparSaida(`${i.log}${t}`).slice(-LIMITE_LOG) + (t.endsWith('\n') ? '\n' : '');
			if (i.estado === 'baixando' && jaInstala(i.log)) i.estado = 'instalando';
		});
		atual = { item: i, instalacao, parar: null };
		let fim: Pick<ItemFila, 'estado' | 'texto'>;
		try {
			const { codigo, saida } = await instalacao.fim;
			if (atual.parar) fim = await conferirDepoisDeParar(i);
			else if (codigo === 0) fim = { estado: 'feito', texto: '' };
			else throw new Error(`${limparSaida(saida).split('\n').at(-1) ?? ''} (código ${codigo})`.trim());
		} catch (erro) {
			registrarErro(`atualizar ${i.pacote}`, erro);
			fim = { estado: 'falhou', texto: textoDoErro(erro) };
		}
		const adiar = atual.parar === 'adiado' && fim.estado === 'parado';
		atual = null;
		i.terminou = agora();
		if (adiar) {
			Object.assign(i, { estado: 'esperando', texto: 'Ficou para o fim da fila.', comecou: null, terminou: null });
			paraFim(i);
			// Sem mais ninguém para passar na frente, adiar vira parar. Senão ele recomeçaria na mesma hora.
			if (itens.filter((x) => x.estado === 'esperando').length === 1) Object.assign(i, { estado: 'parado', texto: 'Deixado para depois.' });
			return;
		}
		Object.assign(i, fim);
		f.aoTerminar(i);
	}

	async function andar() {
		for (let i = itens.find((x) => x.estado === 'esperando'); i; i = itens.find((x) => x.estado === 'esperando')) {
			const item = i;
			// Um item por vez na trava, para outra operação poder entrar entre um programa e outro.
			await f.exclusivo(
				`atualização de ${item.nome}`,
				['programas'],
				async () => {
					if (item.estado === 'esperando') await fazer(item);
				},
				true,
			);
		}
	}

	return {
		estado: (): ItemFila[] => itens.map(({ pacote: _p, ...i }) => ({ ...i })),
		adicionar(novos: { id: string; nome: string; pacote: string; de: string; para: string }[]) {
			for (const n of novos) {
				const velho = itens.findIndex((x) => x.id === n.id);
				if (velho >= 0) {
					if (['esperando', 'baixando', 'instalando'].includes(itens[velho]!.estado)) continue;
					itens.splice(velho, 1);
				}
				itens.push({ ...n, estado: 'esperando', comecou: null, terminou: null, texto: '', log: '' });
			}
			andando ??= andar()
				.catch((erro) => registrarErro('fila de atualizações', erro))
				.finally(() => (andando = null));
		},
		/** Para o que está instalando, ou tira da fila quem ainda espera. */
		async parar(id: string, adiar = false) {
			const i = achar(id);
			if (atual?.item === i) {
				atual.parar = adiar ? 'adiado' : 'parado';
				i.texto = 'Parando. Se a janela do instalador continuar aberta, feche por ela.';
				await atual.instalacao.parar();
			} else if (i.estado === 'esperando') {
				if (adiar) paraFim(i);
				else Object.assign(i, { estado: 'parado', texto: 'Tirado da fila antes de começar.' });
			}
		},
		limpar() {
			for (let n = itens.length - 1; n >= 0; n--) if (['feito', 'falhou', 'parado'].includes(itens[n]!.estado)) itens.splice(n, 1);
		},
		terminou: () => andando ?? Promise.resolve(),
	};
}
