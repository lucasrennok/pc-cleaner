import { CircleArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { Atualizacao, OrigemAtualizacao } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import {
	BarraSelecao,
	Cabecalho,
	Conteudo,
	Dialogo,
	Etiqueta,
	Grupo,
	ListaConfirmacao,
	Marcador,
	useOrdem,
	useSelecao,
} from '../componentes.tsx';
import { FilaAtualizacao, useFila } from '../FilaAtualizacao.tsx';
import { useLoja } from '../loja.tsx';

const GRUPOS: [Atualizacao['origem'], string, string][] = [
	['windows', 'Windows', 'O Windows não tem atualizações pendentes.'],
	['suporte', 'Versões sem suporte', 'Nenhuma ferramenta conhecida está fora do suporte.'],
	['programa', 'Programas', 'Os programas que o winget conhece estão em dia.'],
];

/** De onde o arquivo vem, segundo o catálogo, para a pessoa conferir antes de aceitar. */
function Origem({ id }: { id: string }) {
	const [o, setO] = useState<OrigemAtualizacao | null>(null);
	const [erro, setErro] = useState('');
	useEffect(() => void api.origemAtualizacao(id).then(setO, (e: Error) => setErro(e.message)), [id]);
	if (erro) return <p className="texto-atencao">{erro}</p>;
	if (!o) return <p className="fraco">Perguntando ao catálogo</p>;
	return (
		<dl className="origem">
			<div>
				<dt>Quem publica</dt>
				<dd>{o.editor || 'Não informado'}</dd>
			</div>
			<div>
				<dt>Site</dt>
				<dd>{o.site || 'Não informado'}</dd>
			</div>
			<div>
				<dt>Arquivo</dt>
				<dd>
					{o.arquivo || 'Não informado'}
					{o.arquivo && !o.mesmoSite && <p>Vem de um endereço diferente do site. É comum, como no GitHub, mas vale olhar.</p>}
				</dd>
			</div>
			<div>
				<dt>Código esperado</dt>
				<dd>{o.codigo || 'Não informado'}</dd>
			</div>
		</dl>
	);
}

export function Atualizacoes() {
	const { dados, mudar, mudando, avisar } = useLoja();
	const { fila, setFila } = useFila();
	const [origem, setOrigem] = useState<string | null>(null);
	const [confirmando, setConfirmando] = useState(false);
	const d = dados.atualizacoes;
	const itens = d?.itens ?? [];
	const naFila = new Set(fila.filter((i) => ['esperando', 'baixando', 'instalando'].includes(i.estado)).map((i) => i.id));
	const o = useOrdem(itens, { importante: (i) => (i.importante ? 0 : 1), nome: (i) => i.nome }, ['importante', 1]);
	const sel = useSelecao(itens.filter((i) => i.automatica && !naFila.has(i.id)).map((i) => i.id));
	const importantes = itens.filter((i) => i.importante && i.automatica && !naFila.has(i.id)).map((i) => i.id);

	return (
		<>
			<Cabecalho titulo="Atualizações" texto="Windows, programas e linguagens. Precisa de internet." chaves={['atualizacoes']}>
				<button
					className="botao"
					disabled={!!mudando}
					onClick={() =>
						void mudar(
							'Atualizando as extensões do VS Code',
							() => api.atualizarExtensoes(),
							() => 'Extensões do VS Code em dia',
							'extensoes',
						)
					}
				>
					Atualizar extensões do VS Code
				</button>
			</Cabecalho>
			<FilaAtualizacao fila={fila} setFila={setFila} />
			<Conteudo chave="atualizacoes" dados={d && [d]} vazio="">
				{d?.falhas.map((f) => (
					<p key={f} className="texto-atencao">
						Não deu para conferir. {f}
					</p>
				))}
				{importantes.length > 0 && (
					<div className="filtros">
						<button className="botao" onClick={() => sel.definir(importantes, true)}>
							Marcar as importantes
						</button>
						{o.seletor({ importante: 'Importância', nome: 'Nome' })}
					</div>
				)}
				{GRUPOS.map(([grupo, titulo, nada]) => {
					const lista = o.lista.filter((i) => i.origem === grupo);
					return (
						<Grupo
							key={grupo}
							nome={titulo}
							cabecalho={
								<>
									<h2>{titulo}</h2>
									{grupo === 'windows' && lista.length > 0 && (
										<button className="botao" onClick={() => void api.abrirWindowsUpdate()}>
											Abrir Windows Update
										</button>
									)}
								</>
							}
						>
							{lista.length === 0 && <p className="linha fraco">{nada}</p>}
							{lista.map((i) => (
								<div key={i.id} className="linha">
									{grupo === 'programa' && (
										<Marcador
											rotulo={i.nome}
											marcado={sel.tem(i.id)}
											bloqueado={!i.automatica || naFila.has(i.id)}
											aoMudar={() => sel.alternar(i.id)}
										/>
									)}
									<div className="linha-texto">
										<strong>{i.nome}</strong>
										{i.nota && <p>{i.nota}</p>}
										<p>Origem: {i.fonte}</p>
										{origem === i.id && <Origem id={i.id} />}
									</div>
									{i.automatica && (
										<button className="botao" aria-expanded={origem === i.id} onClick={() => setOrigem(origem === i.id ? null : i.id)}>
											Ver origem
										</button>
									)}
									{i.importante && <Etiqueta tom="atencao">Importante</Etiqueta>}
									{i.nova && (
										<span className="numero">
											{i.atual} para {i.nova}
										</span>
									)}
								</div>
							))}
						</Grupo>
					);
				})}
			</Conteudo>
			<BarraSelecao
				texto={sel.ids.length ? plural(sel.ids.length, 'programa marcado', 'programas marcados') : null}
				acao="Atualizar"
				icone={<CircleArrowUp size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setConfirmando(true)}
			/>
			{confirmando && (
				<Dialogo
					titulo={`Atualizar ${plural(sel.ids.length, 'programa', 'programas')}?`}
					confirmar="Atualizar"
					aoFechar={() => setConfirmando(false)}
					aoConfirmar={() =>
						void api.atualizar(sel.ids).then(
							(f) => {
								setFila(f);
								sel.limpar();
							},
							(e: Error) => avisar({ tipo: 'erro', titulo: 'Nada foi atualizado', linhas: [e.message] }),
						)
					}
				>
					<ListaConfirmacao
						itens={itens.filter((i) => sel.tem(i.id)).map((i) => ({ nome: i.nome, detalhe: `${i.atual} para ${i.nova}` }))}
					/>
					<p>
						Salve seu trabalho e feche esses programas antes. Um por vez, eles são baixados do endereço que está no catálogo da Microsoft, e
						o arquivo só é instalado se o código dele bater com o publicado lá. O Windows pode pedir permissão.
					</p>
				</Dialogo>
			)}
		</>
	);
}
