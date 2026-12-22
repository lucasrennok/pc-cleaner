import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ItemFila } from '../compartilhado/tipos.ts';
import { api } from './api.ts';
import { Dialogo, Etiqueta } from './componentes.tsx';
import { useLoja } from './loja.tsx';

const ESTADO: Record<ItemFila['estado'], ['calmo' | 'certo' | 'atencao' | 'perigo', string]> = {
	esperando: ['calmo', 'Na fila'],
	baixando: ['atencao', 'Baixando'],
	instalando: ['atencao', 'Instalando'],
	feito: ['certo', 'Atualizado'],
	falhou: ['perigo', 'Não atualizou'],
	parado: ['calmo', 'Parado'],
};
const ativo = (i: ItemFila) => i.estado === 'baixando' || i.estado === 'instalando';
const pendente = (i: ItemFila) => ativo(i) || i.estado === 'esperando';
/** Passou disso, o app sugere pular. Alguns instaladores ficam parados esperando um clique escondido. */
const DEMORA = 10 * 60_000;

function tempo(i: ItemFila, agora: number) {
	if (!i.comecou) return '';
	const s = Math.max(0, Math.round(((i.terminou ?? agora) - i.comecou) / 1000));
	return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** Acompanha a fila, que anda no processo principal mesmo com esta aba fechada. */
export function useFila() {
	const { analisar } = useLoja();
	const [fila, setFila] = useState<ItemFila[]>([]);
	const andando = fila.some(pendente);
	const ler = useCallback(
		() =>
			void api.filaAtualizacao().then(
				(nova) =>
					setFila((antes) => {
						// Ao acabar, procura de novo: os que atualizaram saem da lista.
						if (antes.some(pendente) && !nova.some(pendente)) void analisar('atualizacoes');
						return nova;
					}),
				() => {},
			),
		[analisar],
	);
	useEffect(ler, [ler]);
	useEffect(() => {
		if (!andando) return;
		const t = window.setInterval(ler, 1000);
		return () => clearInterval(t);
	}, [andando, ler]);
	return { fila, setFila, andando };
}

export function FilaAtualizacao({ fila, setFila }: { fila: ItemFila[]; setFila(f: ItemFila[]): void }) {
	const { avisar } = useLoja();
	const [aberto, setAberto] = useState<string | null>(null);
	const [parando, setParando] = useState<ItemFila | null>(null);
	if (!fila.length) return null;
	const agora = Date.now();
	const feitos = fila.filter((i) => !pendente(i)).length;
	const parar = (i: ItemFila, adiar: boolean) =>
		void api.pararAtualizacao(i.id, adiar).then(setFila, (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }));
	return (
		<section className="grupo fila">
			<header>
				<h2>{feitos === fila.length ? 'Fila terminada' : `Atualizando, ${feitos} de ${fila.length} prontos`}</h2>
				{feitos > 0 && (
					<button className="botao" onClick={() => void api.limparFila().then(setFila)}>
						Tirar os terminados
					</button>
				)}
			</header>
			<p className="fraco">Pode trocar de aba ou fechar a janela: a fila continua, e o resto do app fica livre.</p>
			{fila.map((i) => {
				const [tom, nome] = ESTADO[i.estado];
				const demora = ativo(i) && i.comecou !== null && agora - i.comecou > DEMORA;
				return (
					<div key={i.id}>
						<div className="linha">
							{ativo(i) && <Loader2 className="gira" size={17} aria-hidden />}
							<div className="linha-texto">
								<strong>{i.nome}</strong>
								<p>
									{i.de} para {i.para}
									{i.comecou && `, ${tempo(i, agora)}`}
								</p>
								{i.texto && <p>{i.texto}</p>}
								{demora && (
									<p className="texto-atencao">
										Está demorando. Veja se há uma janela do instalador esperando um clique, ou pule este programa.
									</p>
								)}
							</div>
							<Etiqueta tom={tom}>{nome}</Etiqueta>
							{i.log && (
								<button className="botao" aria-expanded={aberto === i.id} onClick={() => setAberto(aberto === i.id ? null : i.id)}>
									Log
								</button>
							)}
							{i.estado === 'esperando' && (
								<button className="botao" onClick={() => parar(i, false)}>
									Tirar da fila
								</button>
							)}
							{ativo(i) && (
								<button className="botao" onClick={() => setParando(i)}>
									Pular
								</button>
							)}
						</div>
						{aberto === i.id && <pre className="log curto">{i.log}</pre>}
					</div>
				);
			})}
			{parando && (
				<Dialogo
					titulo={`Pular ${parando.nome}?`}
					confirmar="Parar este e seguir"
					aoFechar={() => setParando(null)}
					aoConfirmar={() => parar(parando, false)}
				>
					{parando.estado === 'baixando' ? (
						<p>Ainda está baixando, então nada mudou no programa. Ele fica na versão {parando.de}.</p>
					) : (
						<p>
							O instalador já começou. O app para ele, confere o que ficou e, se o programa tiver saído do PC, instala de novo a versão{' '}
							{parando.de}. Se só estiver lento, vale esperar.
						</p>
					)}
					<button
						className="botao"
						onClick={() => {
							parar(parando, true);
							setParando(null);
						}}
					>
						Deixar para o fim da fila
					</button>
				</Dialogo>
			)}
		</section>
	);
}
