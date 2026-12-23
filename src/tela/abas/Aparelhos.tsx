import { Copy, ExternalLink, Loader2, Pencil, Radar, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AnaliseAparelhos, Aparelho } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Etiqueta, Janela, Secao, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const PAPEL = { roteador: 'Roteador', este: 'Este PC', aparelho: '' };
const nomeDe = (a: Aparelho) => a.apelido || a.nome || PAPEL[a.papel] || (a.fabricante ? `Aparelho ${a.fabricante}` : 'Sem nome');

function Apelido({ a, aoSalvar, aoFechar }: { a: Aparelho; aoSalvar(apelido: string): void; aoFechar(): void }) {
	const [valor, setValor] = useState(a.apelido);
	const salvar = (e: FormEvent) => {
		e.preventDefault();
		aoSalvar(valor);
		aoFechar();
	};
	return (
		<Janela titulo={`Apelido de ${a.ip}`} aoFechar={aoFechar}>
			<form className="dialogo-corpo" onSubmit={salvar}>
				<label className="entrada">
					<span>Como você chama esse aparelho</span>
					<input autoFocus value={valor} maxLength={60} placeholder="Celular da mãe" onChange={(e) => setValor(e.target.value)} />
				</label>
				<p className="fraco">
					Fica só neste PC. {a.macInventado && 'Este aparelho inventa o MAC, então pode aparecer como novo se trocar.'}
				</p>
				<div className="acoes">
					<button type="button" className="botao" onClick={aoFechar}>
						Cancelar
					</button>
					<button className="botao principal">Salvar</button>
				</div>
			</form>
		</Janela>
	);
}

/** O app não tira ninguém da rede: mostra onde isso se faz. */
function ComoTirar({ a, aoFechar }: { a: Aparelho; aoFechar(): void }) {
	const { avisar } = useLoja();
	const [copiado, setCopiado] = useState(false);
	return (
		<Janela titulo="Marcado como desconhecido" aoFechar={aoFechar}>
			<div className="dialogo-corpo">
				<p>
					{a.ip} {a.mac && `(${a.mac})`} fica em vermelho na lista. Quem tira um aparelho da rede é o roteador:
				</p>
				<ol className="passos">
					<li>Pergunte em casa. TVs, lâmpadas e videogames costumam aparecer com nomes estranhos.</li>
					<li>Se ninguém reconhecer, abra a página do roteador e troque a senha do Wi-Fi. Todos saem, e só volta quem souber a nova.</li>
					<li>Use WPA2 ou WPA3 e desligue o WPS, que é o jeito mais comum de entrarem.</li>
					<li>
						Se o roteador tiver lista de bloqueio, cole o MAC nela.
						{a.macInventado && ' Este MAC é inventado, então só o bloqueio não segura.'}
					</li>
				</ol>
				<div className="acoes">
					{a.mac && (
						<button className="botao" onClick={() => void navigator.clipboard.writeText(a.mac).then(() => setCopiado(true))}>
							<Copy size={16} />
							{copiado ? 'MAC copiado' : 'Copiar MAC'}
						</button>
					)}
					<button
						className="botao"
						onClick={() => void api.abrirRoteador().catch((e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }))}
					>
						<ExternalLink size={16} />
						Abrir a página do roteador
					</button>
					<button className="botao principal" autoFocus onClick={aoFechar}>
						Entendi
					</button>
				</div>
			</div>
		</Janela>
	);
}

