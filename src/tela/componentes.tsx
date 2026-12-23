import {
	AlertTriangle,
	ArrowDown,
	ArrowUp,
	CheckCircle2,
	ChevronDown,
	ChevronsUpDown,
	CircleHelp,
	FolderOpen,
	Loader2,
	Search,
	ShieldCheck,
	X,
} from 'lucide-react';
import { Component, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ItemSeguranca } from '../compartilhado/tipos.ts';
import { AJUDA } from './ajuda.ts';
import { api } from './api.ts';
import type { Aba } from './abas.ts';
import { AbaAtual, useLoja, type Chave } from './loja.tsx';

export const dataCurta = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');

export function Cabecalho({
	titulo,
	texto,
	chaves,
	rotulo = 'Analisar',
	children,
}: {
	titulo: string;
	texto: string;
	chaves?: Chave[];
	rotulo?: string;
	children?: ReactNode;
}) {
	const { analisar, lendo, dados, mudando } = useLoja();
	const aba = useContext(AbaAtual);
	const ajuda = Object.hasOwn(AJUDA, aba) ? AJUDA[aba as Aba] : null;
	const [explicando, setExplicando] = useState(false);
	const ocupado = chaves?.some((c) => lendo.has(c)) ?? false;
	return (
		<header className="cabecalho">
			<div>
				<div className="titulo">
					<h1>{titulo}</h1>
					{ajuda && (
						<button className="o-que-e" aria-expanded={explicando} onClick={() => setExplicando(!explicando)}>
							<CircleHelp size={16} aria-hidden />O que é isso?
						</button>
					)}
				</div>
				<p>{texto}</p>
				{ajuda && explicando && (
					<dl className="explicacao">
						<dt>Para que serve</dt>
						<dd>{ajuda.para}</dd>
						<dt>Quando usar</dt>
						<dd>{ajuda.quando}</dd>
						<dt>Tem risco?</dt>
						<dd>{ajuda.risco}</dd>
					</dl>
				)}
			</div>
			<div className="acoes">
				{children}
				{chaves && (
					<button
						className={dados[chaves[0]!] ? 'botao' : 'botao principal'}
						disabled={ocupado || !!mudando}
						onClick={() => void analisar(...chaves)}
					>
						{ocupado ? <Loader2 className="gira" size={16} /> : <Search size={16} />}
						{ocupado ? 'Analisando' : dados[chaves[0]!] ? 'Analisar de novo' : rotulo}
					</button>
				)}
			</div>
		</header>
	);
}

/** Mostra o conteúdo só depois da análise; antes, diz o que fazer. */
export function Conteudo<T>({
	chave,
	dados,
	vazio,
	children,
}: {
	chave: Chave;
	dados: T[] | undefined;
	vazio: string;
	children: ReactNode;
}) {
	const { lendo, progresso } = useLoja();
	if (lendo.has(chave) && !dados)
		return (
			<div className="vazio">
				<Loader2 className="gira" size={22} />
				<p>Analisando. Nada é apagado nesta etapa.</p>
				<p className="caminho">{progresso}</p>
			</div>
		);
	if (!dados)
		return (
			<div className="vazio">
				<p>Clique em analisar para ver a lista. Nada é apagado sem você confirmar.</p>
			</div>
		);
	if (!dados.length)
		return (
			<div className="vazio">
				<CheckCircle2 size={22} />
				<p>{vazio}</p>
			</div>
		);
	return <>{children}</>;
}

type Valor = string | number | boolean | null | undefined;
const comparar = (a: Valor, b: Valor) =>
	typeof a === 'string' && typeof b === 'string'
		? a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
		: Number(a) - Number(b);

