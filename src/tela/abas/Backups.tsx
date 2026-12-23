import { ChevronDown, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { Backup, DetalheBackup, TipoBackup } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Conteudo, dataCurta, Dialogo, Etiqueta, ListaConfirmacao, Secao, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const TIPOS: Record<TipoBackup, string> = {
	arquivos: 'Arquivos',
	registro: 'Registro',
	extensoes: 'Extensões do VS Code',
	programas: 'Programas desinstalados',
};

function Detalhe({ id }: { id: string }) {
	const [d, setD] = useState<DetalheBackup | null>(null);
	const { avisar } = useLoja();
	useEffect(() => {
		api.detalharBackup(id).then(setD, (e: Error) => avisar({ tipo: 'erro', titulo: 'Não deu para abrir o backup', linhas: [e.message] }));
	}, [id]);
	if (!d) return <p className="fraco">Abrindo</p>;
	return (
		<ul className="lista-confirmacao">
			{d.linhas.map((l, i) => (
				<li key={i}>
					<span className="caminho">{l.origem}</span>
					<span className="fraco">{l.observacao || (l.bytes ? tamanho(l.bytes) : '')}</span>
				</li>
			))}
			{d.total > d.linhas.length && <li className="fraco">e mais {(d.total - d.linhas.length).toLocaleString('pt-BR')}</li>}
		</ul>
	);
}

export function Backups() {
	const { dados, analisar, mudar, mudando, estado } = useLoja();
	const [aberto, setAberto] = useState<string | null>(null);
	const [confirmando, setConfirmando] = useState<{ acao: 'restaurar' | 'excluir'; b: Backup } | null>(null);
	useEffect(() => void analisar('backups'), [analisar]);
	const total = dados.backups?.reduce((s, b) => s + b.bytes, 0) ?? 0;
	const b = confirmando?.b;
	const [confia, setConfia] = useState(false);
	const [limpando, setLimpando] = useState(false);
	const o = useOrdem(
		dados.backups ?? [],
		{ data: (x) => x.criadoEm, tamanho: (x) => x.bytes, validade: (x) => x.venceEm, nome: (x) => x.titulo },
		['data', -1],
	);
	const vencidos = o.lista.filter((x) => x.venceEm < Date.now());
	const validos = o.lista.filter((x) => x.venceEm >= Date.now());
	const bytesVencidos = vencidos.reduce((t, x) => t + x.bytes, 0);

	const linha = (x: Backup) => {
		const vencido = x.venceEm < Date.now();
		return (
			<section key={x.id} className="grupo backup">
				<div className="linha">
					<button
						className="icone"
						aria-expanded={aberto === x.id}
						aria-label={`Ver o que há em ${x.titulo}`}
						onClick={() => setAberto(aberto === x.id ? null : x.id)}
					>
						<ChevronDown size={18} />
					</button>
					<div className="linha-texto">
						<strong>{x.titulo}</strong>
						<p>
							{TIPOS[x.tipo]}, {plural(x.itens, 'item', 'itens')}, feito em{' '}
							{new Date(x.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
						</p>
					</div>
					<Etiqueta tom={vencido ? 'atencao' : 'calmo'}>
						{vencido ? `Venceu em ${dataCurta(x.venceEm)}` : `Válido até ${dataCurta(x.venceEm)}`}
					</Etiqueta>
					<span className="numero">{x.bytes ? tamanho(x.bytes) : ''}</span>
					{x.restauravel && (
						<button className="botao" disabled={!!mudando} onClick={() => (setConfia(false), setConfirmando({ acao: 'restaurar', b: x }))}>
							<RotateCcw size={16} />
							Restaurar
						</button>
					)}
					<button className="botao" disabled={!!mudando} onClick={() => setConfirmando({ acao: 'excluir', b: x })}>
						<Trash2 size={16} />
						Excluir
					</button>
				</div>
				{aberto === x.id && <Detalhe id={x.id} />}
			</section>
		);
	};

	return (
		<>
			<Cabecalho
				titulo="Backups"
				texto={
					total
						? `Ocupam ${tamanho(total)}. Excluir um backup libera o espaço de vez.`
						: 'Tudo o que você tira do lugar fica guardado aqui.'
				}
				chaves={['backups']}
			>
				<button className="botao" onClick={() => void api.abrirPasta('backups')}>
					Abrir pasta
				</button>
			</Cabecalho>
			<Conteudo chave="backups" dados={dados.backups} vazio="Nenhum backup guardado.">
				{vencidos.length > 0 && (
					<Secao primeira titulo="Vencidos" conta={vencidos.length}>
						<div className="filtros">
							<button className="botao" disabled={!!mudando} onClick={() => setLimpando(true)}>
								<Trash2 size={16} />
								Excluir todos os vencidos
							</button>
						</div>
						<p className="fraco">
							{estado.config.apagarVencidos
								? 'Serão excluídos sozinhos na próxima vez que o app conferir.'
								: 'Passaram da validade, mas nada é apagado sem você mandar. Dá para mudar isso em Configurações.'}
						</p>
						{vencidos.map(linha)}
					</Secao>
				)}
				{validos.length > 0 && (
					<Secao primeira={!vencidos.length} titulo="Dentro da validade" conta={validos.length}>
						<div className="filtros">{o.seletor({ data: 'Data', tamanho: 'Tamanho', validade: 'Validade', nome: 'Nome' })}</div>
						{validos.map(linha)}
					</Secao>
				)}
			</Conteudo>
			{limpando && (
				<Dialogo
					titulo={`Excluir ${plural(vencidos.length, 'backup vencido', 'backups vencidos')}?`}
					confirmar="Excluir de vez"
					perigoso
					aoFechar={() => setLimpando(false)}
					aoConfirmar={() =>
						void mudar(
							'Excluindo backups vencidos',
							() => api.excluirVencidos(),
							(r) => `${plural(r.feitos, 'backup excluído', 'backups excluídos')}${r.bytes ? `, ${tamanho(r.bytes)} liberados` : ''}`,
							'backups',
							'discos',
						)
					}
				>
					<ListaConfirmacao itens={vencidos.map((x) => ({ nome: x.titulo, detalhe: x.bytes ? tamanho(x.bytes) : '' }))} />
					<p>{bytesVencidos ? `Libera ${tamanho(bytesVencidos)}. ` : ''}Depois disso não dá para voltar atrás.</p>
				</Dialogo>
			)}
			{b && confirmando.acao === 'restaurar' && (
				<Dialogo
					titulo={`Restaurar "${b.titulo}"?`}
					confirmar="Restaurar"
					aoFechar={() => setConfirmando(null)}
					aoConfirmar={() =>
						void mudar(
							'Restaurando',
							() => api.restaurarBackup(b.id, confia),
							(r) => plural(r.feitos, 'item restaurado', 'itens restaurados'),
							'backups',
							'discos',
						)
					}
				>
					<p>
						{plural(b.itens, 'item volta', 'itens voltam')} para o lugar de antes. O que já existir de novo no lugar não é substituído: a
						cópia antiga continua no backup.
					</p>
					{b.semProva > 0 && (
						<>
							<p className="texto-atencao">
								{plural(b.semProva, 'item mexe', 'itens mexem')} em pastas ou chaves do sistema, e o app não consegue garantir que nenhum
								outro programa mudou o que estava guardado. Quase sempre está tudo certo. Confira se você reconhece a lista.
							</p>
							<Detalhe id={b.id} />
							<label className="opcao">
								<input type="checkbox" checked={confia} onChange={(e) => setConfia(e.target.checked)} />
								<span>Conferi a lista e confio. Sem marcar, estes itens continuam no backup.</span>
							</label>
						</>
					)}
				</Dialogo>
			)}
			{b && confirmando.acao === 'excluir' && (
				<Dialogo
					titulo={`Excluir "${b.titulo}"?`}
					confirmar="Excluir de vez"
					perigoso
					aoFechar={() => setConfirmando(null)}
					aoConfirmar={() =>
						void mudar(
							'Excluindo backup',
							() => api.excluirBackup(b.id),
							(r) => (r.bytes ? `Backup excluído, ${tamanho(r.bytes)} liberados` : 'Backup excluído'),
							'backups',
							'discos',
						)
					}
				>
					<p>Depois disso não dá para voltar atrás: os itens não vão para a Lixeira.</p>
				</Dialogo>
			)}
		</>
	);
}
