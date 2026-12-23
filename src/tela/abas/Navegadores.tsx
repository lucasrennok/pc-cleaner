import { Copy, ExternalLink, FolderOpen } from 'lucide-react';
import { useState } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { ExtensaoNavegador } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Busca, Cabecalho, Conteudo, Etiqueta, Janela } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const NIVEL: Record<ExtensaoNavegador['nivel'], ['certo' | 'calmo' | 'atencao' | 'perigo', string]> = {
	ok: ['certo', 'Pode pouco'],
	poder: ['calmo', 'Pode muito'],
	atencao: ['atencao', 'Confira'],
	perigo: ['perigo', 'Estranha'],
};
/** As lojas em que dá para abrir a extensão pelo código. */
const COM_LOJA = ['Google Chrome', 'Brave', 'Vivaldi', 'Microsoft Edge', 'Firefox'];

export function Navegadores() {
	const { dados, avisar } = useLoja();
	const [busca, setBusca] = useState('');
	const [qual, setQual] = useState('');
	const [tirando, setTirando] = useState<ExtensaoNavegador | null>(null);
	const d = dados.navegadores;
	const todas = d?.itens ?? [];
	const perfis = new Set(todas.map((e) => `${e.navegador}|${e.perfil}`));
	const variosPerfis = (n: string) => [...perfis].filter((p) => p.startsWith(`${n}|`)).length > 1;
	const visiveis = todas.filter(
		(e) => (!qual || e.navegador === qual) && `${e.nome} ${e.descricao}`.toLowerCase().includes(busca.toLowerCase()),
	);
	const estranhas = todas.filter((e) => e.nivel === 'perigo' || e.nivel === 'atencao').length;
	return (
		<>
			<Cabecalho
				titulo="Navegadores"
				texto="As extensões de cada navegador e o que elas conseguem ver. O app não lê o seu histórico, as suas senhas nem os seus favoritos."
				chaves={['navegadores']}
			/>
			<Conteudo chave="navegadores" dados={d && [d]} vazio="">
				{!d?.navegadores.length && <p>Não encontrei Chrome, Edge, Opera, Brave, Vivaldi nem Firefox neste PC.</p>}
				{!!d?.navegadores.length && !todas.length && <p>Nenhuma extensão em {d.navegadores.join(', ')}.</p>}
				{todas.length > 0 && (
					<>
						<p className={`introducao ${estranhas ? 'texto-atencao' : 'fraco'}`}>
							{estranhas
								? `${plural(estranhas, 'extensão para conferir', 'extensões para conferir')}, no começo da lista.`
								: 'Nenhuma veio de fora da loja. Tire as que você não usa: cada uma é mais alguém vendo o que você faz.'}
						</p>
						<div className="filtros">
							<Busca valor={busca} aoMudar={setBusca} rotulo="Buscar extensão" />
							{(d?.navegadores.length ?? 0) > 1 && (
								<select aria-label="Navegador" value={qual} onChange={(e) => setQual(e.target.value)}>
									<option value="">Todos os navegadores</option>
									{d?.navegadores.map((n) => (
										<option key={n}>{n}</option>
									))}
								</select>
							)}
						</div>
					</>
				)}
				{visiveis.map((e) => (
					<div key={e.id} className="linha">
						<div className="linha-texto">
							<strong>{e.nome}</strong> <Etiqueta tom={NIVEL[e.nivel][0]}>{NIVEL[e.nivel][1]}</Etiqueta>{' '}
							{!e.ligada && <Etiqueta tom="calmo">Desligada</Etiqueta>}
							<p>
								{e.navegador}
								{variosPerfis(e.navegador) && `, ${e.perfil}`}
								{e.descricao && `. ${e.descricao}`}
							</p>
							{e.motivos.map((m) => (
								<p key={m} className={e.nivel === 'perigo' ? 'texto-perigo' : undefined}>
									{m}.
								</p>
							))}
							{e.pode.length > 0 && (
								<details className="pode">
									<summary>{plural(e.pode.length, 'coisa que ela pode fazer', 'coisas que ela pode fazer')}</summary>
									<ul className="motivos">
										{e.pode.map((p) => (
											<li key={p}>{p}</li>
										))}
									</ul>
								</details>
							)}
						</div>
						{e.origem === 'loja' && COM_LOJA.includes(e.navegador) && (
							<button
								className="botao"
								onClick={() =>
									void api.verExtensaoNaLoja(e.id).catch((x: Error) => avisar({ tipo: 'erro', titulo: x.message, linhas: [] }))
								}
							>
								<ExternalLink size={16} />
								Ver na loja
							</button>
						)}
						<button className="botao" onClick={() => setTirando(e)}>
							Como tirar
						</button>
					</div>
				))}
				{todas.length > 0 && !visiveis.length && <p className="fraco">Nenhuma extensão com esse nome.</p>}
			</Conteudo>
			{tirando && (
				<Janela titulo={`Tirar ${tirando.nome}`} aoFechar={() => setTirando(null)}>
					<div className="dialogo-corpo">
						<p>O navegador só deixa ele mesmo tirar uma extensão, para nenhum programa mexer nelas por fora.</p>
						<ol>
							<li>Abra o {tirando.navegador}.</li>
							<li>Cole este endereço na barra e aperte Enter:</li>
						</ol>
						<p className="copiavel">
							<code>{tirando.endereco}</code>
							<button
								className="botao"
								onClick={() =>
									void navigator.clipboard
										.writeText(tirando.endereco)
										.then(() => avisar({ tipo: 'certo', titulo: 'Endereço copiado', linhas: ['Cole na barra do navegador.'] }))
								}
							>
								<Copy size={16} />
								Copiar
							</button>
						</p>
						<ol start={3}>
							<li>Clique em Remover.</li>
						</ol>
						{tirando.origem === 'imposta' && (
							<p className="texto-atencao">
								Esta foi posta por uma regra, e o botão pode estar travado. Se o PC é seu, um programa instalou a regra: confira a aba
								Ameaças e passe o antivírus.
							</p>
						)}
						{tirando.origem === 'pasta' && (
							<p className="caminho">
								<FolderOpen size={14} aria-hidden /> {tirando.caminho}
							</p>
						)}
						<div className="acoes">
							<button className="botao principal" onClick={() => setTirando(null)}>
								Entendi
							</button>
						</div>
					</div>
				</Janela>
			)}
		</>
	);
}