/** Ordena uma lista por qualquer coluna. Clicar de novo inverte, e o que não tem valor fica sempre no fim. */
export function useOrdem<T, C extends string>(lista: T[], colunas: Record<C, (x: T) => Valor>, inicial?: [NoInfer<C>, 1 | -1]) {
	const [ordem, setOrdem] = useState<[C, 1 | -1] | null>(inicial ?? null);
	const valor = ordem && colunas[ordem[0]];
	const vazio = (v: Valor) => v === null || v === undefined || v === '';
	const ordenada = valor
		? [...lista].sort((a, b) => {
				const [x, y] = [valor(a), valor(b)];
				return Number(vazio(x)) - Number(vazio(y)) || (vazio(x) ? 0 : comparar(x, y) * ordem[1]);
			})
		: lista;
	const clicar = (c: C) => {
		if (ordem?.[0] === c) setOrdem([c, ordem[1] === 1 ? -1 : 1]);
		// Texto começa do A; números, tamanhos e datas começam do maior.
		else setOrdem([c, lista.some((x) => typeof colunas[c](x) === 'string') ? 1 : -1]);
	};
	const seta = (c: C) =>
		ordem?.[0] !== c ? (
			<ChevronsUpDown size={13} aria-hidden />
		) : ordem[1] === 1 ? (
			<ArrowUp size={13} aria-hidden />
		) : (
			<ArrowDown size={13} aria-hidden />
		);
	return {
		lista: ordenada,
		/** Cabeçalho de tabela que ordena. */
		th: (c: C, rotulo: string, direita = false) => (
			<th className={direita ? 'direita' : undefined} aria-sort={ordem?.[0] !== c ? 'none' : ordem[1] === 1 ? 'ascending' : 'descending'}>
				<button className="ordenar" onClick={() => clicar(c)}>
					{rotulo}
					{seta(c)}
				</button>
			</th>
		),
		/** O mesmo para listas sem cabeçalho. */
		seletor: (rotulos: Record<C, string>) => (
			<span className="ordenar-por">
				<select aria-label="Ordenar por" value={ordem?.[0] ?? ''} onChange={(e) => clicar(e.target.value as C)}>
					{!ordem && <option value="">Ordenar por</option>}
					{(Object.entries(rotulos) as [C, string][]).map(([c, r]) => (
						<option key={c} value={c}>
							{r}
						</option>
					))}
				</select>
				{ordem && (
					<button className="icone" aria-label="Inverter a ordem" title="Inverter a ordem" onClick={() => clicar(ordem[0])}>
						{seta(ordem[0])}
					</button>
				)}
			</span>
		),
	};
}

/** Itens marcados. Esquece sozinho os que saíram da lista. */
export function useSelecao(disponiveis: string[]) {
	const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
	const { mudancas } = useLoja();
	useEffect(() => setMarcados(new Set()), [mudancas]);
	const chave = disponiveis.join();
	const ids = useMemo(() => {
		const validos = new Set(disponiveis);
		return [...marcados].filter((id) => validos.has(id));
	}, [marcados, chave]);
	return {
		ids,
		tem: (id: string) => ids.includes(id),
		alternar: (id: string) => setMarcados(new Set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])),
		definir: (alvo: string[], marcar: boolean) => setMarcados(new Set(marcar ? [...ids, ...alvo] : ids.filter((x) => !alvo.includes(x)))),
		limpar: () => setMarcados(new Set()),
	};
}

export function Marcador({
	marcado,
	parcial = false,
	bloqueado = false,
	rotulo,
	aoMudar,
}: {
	marcado: boolean;
	parcial?: boolean;
	bloqueado?: boolean;
	rotulo: string;
	aoMudar(): void;
}) {
	const ref = useRef<HTMLInputElement>(null);
	useEffect(() => {
		if (ref.current) ref.current.indeterminate = parcial;
	}, [parcial]);
	return <input ref={ref} type="checkbox" aria-label={rotulo} checked={marcado} disabled={bloqueado} onChange={aoMudar} />;
}

export function Busca({ valor, aoMudar, rotulo }: { valor: string; aoMudar(v: string): void; rotulo: string }) {
	return (
		<label className="busca">
			<Search size={15} aria-hidden />
			<input type="search" value={valor} placeholder={rotulo} aria-label={rotulo} onChange={(e) => aoMudar(e.target.value)} />
		</label>
	);
}

export function Abrir({ id }: { id: string }) {
	return (
		<button
			className="icone"
			title="Mostrar no Explorador"
			aria-label="Mostrar no Explorador"
			onClick={() => void api.mostrarNoExplorador(id)}
		>
			<FolderOpen size={16} />
		</button>
	);
}

export const Etiqueta = ({ tom, children }: { tom: 'calmo' | 'certo' | 'atencao' | 'perigo'; children: ReactNode }) => (
	<span className={`etiqueta ${tom}`}>{children}</span>
);

