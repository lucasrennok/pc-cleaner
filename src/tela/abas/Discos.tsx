import { ChevronRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { AnaliseDisco } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import {
	Abrir,
	BarraSelecao,
	Cabecalho,
	Conteudo,
	dataCurta,
	Dialogo,
	Etiqueta,
	ListaConfirmacao,
	Marcador,
	PedirAdmin,
	Secao,
	useOrdem,
	useSelecao,
} from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const juntar = (pasta: string) => (pasta.endsWith('\\') ? pasta : `${pasta}\\`);
const nomeDe = (caminho: string) => caminho.split('\\').filter(Boolean).at(-1) ?? caminho;

/** Navega pelas pastas grandes de um disco, uma camada por vez. */
function Pastas({ analise }: { analise: AnaliseDisco }) {
	const raiz = `${analise.disco}\\`;
	const [atual, setAtual] = useState(raiz);
	const partes = atual.split('\\').filter(Boolean);
	const filhas = analise.pastas.filter(
		(p) => p.caminho !== atual && p.caminho.startsWith(juntar(atual)) && !p.caminho.slice(juntar(atual).length).includes('\\'),
	);
	const total = analise.pastas.find((p) => p.caminho === atual)?.bytes ?? 0;
	return (
		<section className="grupo">
			<nav className="trilha" aria-label="Pasta atual">
				{partes.map((p, i) => {
					const destino = i === 0 ? raiz : partes.slice(0, i + 1).join('\\');
					return (
						<span key={destino}>
							{i > 0 && <ChevronRight size={14} aria-hidden />}
							<button className="ligacao" onClick={() => setAtual(destino)}>
								{p}
							</button>
						</span>
					);
				})}
				<span className="numero">{tamanho(total)}</span>
			</nav>
			{filhas.map((p) => {
				const abre = analise.pastas.some((x) => x.caminho.startsWith(juntar(p.caminho)));
				return (
					<button key={p.caminho} className="pasta" disabled={!abre} onClick={() => setAtual(p.caminho)}>
						<span>{nomeDe(p.caminho)}</span>
						<span className="medidor" aria-hidden>
							<i style={{ width: `${total ? (p.bytes / total) * 100 : 0}%` }} />
						</span>
						<span className="numero">{tamanho(p.bytes)}</span>
					</button>
				);
			})}
			<p className="fraco rodape-pastas">
				{filhas.length ? 'Pastas com menos de 100 MB não aparecem.' : 'Não há pastas de 100 MB ou mais aqui dentro.'}
			</p>
		</section>
	);
}

export function Discos() {
	const { dados, mudar, estado } = useLoja();
	const analises = dados.arquivos ?? [];
	const [letra, setLetra] = useState<string | null>(null);
	const [confirmando, setConfirmando] = useState(false);
	const arquivos = analises.flatMap((a) => a.arquivos);
	const sel = useSelecao(arquivos.filter((a) => !a.bloqueio).map((a) => a.id));
	const analise = analises.find((a) => a.disco === letra) ?? analises[0];
	const [vendoFechadas, setVendoFechadas] = useState(false);
	const fechadas = useOrdem(analise?.semAcesso ?? [], { caminho: (f) => f.caminho, motivo: (f) => f.motivo });
	const grandes = useOrdem(analise?.arquivos ?? [], { tamanho: (a) => a.bytes, nome: (a) => nomeDe(a.caminho), data: (a) => a.mudadoEm }, [
		'tamanho',
		-1,
	]);
	const marcados = arquivos.filter((a) => sel.tem(a.id));
	const bytes = marcados.reduce((s, a) => s + a.bytes, 0);
	const { discos, minimoArquivoMB } = estado.config;

	return (
		<>
			<Cabecalho
				titulo="Discos e arquivos grandes"
				texto={`Lê ${discos.length ? discos.join(', ') : 'todos os discos'}. Pode levar alguns minutos.`}
				chaves={['arquivos']}
			/>
			<Conteudo chave="arquivos" dados={dados.arquivos} vazio="Nenhum disco foi lido. Confira os discos escolhidos em Configurações.">
				{analise && (
					<>
						<div className="filtros" role="group" aria-label="Disco">
							{analises.map((a) => (
								<button key={a.disco} className="botao" aria-pressed={a === analise} onClick={() => setLetra(a.disco)}>
									{a.disco}
								</button>
							))}
							{analise.semAcesso.length > 0 && (
								<button className="botao" aria-expanded={vendoFechadas} onClick={() => setVendoFechadas(!vendoFechadas)}>
									{plural(analise.semAcesso.length, 'lugar não foi lido', 'lugares não foram lidos')}
								</button>
							)}
						</div>
						{analise.semAcesso.length > 0 && (
							<PedirAdmin
								quando
								texto="Para ler quase todas as pastas, abra o app como administrador. Algumas são só do Windows e ficam de fora mesmo assim."
							/>
						)}
						{vendoFechadas && analise.semAcesso.length > 0 && (
							<table className="fechadas">
								<thead>
									<tr>
										{fechadas.th('caminho', 'Não foi lido')}
										{fechadas.th('motivo', 'Por quê')}
									</tr>
								</thead>
								<tbody>
									{fechadas.lista.map((f) => (
										<tr key={f.caminho}>
											<td className="caminho">{f.caminho}</td>
											<td>{f.motivo}</td>
										</tr>
									))}
								</tbody>
							</table>
						)}
						<Secao primeira titulo="Pastas">
							<Pastas key={analise.disco} analise={analise} />
						</Secao>
						<Secao titulo={`Arquivos de ${tamanho(minimoArquivoMB * 1024 * 1024)} ou mais`} conta={analise.arquivos.length}>
							<div className="filtros">{grandes.seletor({ tamanho: 'Tamanho', nome: 'Nome', data: 'Data de alteração' })}</div>
							{analise.arquivos.length === 0 && <p className="fraco">Nenhum.</p>}
							{grandes.lista.map((a) => (
								<div key={a.id} className={`linha ${a.bloqueio ? 'bloqueada' : ''}`}>
									<Marcador
										rotulo={nomeDe(a.caminho)}
										marcado={sel.tem(a.id)}
										bloqueado={!!a.bloqueio}
										aoMudar={() => sel.alternar(a.id)}
									/>
									<div className="linha-texto">
										<strong>{nomeDe(a.caminho)}</strong>
										<p className="caminho" title={a.caminho}>
											{a.caminho}
										</p>
									</div>
									{a.bloqueio ? (
										<Etiqueta tom="calmo">{a.bloqueio}</Etiqueta>
									) : (
										<span className="fraco">Alterado em {dataCurta(a.mudadoEm)}</span>
									)}
									<span className="numero">{tamanho(a.bytes)}</span>
									<Abrir id={a.id} />
								</div>
							))}
						</Secao>
					</>
				)}
			</Conteudo>
			<BarraSelecao
				texto={marcados.length ? `${plural(marcados.length, 'arquivo marcado', 'arquivos marcados')}, ${tamanho(bytes)}` : null}
				acao="Mover para o backup"
				icone={<Trash2 size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setConfirmando(true)}
			/>
			{confirmando && (
				<Dialogo
					titulo={`Mover ${plural(marcados.length, 'arquivo', 'arquivos')} para o backup?`}
					confirmar="Mover para o backup"
					aoFechar={() => setConfirmando(false)}
					aoConfirmar={() =>
						void mudar(
							'Movendo arquivos',
							() => api.apagarArquivos(sel.ids),
							(r) => `${plural(r.feitos, 'arquivo movido', 'arquivos movidos')}. Exclua o backup para liberar ${tamanho(r.bytes)}.`,
							'arquivos',
							'discos',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={marcados.map((a) => ({ nome: a.caminho, detalhe: tamanho(a.bytes) }))} />
					<p>Se um arquivo for de um jogo, máquina virtual ou programa, ele para de funcionar até você restaurar.</p>
				</Dialogo>
			)}
		</>
	);
}
