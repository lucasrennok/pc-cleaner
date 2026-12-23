import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { TipoRegistro } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import {
	BarraSelecao,
	Cabecalho,
	Conteudo,
	Dialogo,
	Etiqueta,
	ListaConfirmacao,
	Marcador,
	PedirAdmin,
	useOrdem,
	useSelecao,
} from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

export function Inicializacao() {
	const { dados, mudar, mudando, estado } = useLoja();
	const [removendo, setRemovendo] = useState<string[] | null>(null);
	const itens = dados.inicializacao ?? [];
	const pode = (i: (typeof itens)[number]) =>
		(!i.precisaAdmin || estado.administrador || estado.demonstracao) && (i.risco !== 'protegido' || estado.config.mostrarProtegidos);
	const sel = useSelecao(itens.filter(pode).map((i) => i.id));
	const marcados = itens.filter((i) => sel.tem(i.id));
	const sobras = itens.filter((i) => !i.existe);
	const o = useOrdem(itens, {
		nome: (i) => i.nome,
		origem: (i) => i.origem,
		situacao: (i) => (i.resto ? 'Sobra' : i.ativo ? 'Ativado' : 'Desativado'),
	});
	const alternar = (ids: string[], ativar: boolean) =>
		void mudar(
			ativar ? 'Ativando' : 'Desativando',
			() => api.mudarInicializacao(ids, ativar),
			(r) =>
				ativar
					? plural(r.feitos, 'programa volta a abrir com o Windows', 'programas voltam a abrir com o Windows')
					: plural(r.feitos, 'programa não abre mais com o Windows', 'programas não abrem mais com o Windows'),
			'inicializacao',
		);
	return (
		<>
			<Cabecalho
				titulo="Inicialização"
				texto="O que abre junto com o Windows. Desativar deixa na lista, para ativar quando quiser. Remover tira da lista. Nenhum dos dois desinstala."
				chaves={['inicializacao']}
			/>
			<PedirAdmin quando={itens.some((i) => i.precisaAdmin)} />
			<Conteudo chave="inicializacao" dados={dados.inicializacao} vazio="Nenhum programa abre com o Windows.">
				{sobras.length > 0 && (
					<div className="nota">
						<p>{plural(sobras.length, 'item é de um programa que já saiu', 'itens são de programas que já saíram')} do PC. Pode remover.</p>
						<button
							className="botao"
							disabled={!sobras.some(pode)}
							onClick={() =>
								sel.definir(
									sobras.filter(pode).map((i) => i.id),
									true,
								)
							}
						>
							Marcar as sobras
						</button>
					</div>
				)}
				<table>
					<thead>
						<tr>
							<th className="col-marca">
								<span className="so-leitor">Marcar</span>
							</th>
							{o.th('nome', 'Programa')}
							{o.th('origem', 'Onde está')}
							{o.th('situacao', 'Situação')}
							<th />
						</tr>
					</thead>
					<tbody>
						{o.lista.map((i) => (
							<tr key={i.id}>
								<td>
									<Marcador rotulo={i.nome} marcado={sel.tem(i.id)} bloqueado={!pode(i)} aoMudar={() => sel.alternar(i.id)} />
								</td>
								<td>
									<strong>{i.nome}</strong>
									<p className="caminho" title={i.caminho}>
										{i.caminho}
									</p>
									{!i.existe && (
										<Etiqueta tom="atencao">{i.resto ? 'Sobra de um programa que já saiu' : 'O programa não existe mais'}</Etiqueta>
									)}
									{i.risco === 'protegido' && <Etiqueta tom="calmo">Protegido</Etiqueta>}
								</td>
								<td>{i.origem}</td>
								<td>{i.resto ? '' : i.ativo ? 'Ativado' : <span className="fraco">Desativado</span>}</td>
								<td className="direita acoes-linha">
									{!i.resto && (i.ativo || i.existe) && (
										<button className="botao" disabled={!pode(i) || !!mudando} onClick={() => alternar([i.id], !i.ativo)}>
											{i.ativo ? 'Desativar' : 'Ativar'}
										</button>
									)}
									<button className="botao" disabled={!pode(i) || !!mudando} onClick={() => setRemovendo([i.id])}>
										Remover
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</Conteudo>
			<BarraSelecao
				texto={sel.ids.length ? plural(sel.ids.length, 'programa marcado', 'programas marcados') : null}
				acao="Remover"
				icone={<Trash2 size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setRemovendo(sel.ids)}
			>
				{marcados.some((i) => !i.resto && i.ativo) && (
					<button
						className="botao"
						disabled={!!mudando}
						onClick={() =>
							alternar(
								marcados.filter((i) => !i.resto && i.ativo).map((i) => i.id),
								false,
							)
						}
					>
						Desativar
					</button>
				)}
				{marcados.some((i) => !i.resto && i.existe && !i.ativo) && (
					<button
						className="botao"
						disabled={!!mudando}
						onClick={() =>
							alternar(
								marcados.filter((i) => !i.resto && i.existe && !i.ativo).map((i) => i.id),
								true,
							)
						}
					>
						Ativar
					</button>
				)}
			</BarraSelecao>
			{removendo && (
				<Dialogo
					titulo={`Remover ${plural(removendo.length, 'programa', 'programas')} da inicialização?`}
					confirmar="Remover com backup"
					aoFechar={() => setRemovendo(null)}
					aoConfirmar={() =>
						void mudar(
							'Removendo da inicialização',
							() => api.removerInicializacao(removendo),
							(r) => plural(r.feitos, 'programa removido da inicialização', 'programas removidos da inicialização'),
							'inicializacao',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={itens.filter((i) => removendo.includes(i.id)).map((i) => ({ nome: i.nome }))} />
					<p>
						Sai da lista e não abre mais com o Windows. O programa continua instalado. Para voltar, restaure o backup. Se só quer que pare
						de abrir por enquanto, use Desativar.
					</p>
				</Dialogo>
			)}
		</>
	);
}

const TIPOS: Record<TipoRegistro, string> = {
	desinstalador: 'Programa que já saiu',
	inicializacao: 'Inicialização',
	apppath: 'Atalho de programa',
	path: 'PATH',
	firewall: 'Regra de firewall',
};

export function Registro() {
	const { dados, mudar, estado } = useLoja();
	const [confirmando, setConfirmando] = useState(false);
	const itens = dados.registro ?? [];
	const livres = itens.filter((i) => !i.precisaAdmin || estado.administrador).map((i) => i.id);
	const sel = useSelecao(livres);
	const todos = sel.ids.length === livres.length && livres.length > 0;
	const o = useOrdem(itens, { nome: (i) => i.nome, tipo: (i) => TIPOS[i.tipo], alvo: (i) => i.alvo });
	return (
		<>
			<Cabecalho
				titulo="Registro"
				texto="Só entradas que apontam para arquivos que não existem mais. É organização: não deixa o PC mais rápido."
				chaves={['registro']}
			/>
			<PedirAdmin quando={itens.some((i) => i.precisaAdmin)} />
			<Conteudo chave="registro" dados={dados.registro} vazio="Nenhuma entrada quebrada.">
				<table>
					<thead>
						<tr>
							<th className="col-marca">
								<Marcador
									rotulo="Marcar tudo"
									marcado={todos}
									parcial={sel.ids.length > 0 && !todos}
									bloqueado={!livres.length}
									aoMudar={() => sel.definir(livres, !todos)}
								/>
							</th>
							{o.th('nome', 'Entrada')}
							{o.th('tipo', 'Tipo')}
						</tr>
					</thead>
					<tbody>
						{o.lista.map((i) => (
							<tr key={i.id}>
								<td>
									<Marcador rotulo={i.nome} marcado={sel.tem(i.id)} bloqueado={!livres.includes(i.id)} aoMudar={() => sel.alternar(i.id)} />
								</td>
								<td>
									<strong>{i.nome}</strong>
									<p className="caminho" title={i.local}>
										{i.alvo}
									</p>
								</td>
								<td>{TIPOS[i.tipo]}</td>
							</tr>
						))}
					</tbody>
				</table>
			</Conteudo>
			<BarraSelecao
				texto={sel.ids.length ? plural(sel.ids.length, 'entrada marcada', 'entradas marcadas') : null}
				acao="Remover"
				icone={<Trash2 size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setConfirmando(true)}
			/>
			{confirmando && (
				<Dialogo
					titulo={`Remover ${plural(sel.ids.length, 'entrada', 'entradas')} do registro?`}
					confirmar="Remover com backup"
					aoFechar={() => setConfirmando(false)}
					aoConfirmar={() =>
						void mudar(
							'Removendo do registro',
							() => api.limparRegistro(sel.ids),
							(r) => plural(r.feitos, 'entrada removida', 'entradas removidas'),
							'registro',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={itens.filter((i) => sel.tem(i.id)).map((i) => ({ nome: i.nome, detalhe: TIPOS[i.tipo] }))} />
					<p>Cada entrada é conferida de novo e copiada para o backup antes de sair.</p>
				</Dialogo>
			)}
		</>
	);
}