/** Barra fixa no rodapé: aparece quando há algo marcado. */
export function BarraSelecao({
	texto,
	acao,
	icone,
	aoAgir,
	aoLimpar,
	children,
}: {
	texto: string | null;
	acao: string;
	icone: ReactNode;
	aoAgir(): void;
	aoLimpar(): void;
	children?: ReactNode;
}) {
	const { mudando } = useLoja();
	if (!texto) return null;
	return (
		<div className="barra-selecao" role="status">
			<span>{texto}</span>
			<button className="botao" disabled={!!mudando} onClick={aoLimpar}>
				Desmarcar
			</button>
			{children}
			<button className="botao principal" disabled={!!mudando} onClick={aoAgir}>
				{icone}
				{acao}
			</button>
		</div>
	);
}

export function Dialogo({
	titulo,
	confirmar,
	cancelar = 'Cancelar',
	perigoso = false,
	fechaSozinho = true,
	aoConfirmar,
	aoFechar,
	children,
}: {
	titulo: string;
	confirmar: string;
	cancelar?: string;
	perigoso?: boolean;
	/** Falso quando quem usa decide a hora de fechar. */
	fechaSozinho?: boolean;
	aoConfirmar(): void;
	aoFechar(): void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => void ref.current?.showModal(), []);
	return (
		<dialog ref={ref} onClose={aoFechar} aria-labelledby="titulo-dialogo">
			<h2 id="titulo-dialogo">{titulo}</h2>
			<div className="dialogo-corpo">{children}</div>
			<div className="acoes">
				<button className="botao" autoFocus onClick={() => ref.current?.close()}>
					{cancelar}
				</button>
				<button
					className={`botao ${perigoso ? 'perigo' : 'principal'}`}
					onClick={() => {
						aoConfirmar();
						if (fechaSozinho) ref.current?.close();
					}}
				>
					{confirmar}
				</button>
			</div>
		</dialog>
	);
}

/** Uma janela com conteúdo livre. Quem usa decide quando fecha. */
export function Janela({ titulo, aoFechar, children }: { titulo: string; aoFechar(): void; children: ReactNode }) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => void ref.current?.showModal(), []);
	return (
		<dialog ref={ref} onClose={aoFechar} aria-label={titulo}>
			<h2>{titulo}</h2>
			{children}
		</dialog>
	);
}

const recolhidas = new Set<string>();
/** Uma parte da aba que dá para recolher, para chegar logo na próxima. Lembra até o app fechar. */
export function Secao({
	titulo,
	conta,
	primeira = false,
	children,
}: {
	titulo: string;
	conta?: number;
	primeira?: boolean;
	children: ReactNode;
}) {
	const aba = useContext(AbaAtual);
	const chave = `${aba}:${titulo}`;
	const [aberta, setAberta] = useState(!recolhidas.has(chave));
	return (
		<details
			className={`secao-aba ${primeira ? 'primeira' : ''}`}
			open={aberta}
			onToggle={(e) => {
				const sim = e.currentTarget.open;
				if (sim) recolhidas.delete(chave);
				else recolhidas.add(chave);
				setAberta(sim);
			}}
		>
			<summary>
				<h2>{titulo}</h2>
				{conta !== undefined && <span className="fraco">{conta.toLocaleString('pt-BR')}</span>}
				<span className="recolher">
					{aberta ? 'Recolher' : 'Mostrar'}
					<ChevronDown size={16} aria-hidden />
				</span>
			</summary>
			{children}
		</details>
	);
}

/** Um grupo com cabeçalho próprio, que também recolhe. */
export function Grupo({ nome, cabecalho, children }: { nome: string; cabecalho: ReactNode; children: ReactNode }) {
	const aba = useContext(AbaAtual);
	const chave = `${aba}:${nome}`;
	const [aberto, setAberto] = useState(!recolhidas.has(chave));
	const alternar = () => {
		if (aberto) recolhidas.add(chave);
		else recolhidas.delete(chave);
		setAberto(!aberto);
	};
	return (
		<section className="grupo">
			<header>
				{cabecalho}
				<button
					className="icone recolher-grupo"
					aria-expanded={aberto}
					aria-label={`${aberto ? 'Recolher' : 'Mostrar'} ${nome}`}
					title={aberto ? 'Recolher' : 'Mostrar'}
					onClick={alternar}
				>
					<ChevronDown size={17} aria-hidden />
				</button>
			</header>
			<div hidden={!aberto}>{children}</div>
		</section>
	);
}