export function Aparelhos() {
	const { dados, lendo, analisar, trocar, avisar, progresso } = useLoja();
	const d = dados.aparelhos;
	const [apelidando, setApelidando] = useState<Aparelho | null>(null);
	const [estranho, setEstranho] = useState<Aparelho | null>(null);
	const [olhando, setOlhando] = useState('');
	const [escaneando, setEscaneando] = useState<Aparelho | null>(null);
	const o = useOrdem(d?.itens ?? [], {
		nome: nomeDe,
		ip: (a) => a.ip,
		fabricante: (a) => a.fabricante,
		tipo: (a) => a.tipo,
		portas: (a) => a.portas?.length ?? null,
	});
	const fazer = (acao: () => Promise<AnaliseAparelhos>) =>
		acao().then(
			(r) => trocar('aparelhos', r),
			(e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }),
		);
	const ocupado = lendo.has('aparelhos');
	const portas = (a: Aparelho, completa: boolean) => {
		setEscaneando(null);
		setOlhando(a.id);
		void fazer(() => api.verPortas(a.id, completa)).then(() => setOlhando(''));
	};
	const estranhos = d?.itens.filter((a) => a.situacao === 'desconhecido' && a.agora).length ?? 0;
	return (
		<Secao titulo="Aparelhos na rede" {...(d ? { conta: d.itens.filter((a) => a.agora).length } : {})}>
			<div className="filtros">
				<button className="botao" disabled={ocupado} onClick={() => void analisar('aparelhos')}>
					{ocupado ? <Loader2 className="gira" size={16} /> : <Search size={16} />}
					{ocupado ? 'Procurando' : d ? 'Procurar de novo' : 'Procurar aparelhos'}
				</button>
				{!d && <span className="fraco">Pergunta a cada endereço da sua rede se há alguém. Leva uns 20 segundos.</span>}
			</div>
			{estranhos > 0 && <p className="texto-perigo">Há aparelho desconhecido na sua rede agora.</p>}
			{d && (
				<table>
					<thead>
						<tr>
							{o.th('nome', 'Aparelho')}
							{o.th('ip', 'IP e MAC')}
							{o.th('fabricante', 'Fabricante e modelo')}
							{o.th('tipo', 'Tipo provável')}
							{o.th('portas', 'Portas abertas')}
							<th />
						</tr>
					</thead>
					<tbody>
						{o.lista.map((a) => (
							<tr key={a.id} className={a.situacao === 'desconhecido' ? 'estranho' : a.agora ? '' : 'ausente'}>
								<td>
									<strong>{nomeDe(a)}</strong>{' '}
									<button className="icone" title="Dar um apelido" aria-label={`Apelido de ${a.ip}`} onClick={() => setApelidando(a)}>
										<Pencil size={14} />
									</button>
									{a.apelido && a.nome && <p>{a.nome}</p>}
									{PAPEL[a.papel] && nomeDe(a) !== PAPEL[a.papel] && <p>{PAPEL[a.papel]}</p>}
									{a.situacao === 'desconhecido' && <Etiqueta tom="perigo">Desconhecido</Etiqueta>}
									{a.situacao === 'novo' && <Etiqueta tom="calmo">Você ainda não marcou</Etiqueta>}
									{!a.agora && <p>Saiu. Visto em {quando(a.ultima)}</p>}
								</td>
								<td>
									{a.ip}
									<p>{a.mac || 'MAC não descoberto'}</p>
								</td>
								<td>
									{a.fabricante || <span className="fraco">{a.macInventado ? 'Escondido, o MAC é inventado' : 'Não descoberto'}</span>}
									{a.modelo && <p>{a.modelo}</p>}
								</td>
								<td>{a.tipo || <span className="fraco">Sem pista</span>}</td>
								<td>
									{a.portas?.slice(0, 15).map((p) => (
										<p key={p.porta}>
											{p.porta} {p.nome || 'Não é das comuns'}
										</p>
									))}
									{a.portas && a.portas.length > 15 && <p title={a.portas.map((p) => p.porta).join(', ')}>e mais {a.portas.length - 15}</p>}
									{a.portas?.length === 0 && <p>{a.portasCompletas ? 'Nenhuma aberta' : 'Nenhuma das comuns'}</p>}
									{a.portas && <p className="fraco">{a.portasCompletas ? 'Verificação completa' : 'Verificação simples'}</p>}
									{a.agora &&
										(olhando === a.id ? (
											<>
												<p role="status">
													<Loader2 className="gira" size={14} /> {progresso || 'Olhando as portas'}
												</p>
												<button className="botao" onClick={() => void api.pararPortas()}>
													Parar
												</button>
											</>
										) : (
											<button className="botao" disabled={olhando !== ''} onClick={() => setEscaneando(a)}>
												<Radar size={16} />
												{a.portas ? 'De novo' : 'Escanear'}
											</button>
										))}
								</td>
								<td className="direita acoes-linha">
									{a.papel === 'aparelho' && a.situacao !== 'conhecido' && (
										<button className="botao" onClick={() => void fazer(() => api.marcarAparelho(a.id, 'conhecido'))}>
											Conheço
										</button>
									)}
									{a.papel === 'aparelho' && a.situacao !== 'desconhecido' && (
										<button
											className="botao"
											onClick={() => void fazer(() => api.marcarAparelho(a.id, 'desconhecido')).then(() => setEstranho(a))}
										>
											Não reconheço
										</button>
									)}
									{a.situacao === 'desconhecido' && (
										<button className="botao" onClick={() => setEstranho(a)}>
											O que fazer
										</button>
									)}
									{!a.agora && (
										<button className="botao" onClick={() => void fazer(() => api.esquecerAparelho(a.id))}>
											Tirar da lista
										</button>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			{apelidando && (
				<Apelido
					a={apelidando}
					aoFechar={() => setApelidando(null)}
					aoSalvar={(v) => void fazer(() => api.apelidarAparelho(apelidando.id, v))}
				/>
			)}
			{escaneando && (
				<Janela titulo={`Escanear as portas de ${nomeDe(escaneando)}`} aoFechar={() => setEscaneando(null)}>
					<div className="dialogo-corpo">
						<div className="linha">
							<div className="linha-texto">
								<strong>Simples</strong>
								<p>As 27 portas mais comuns. Leva poucos segundos e já diz o que o aparelho é.</p>
							</div>
							<button className="botao principal" autoFocus onClick={() => portas(escaneando, false)}>
								Verificação simples
							</button>
						</div>
						<div className="linha">
							<div className="linha-texto">
								<strong>Completa</strong>
								<p>Todas as 65.535 portas TCP. Leva de alguns segundos a uns 4 minutos, e dá para parar no meio.</p>
							</div>
							<button className="botao" onClick={() => portas(escaneando, true)}>
								Verificação completa
							</button>
						</div>
						<p className="fraco">
							Escaneie só aparelhos seus. O antivírus deste PC ou do aparelho pode avisar, porque um invasor faria o mesmo. Na completa, um
							roteador simples pode ficar lento enquanto isso.
						</p>
						<div className="acoes">
							<button className="botao" onClick={() => setEscaneando(null)}>
								Cancelar
							</button>
						</div>
					</div>
				</Janela>
			)}
			{estranho && <ComoTirar a={estranho} aoFechar={() => setEstranho(null)} />}
		</Secao>
	);
}
