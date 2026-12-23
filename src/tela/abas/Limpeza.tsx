import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { GrupoLimpeza } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import {
	Abrir,
	BarraSelecao,
	Cabecalho,
	Conteudo,
	dataCurta,
	Dialogo,
	Etiqueta,
	Grupo,
	ListaConfirmacao,
	Marcador,
	PedirAdmin,
	useOrdem,
	useSelecao,
} from '../componentes.tsx';
import { useLoja } from '../loja.tsx';
import { Guias } from './Guias.tsx';

const GRUPOS: [GrupoLimpeza, string, string][] = [
	['sistema', 'Windows', 'Temporários e caches do sistema'],
	['navegadores', 'Navegadores', 'Feche o navegador antes de limpar'],
	['programacao', 'Programação', 'Pacotes que as ferramentas baixam de novo'],
	['aplicativos', 'Aplicativos', 'Caches de programas'],
	['restos', 'Possíveis restos de programas', 'Confira um por um: pode ter save de jogo'],
	['vazias', 'Pastas vazias', 'Só organização, não liberam espaço'],
];

export function Limpeza() {
	const { dados, mudar } = useLoja();
	const itens = dados.limpeza ?? [];
	const o = useOrdem(itens, { tamanho: (i) => i.bytes, nome: (i) => i.nome, data: (i) => i.ultimaMudanca }, ['tamanho', -1]);
	const livres = itens.filter((i) => !i.bloqueio);
	const sel = useSelecao(livres.map((i) => i.id));
	const [confirmando, setConfirmando] = useState(false);
	const [semBackup, setSemBackup] = useState(false);
	const marcados = livres.filter((i) => sel.tem(i.id));
	const bytes = marcados.reduce((s, i) => s + i.bytes, 0);
	const recriaveis = marcados.filter((i) => i.recriavel);

	const limpar = () =>
		mudar(
			'Limpando',
			() => api.limpar(sel.ids, semBackup),
			(r) =>
				r.backupId
					? `${tamanho(r.bytes)} tirados do lugar. O que foi para o backup só libera espaço quando você excluir o backup.`
					: `${tamanho(r.bytes)} liberados`,
			'limpeza',
			'discos',
			'backups',
		);

	return (
		<>
			<Cabecalho titulo="Limpeza" texto="Caches, temporários e restos. Nada vem marcado: você escolhe." chaves={['limpeza', 'guias']} />
			<PedirAdmin quando={itens.some((i) => i.bloqueio?.includes('administrador'))} />
			<Conteudo chave="limpeza" dados={dados.limpeza} vazio="Não há nada para limpar.">
				<div className="filtros">{o.seletor({ tamanho: 'Tamanho', nome: 'Nome', data: 'Última mudança' })}</div>
				{GRUPOS.map(([grupo, nome, texto]) => {
					const doGrupo = o.lista.filter((i) => i.grupo === grupo);
					if (!doGrupo.length) return null;
					const ids = doGrupo.filter((i) => !i.bloqueio).map((i) => i.id);
					const n = ids.filter(sel.tem).length;
					return (
						<Grupo
							key={grupo}
							nome={nome}
							cabecalho={
								<>
									<Marcador
										rotulo={`Marcar tudo em ${nome}`}
										marcado={n > 0 && n === ids.length}
										parcial={n > 0 && n < ids.length}
										bloqueado={!ids.length}
										aoMudar={() => sel.definir(ids, n < ids.length)}
									/>
									<h2>{nome}</h2>
									<p>{texto}</p>
									<span className="numero">{tamanho(doGrupo.reduce((s, i) => s + i.bytes, 0))}</span>
								</>
							}
						>
							{doGrupo.map((i) => (
								<div key={i.id} className={`linha ${i.bloqueio ? 'bloqueada' : ''}`}>
									<Marcador rotulo={i.nome} marcado={sel.tem(i.id)} bloqueado={!!i.bloqueio} aoMudar={() => sel.alternar(i.id)} />
									<div className="linha-texto">
										<strong>{i.nome}</strong>
										<p>{i.explicacao}</p>
										<p className="caminho" title={i.caminhos.join('\n')}>
											{i.caminhos[0]}
											{i.caminhos.length > 1 && ` e mais ${i.caminhos.length - 1}`}
										</p>
									</div>
									{i.bloqueio ? (
										<Etiqueta tom="atencao">{i.bloqueio}</Etiqueta>
									) : (
										i.risco === 'atencao' && (
											<span className="fraco">{i.ultimaMudanca ? `Parada desde ${dataCurta(i.ultimaMudanca)}` : ''}</span>
										)
									)}
									<span className="numero">{tamanho(i.bytes)}</span>
									<Abrir id={i.id} />
								</div>
							))}
						</Grupo>
					);
				})}
			</Conteudo>
			<Guias />
			<BarraSelecao
				texto={marcados.length ? `${plural(marcados.length, 'item marcado', 'itens marcados')}, ${tamanho(bytes)}` : null}
				acao="Limpar"
				icone={<Trash2 size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => {
					setSemBackup(false);
					setConfirmando(true);
				}}
			/>
			{confirmando && (
				<Dialogo
					titulo={`Limpar ${plural(marcados.length, 'item', 'itens')}?`}
					confirmar={semBackup ? 'Limpar e apagar caches de vez' : 'Limpar com backup'}
					perigoso={semBackup}
					aoFechar={() => setConfirmando(false)}
					aoConfirmar={() => void limpar()}
				>
					<ListaConfirmacao itens={marcados.map((i) => ({ nome: i.nome, detalhe: tamanho(i.bytes) }))} />
					<p>Tudo vai para um backup, que você pode restaurar. O espaço em disco só é liberado quando o backup for excluído.</p>
					{recriaveis.length > 0 && (
						<label className="opcao">
							<input type="checkbox" checked={semBackup} onChange={(e) => setSemBackup(e.target.checked)} />
							<span>
								Apagar os caches de vez, sem backup, e liberar {tamanho(recriaveis.reduce((s, i) => s + i.bytes, 0))} agora. Os programas
								criam de novo.
							</span>
						</label>
					)}
				</Dialogo>
			)}
		</>
	);
}