/** Lista resumida do que vai ser mudado, para a confirmação. */
export function ListaConfirmacao({ itens }: { itens: { nome: string; detalhe?: string }[] }) {
	return (
		<ul className="lista-confirmacao">
			{itens.slice(0, 100).map((i, n) => (
				<li key={n}>
					<span>{i.nome}</span>
					{i.detalhe && <span className="fraco">{i.detalhe}</span>}
				</li>
			))}
			{itens.length > 100 && <li className="fraco">e mais {itens.length - 100}</li>}
		</ul>
	);
}

export function FaixaAviso() {
	const { aviso, fecharAviso, emCurso, progresso } = useLoja();
	if (emCurso.size)
		return (
			<div className="faixa" role="status">
				<Loader2 className="gira" size={18} />
				<div>
					<strong>{[...emCurso.values()].join('. ')}</strong>
					<p className="caminho">{progresso}</p>
				</div>
			</div>
		);
	if (!aviso) return null;
	return (
		<div className={`faixa ${aviso.tipo}`} role={aviso.tipo === 'erro' ? 'alert' : 'status'}>
			{aviso.tipo === 'certo' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
			<div>
				<strong>{aviso.titulo}</strong>
				{aviso.linhas.slice(0, 8).map((l, i) => (
					<p key={i}>{l}</p>
				))}
				{aviso.linhas.length > 8 && <p>E mais {aviso.linhas.length - 8}.</p>}
			</div>
			<button className="icone" aria-label="Fechar aviso" onClick={fecharAviso}>
				<X size={16} />
			</button>
		</div>
	);
}

/** Oferece reabrir como administrador, só quando há itens que dependem disso. */
export function PedirAdmin({ quando, texto }: { quando: boolean; texto?: string }) {
	const { estado, avisar } = useLoja();
	if (!quando || estado.administrador) return null;
	const reabrir = () => api.reabrirComoAdministrador().catch((e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }));
	return (
		<div className="nota">
			<ShieldCheck size={18} />
			<p>{texto ?? 'Alguns itens são do sistema e só podem ser mudados com o app aberto como administrador.'}</p>
			<button className="botao" onClick={() => void reabrir()}>
				Reabrir como administrador
			</button>
		</div>
	);
}

/** Se uma aba quebrar, mostra o erro nela em vez de deixar a janela em branco. */
export class Contencao extends Component<{ children: ReactNode }, { erro: Error | null }> {
	override state = { erro: null as Error | null };
	static getDerivedStateFromError(erro: Error) {
		return { erro };
	}
	override componentDidCatch(erro: Error) {
		void api.registrarErroDaTela(erro.stack ?? erro.message);
	}
	override render() {
		if (!this.state.erro) return this.props.children;
		return (
			<div className="vazio">
				<AlertTriangle size={22} />
				<p>Esta aba parou de funcionar. O erro foi salvo na aba Erros. Troque de aba para continuar.</p>
				<p className="caminho">{this.state.erro.message}</p>
			</div>
		);
	}
}

export function Campo({ nome, texto, children }: { nome: string; texto: string; children: ReactNode }) {
	return (
		<label className="campo">
			<span>
				<strong>{nome}</strong>
				<p>{texto}</p>
			</span>
			{children}
		</label>
	);
}

const SITUACAO = { atencao: ['atencao', 'Atenção'], info: ['calmo', 'Informação'], ok: ['certo', 'Certo'] } as const;
const ORDEM = Object.keys(SITUACAO);

/** Lista de verificações, com o que precisa de atenção primeiro. */
export function TabelaVerificacoes({ itens }: { itens: ItemSeguranca[] }) {
	const o = useOrdem(itens, { nome: (i) => i.nome, situacao: (i) => ORDEM.indexOf(i.situacao), valor: (i) => i.valor }, ['situacao', 1]);
	return (
		<table>
			<thead>
				<tr>
					{o.th('nome', 'Verificação')}
					{o.th('situacao', 'Situação')}
					{o.th('valor', 'Resultado')}
				</tr>
			</thead>
			<tbody>
				{o.lista.map((i) => (
					<tr key={i.nome}>
						<td>
							<strong>{i.nome}</strong>
							<p>{i.explicacao}</p>
						</td>
						<td>
							<Etiqueta tom={SITUACAO[i.situacao][0]}>{SITUACAO[i.situacao][1]}</Etiqueta>
						</td>
						<td className="multilinha">
							{i.valor}
							{i.abrir && (
								<button className="botao" onClick={() => void api.abrirNoWindows(i.abrir!)}>
									Abrir no Windows
								</button>
							)}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
