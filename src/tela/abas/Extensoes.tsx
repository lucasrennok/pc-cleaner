import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { Extensao } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import {
	BarraSelecao,
	Busca,
	Cabecalho,
	Conteudo,
	dataCurta,
	Dialogo,
	Etiqueta,
	ListaConfirmacao,
	Marcador,
	useOrdem,
	useSelecao,
} from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const SUGESTAO: Record<Extensao['sugestao'], ['calmo' | 'certo' | 'atencao' | 'perigo', string]> = {
	manter: ['certo', 'Manter'],
	opcional: ['calmo', 'Opcional'],
	remover: ['perigo', 'Remover'],
	avaliar: ['atencao', 'Avaliar'],
};

const SEGURANCA: Record<Extensao['seguranca']['nivel'], ['calmo' | 'certo' | 'atencao' | 'perigo', string]> = {
	ok: ['certo', 'Sem alerta'],
	avaliar: ['atencao', 'Avaliar por segurança'],
	perigo: ['perigo', 'Risco de segurança'],
	semdados: ['calmo', 'Não conferida'],
};
const FILTROS = {
	seguranca: ['Avaliar por segurança', (e: Extensao) => e.seguranca.nivel === 'avaliar' || e.seguranca.nivel === 'perigo'],
	nova: ['Atualização disponível', (e: Extensao) => e.nova !== null],
} as const;

export function Extensoes() {
	const { dados, mudar, mudando } = useLoja();
	const [filtro, setFiltro] = useState<keyof typeof FILTROS | null>(null);
	const [busca, setBusca] = useState('');
	const [confirmando, setConfirmando] = useState<string[] | null>(null);
	const todas = dados.extensoes ?? [];
	const visiveis = todas.filter(
		(e) => `${e.nome} ${e.id} ${e.descricao}`.toLowerCase().includes(busca.toLowerCase()) && (!filtro || FILTROS[filtro][1](e)),
	);
	const o = useOrdem(
		visiveis,
		{
			nome: (e) => e.nome,
			sugestao: (e) => ['remover', 'avaliar', 'opcional', 'manter'].indexOf(e.sugestao),
			seguranca: (e) => ['perigo', 'avaliar', 'semdados', 'ok'].indexOf(e.seguranca.nivel),
			tamanho: (e) => e.bytes,
			data: (e) => e.atualizadaEm,
		},
		['tamanho', -1],
	);
	const comNova = todas.filter((e) => e.nova);
	const atualizar = (ids: string[]) =>
		mudar(
			'Atualizando extensões',
			() => api.atualizarExtensao(ids),
			(r) => plural(r.feitos, 'extensão atualizada', 'extensões atualizadas'),
			'extensoes',
		);
	const sel = useSelecao(todas.map((e) => e.id));

	return (
		<>
			<Cabecalho
				titulo="Extensões do VS Code"
				texto="O que cada uma faz, se vale manter, se é segura e se há versão nova na loja."
				chaves={['extensoes']}
			/>
			<Conteudo chave="extensoes" dados={dados.extensoes} vazio="Não encontrei extensões do VS Code neste PC.">
				{todas.length > 0 && todas.every((e) => e.seguranca.nivel === 'semdados') && (
					<p className="texto-atencao">Não deu para falar com a loja do VS Code, então a segurança e as versões não foram conferidas.</p>
				)}
				<div className="filtros">
					<Busca valor={busca} aoMudar={setBusca} rotulo="Buscar extensão" />
					<button
						className="botao"
						onClick={() =>
							sel.definir(
								todas.filter((e) => e.sugestao === 'remover').map((e) => e.id),
								true,
							)
						}
					>
						Marcar as sugeridas para remover
					</button>
					{(Object.entries(FILTROS) as [keyof typeof FILTROS, (typeof FILTROS)[keyof typeof FILTROS]][]).map(([k, [nome, serve]]) => {
						const n = todas.filter(serve).length;
						return n ? (
							<button key={k} className="botao" aria-pressed={filtro === k} onClick={() => setFiltro(filtro === k ? null : k)}>
								{nome} ({n})
							</button>
						) : null;
					})}
					{comNova.length > 0 && (
						<button className="botao" disabled={!!mudando} onClick={() => void atualizar(comNova.map((e) => e.id))}>
							Atualizar todas
						</button>
					)}
				</div>
				<table>
					<thead>
						<tr>
							<th className="col-marca">
								<span className="so-leitor">Marcar</span>
							</th>
							{o.th('nome', 'Extensão')}
							{o.th('sugestao', 'Sugestão')}
							{o.th('seguranca', 'Segurança')}
							{o.th('tamanho', 'Tamanho', true)}
							{o.th('data', 'Instalada em')}
							<th />
						</tr>
					</thead>
					<tbody>
						{o.lista.map((e) => {
							const [tom, rotulo] = SUGESTAO[e.sugestao];
							const [tomSeg, seg] = SEGURANCA[e.seguranca.nivel];
							return (
								<tr key={e.id}>
									<td>
										<Marcador rotulo={e.nome} marcado={sel.tem(e.id)} aoMudar={() => sel.alternar(e.id)} />
									</td>
									<td>
										<strong>{e.nome}</strong> <span className="fraco">{e.versao}</span>
										<p>{e.motivo || e.descricao}</p>
										<p className="caminho">{e.id}</p>
										{e.nova && <Etiqueta tom="atencao">Atualização disponível: {e.nova}</Etiqueta>}
									</td>
									<td>
										<Etiqueta tom={tom}>{rotulo}</Etiqueta>
									</td>
									<td>
										<Etiqueta tom={tomSeg}>{seg}</Etiqueta>
										{e.seguranca.motivos.map((m) => (
											<p key={m}>{m}</p>
										))}
									</td>
									<td className="numero">{tamanho(e.bytes)}</td>
									<td>{dataCurta(e.atualizadaEm)}</td>
									<td className="direita acoes-linha">
										{e.nova && (
											<button className="botao" disabled={!!mudando} onClick={() => void atualizar([e.id])}>
												Atualizar
											</button>
										)}
										<button className="botao" onClick={() => setConfirmando([e.id])}>
											Remover
										</button>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</Conteudo>
			<BarraSelecao
				texto={sel.ids.length ? plural(sel.ids.length, 'extensão marcada', 'extensões marcadas') : null}
				acao="Remover"
				icone={<Trash2 size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setConfirmando(sel.ids)}
			/>
			{confirmando && (
				<Dialogo
					titulo={`Remover ${plural(confirmando.length, 'extensão', 'extensões')}?`}
					confirmar="Remover"
					aoFechar={() => setConfirmando(null)}
					aoConfirmar={() =>
						void mudar(
							'Removendo extensões',
							() => api.removerExtensoes(confirmando),
							(r) => plural(r.feitos, 'extensão removida', 'extensões removidas'),
							'extensoes',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={todas.filter((e) => confirmando.includes(e.id)).map((e) => ({ nome: e.nome, detalhe: e.versao }))} />
					<p>O nome e a versão ficam no backup. Restaurar baixa a mesma versão de novo.</p>
				</Dialogo>
			)}
		</>
	);
}
