import { ExternalLink, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import { api } from '../api.ts';
import type { AcaoRegra, IdentidadeOrigem, OrigemBloqueada, RegraFirewall } from '../../compartilhado/tipos.ts';
import {
	BarraSelecao,
	Busca,
	Cabecalho,
	Conteudo,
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

const PERFIL: Record<string, string> = { Domain: 'rede de empresa', Private: 'rede privada', Public: 'rede pública' };

const EXPLICA: Record<string, string> = {
	Domain: 'Quando o PC está na rede de uma empresa que controla ele.',
	Private: 'Em casa ou onde você confia nos outros aparelhos.',
	Public: 'Wi-Fi de rua, de hotel, de escola. É onde o firewall mais importa.',
};
const REDE_PUBLICA = 'Aceita conexões até em redes públicas, como Wi-Fi de rua';
const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Quem foi barrado, pela vigia ou pela pessoa. Fica aqui por 30 dias depois de liberado. */
function Bloqueados({ admin, bloquear }: { admin: boolean; bloquear(ip: string): void }) {
	const { dados, mudar, mudando, analisar } = useLoja();
	const o = useOrdem(
		dados.bloqueados ?? [],
		{ ip: (b) => b.ip, motivo: (b) => b.motivo, desde: (b) => b.desde, situacao: (b) => (b.liberadoEm ? 1 : 0) },
		['situacao', 1],
	);
	const liberar = (ip: string, confiar: boolean) =>
		void mudar(
			`Liberando ${ip}`,
			() => api.liberarIp(ip, confiar),
			() => (confiar ? `${ip} liberado. A vigia não vai mais barrar ele.` : `${ip} liberado`),
			'bloqueados',
			'firewall',
		);
	return (
		<Secao titulo="Endereços bloqueados" conta={o.lista.length}>
			{!o.lista.length && <p className="fraco">Nenhum. Os que a vigia ou você bloquear aparecem aqui, e dá para liberar se for engano.</p>}
			{o.lista.length > 0 && (
				<table>
					<thead>
						<tr>
							{o.th('ip', 'Endereço')}
							{o.th('motivo', 'Motivo')}
							{o.th('desde', 'Quando')}
							{o.th('situacao', 'Situação')}
							<th />
						</tr>
					</thead>
					<tbody>
						{o.lista.map((b) => (
							<tr key={b.ip}>
								<td>
									<strong>{b.ip}</strong>
									{b.vezes > 1 && <p>{b.vezes} vezes</p>}
								</td>
								<td>
									{b.motivo}
									<p>{b.sozinho ? 'Barrado pela vigia' : 'Barrado por você'}</p>
								</td>
								<td>{quando(b.desde)}</td>
								<td>
									{b.liberadoEm ? (
										<>
											<Etiqueta tom="calmo">{b.confiavel ? 'Liberado, conhecido' : 'Liberado'}</Etiqueta>
											<p>em {quando(b.liberadoEm)}</p>
										</>
									) : (
										<>
											<Etiqueta tom="perigo">Bloqueado</Etiqueta>
											<p>{b.ate ? `até ${quando(b.ate)}` : 'até você liberar'}</p>
										</>
									)}
								</td>
								<td className="direita acoes-linha">
									{b.liberadoEm ? (
										<>
											<button className="botao" disabled={!admin || !!mudando} onClick={() => bloquear(b.ip)}>
												Bloquear de novo
											</button>
											<button className="botao" onClick={() => void api.esquecerBloqueado(b.ip).then(() => analisar('bloqueados'))}>
												Tirar da lista
											</button>
										</>
									) : (
										<>
											<button className="botao" disabled={!admin || !!mudando} onClick={() => liberar(b.ip, false)}>
												Liberar
											</button>
											<button className="botao" disabled={!admin || !!mudando} onClick={() => liberar(b.ip, true)}>
												Foi engano
											</button>
										</>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</Secao>
	);
}

const PAPEL = { roteador: 'Seu roteador', este: 'Este PC', aparelho: '', internet: '' };
const nomeDoPais = (sigla: string) => new Intl.DisplayNames('pt-BR', { type: 'region' }).of(sigla) ?? sigla;
/** O melhor nome para mostrar embaixo do endereço. */
const apelido = (q: IdentidadeOrigem | undefined) =>
	q &&
	[PAPEL[q.papel], q.nomes[0], !q.nomes.length && q.fabricante && `Aparelho ${q.fabricante}`, !q.nomes.length && q.dono]
		.filter(Boolean)
		.join(', ');

function DetalhesDaOrigem({ b, q, procurando }: { b: OrigemBloqueada; q: IdentidadeOrigem | undefined; procurando: boolean }) {
	const nada = procurando ? 'Procurando' : 'Não descoberto';
	const linhas: [string, string | false][] = [
		['Nomes', q?.nomes.join(', ') || nada],
		...(b.local
			? ([
					['MAC', q?.mac ? `${q.mac}${q.macInventado ? ' (inventado pelo aparelho, para dar privacidade)' : ''}` : nada],
					['Fabricante', q?.fabricante || (q?.macInventado ? 'Escondido pelo MAC inventado. Costuma ser um celular' : nada)],
					['Modelo', q?.modelo ?? false],
					['Na rede agora', q ? (q.responde ? 'Sim' : 'Não respondeu') : nada],
				] as [string, string | false][])
			: ([
					['Dono do endereço', q?.dono || nada],
					['País do cadastro', q?.pais ? nomeDoPais(q.pais) : false],
				] as [string, string | false][])),
		['Primeira vez', b.primeira !== null && quando(b.primeira)],
		['Última vez', b.ultima !== null && quando(b.ultima)],
		['O que mandou', b.tipos.map((t) => `${t.texto} (${t.vezes.toLocaleString('pt-BR')})`).join(', ')],
		[
			'Portas mais usadas',
			b.alvos.map((a) => `${a.protocolo}${a.porta ? ` ${a.porta}` : ''} (${a.vezes.toLocaleString('pt-BR')})`).join(', '),
		],
	];
	return (
		<>
			{b.invertido && (
				<p>
					É o endereço {b.invertido} escrito ao contrário, que também está nesta lista. Parece da internet, mas deve ser um pacote com
					defeito vindo dele.
				</p>
			)}
			<dl className="detalhes-origem">
				{linhas.map(
					([nome, valor]) =>
						valor && (
							<div key={nome}>
								<dt>{nome}</dt>
								<dd>{valor}</dd>
							</div>
						),
				)}
			</dl>
		</>
	);
}

/** Quem o firewall do Windows barrou sozinho. Uma tabela para a rede de casa e outra para a internet. */
function Barrados({ lista, admin, bloquear }: { lista: OrigemBloqueada[]; admin: boolean; bloquear(ip: string): void }) {
	const { dados, lendo, analisar } = useLoja();
	useEffect(() => void analisar('origens'), [lista, analisar]);
	const quem = new Map(dados.origens?.map((q) => [q.ip, q]));
	const comum = { quem, procurando: lendo.has('origens'), admin, bloquear };
	return (
		<>
			<p className="fraco">O firewall já barrou tudo o que está aqui. Muita coisa é conversa normal entre aparelhos.</p>
			<TabelaBarrados {...comum} titulo="Da sua rede" vazio="Nada veio da sua rede." lista={lista.filter((b) => b.local)} />
			<TabelaBarrados
				{...comum}
				titulo="Da internet"
				vazio="Nada veio da internet. O roteador costuma barrar antes."
				lista={lista.filter((b) => !b.local)}
			/>
		</>
	);
}

function TabelaBarrados({
	titulo,
	vazio,
	lista,
	quem,
	procurando,
	admin,
	bloquear,
}: {
	titulo: string;
	vazio: string;
	lista: OrigemBloqueada[];
	quem: Map<string, IdentidadeOrigem>;
	procurando: boolean;
	admin: boolean;
	bloquear(ip: string): void;
}) {
	const { mudando } = useLoja();
	const [aberto, setAberto] = useState('');
	const o = useOrdem(lista, { ip: (b) => b.ip, tentativas: (b) => b.tentativas, parece: (b) => b.parece, ultima: (b) => b.ultima }, [
		'tentativas',
		-1,
	]);
	return (
		<>
			<h3 className="titulo-grupo">
				{titulo} <span className="fraco">{lista.length}</span>
			</h3>
			{!lista.length && <p className="fraco">{vazio}</p>}
			{lista.length > 0 && (
				<table>
					<thead>
						<tr>
							{o.th('ip', 'Endereço')}
							{o.th('tentativas', 'Tentativas', true)}
							{o.th('parece', 'O que parece')}
							{o.th('ultima', 'Última vez')}
							<th />
						</tr>
					</thead>
					<tbody>
						{o.lista.map((b) => {
							const q = quem.get(b.ip);
							return (
								<Fragment key={b.ip}>
									<tr>
										<td>
											<strong>{b.ip}</strong>
											<p>{b.invertido ? `${b.invertido} ao contrário` : apelido(q) || (procurando && !q ? 'Procurando quem é' : '')}</p>
										</td>
										<td className="numero">{b.tentativas.toLocaleString('pt-BR')}</td>
										<td>
											{b.nivel === 'normal' ? <span className="fraco">{b.parece}</span> : <Etiqueta tom={b.nivel}>{b.parece}</Etiqueta>}
										</td>
										<td>{b.ultima !== null && quando(b.ultima)}</td>
										<td className="direita acoes-linha">
											<button className="botao" aria-expanded={aberto === b.ip} onClick={() => setAberto(aberto === b.ip ? '' : b.ip)}>
												Detalhes
											</button>
											{!b.local && (
												<>
													<button
														className="botao"
														title="Abre o AbuseIPDB, onde as pessoas denunciam endereços"
														onClick={() => void api.consultarIp(b.ip)}
													>
														<ExternalLink size={16} />
														Denúncias
													</button>
													<button className="botao" disabled={!admin || !!mudando} onClick={() => bloquear(b.ip)}>
														Bloquear
													</button>
												</>
											)}
										</td>
									</tr>
									{aberto === b.ip && (
										<tr className="linha-detalhes">
											<td colSpan={5}>
												<DetalhesDaOrigem b={b} q={q} procurando={procurando} />
											</td>
										</tr>
									)}
								</Fragment>
							);
						})}
					</tbody>
				</table>
			)}
		</>
	);
}

export function Firewall() {
	const { dados, mudar, mudando, estado } = useLoja();
	const [busca, setBusca] = useState('');
	const [soSuspeitas, setSoSuspeitas] = useState(false);
	const d = dados.firewall;
	const regras = d?.regras ?? [];
	const { lista, th } = useOrdem(
		regras.filter((r) => (!soSuspeitas || r.motivos.length > 0) && `${r.nome} ${r.programa}`.toLowerCase().includes(busca.toLowerCase())),
		{
			nome: (r) => r.nome,
			acao: (r) => `${r.permite ? 'Permite' : 'Bloqueia'} ${r.entrada ? 'entrada' : 'saída'}`,
			rede: (r) => (r.publica ? 'Todas' : 'Só privada'),
			situacao: (r) => (r.ativa ? 0 : 1),
		},
	);
	const [desligando, setDesligando] = useState<string | null>(null);
	const [confirmando, setConfirmando] = useState<{ acao: 'todas' | 'apagar'; regras: RegraFirewall[] } | null>(null);
	const sel = useSelecao(regras.map((r) => r.id));
	const marcadas = regras.filter((r) => sel.tem(r.id));
	const admin = estado.administrador || estado.demonstracao;
	const desligados = d?.perfis.filter((p) => !p.ligado) ?? [];
	const registra = d?.perfis.some((p) => p.registra) ?? false;
	const agir = (acao: AcaoRegra, ids = sel.ids) =>
		mudar(
			'Mudando o firewall',
			() => api.mudarRegras(ids, acao),
			(r) => plural(r.feitos, 'regra mudada', 'regras mudadas'),
			'firewall',
		);
	const bloquear = (ip: string) =>
		mudar(
			`Bloqueando ${ip}`,
			() => api.bloquearIp(ip),
			() => `${ip} bloqueado`,
			'firewall',
			'bloqueados',
		);
	const perfil = (nome: string, ligar: boolean) =>
		mudar(
			'Mudando o firewall',
			() => api.mudarPerfil(nome, ligar),
			() => `Firewall ${ligar ? 'ligado' : 'desligado'} em ${PERFIL[nome] ?? nome}`,
			'firewall',
		);
	const publicas = lista.filter((r) => r.motivos.includes(REDE_PUBLICA)).map((r) => r.id);

	return (
		<>
			<Cabecalho
				titulo="Firewall"
				texto="Quais programas podem receber e fazer conexões. Desligar uma regra tem volta: é só ligar de novo."
				chaves={['firewall', 'bloqueados']}
			>
				<button className="botao" onClick={() => void api.abrirFirewallWindows()}>
					Firewall avançado do Windows
				</button>
			</Cabecalho>
			<PedirAdmin quando={!!d} />
			<Conteudo chave="firewall" dados={d && [d]} vazio="">
				{d && (
					<>
						<p className={desligados.length ? 'texto-perigo' : ''}>
							{desligados.length
								? `Firewall do Windows desligado em: ${desligados.map((p) => PERFIL[p.nome] ?? p.nome).join(', ')}.`
								: 'Firewall do Windows ligado em todas as redes.'}
							{d.outros.length > 0 && ` O ${d.outros.join(' e o ')} também controla as conexões, e as regras dele não aparecem aqui.`}
						</p>

						<Secao titulo="Firewall em cada tipo de rede">
							<section className="campos">
								{d.perfis.map((p) => (
									<div key={p.nome} className="campo">
										<span>
											<strong>Em {PERFIL[p.nome] ?? p.nome}</strong>
											<p>{EXPLICA[p.nome]}</p>
										</span>
										<Etiqueta tom={p.ligado ? 'certo' : 'perigo'}>{p.ligado ? 'Ligado' : 'Desligado'}</Etiqueta>
										<button
											className={p.ligado ? 'botao' : 'botao principal'}
											disabled={!admin || !!mudando}
											onClick={() => (p.ligado ? setDesligando(p.nome) : void perfil(p.nome, true))}
										>
											{p.ligado ? 'Desligar' : 'Ligar'}
										</button>
									</div>
								))}
							</section>
						</Secao>

						<Bloqueados admin={admin} bloquear={(ip) => void bloquear(ip)} />

						<Secao titulo="Tentativas barradas" {...(d.bloqueios ? { conta: d.bloqueios.length } : {})}>
							{!registra && (
								<div className="nota">
									<p>O Windows não está anotando quem ele barra. Ligando o registro, o app mostra de onde vêm as tentativas.</p>
									<button
										className="botao"
										disabled={!admin || !!mudando}
										onClick={() =>
											void mudar(
												'Ligando o registro',
												() => api.registrarBloqueios(true),
												() => 'Registro ligado. As tentativas aparecem com o tempo.',
												'firewall',
											)
										}
									>
										Ligar registro
									</button>
								</div>
							)}
							{registra && d.bloqueios === null && <p className="fraco">Só dá para ler o registro com o app aberto como administrador.</p>}
							{d.bloqueios?.length === 0 && <p className="fraco">Nenhuma tentativa barrada no registro.</p>}
							{d.bloqueios && d.bloqueios.length > 0 && <Barrados lista={d.bloqueios} admin={admin} bloquear={(ip) => void bloquear(ip)} />}
						</Secao>
						<Secao titulo="Regras de programas" conta={lista.length}>
							<div className="filtros">
								<Busca valor={busca} aoMudar={setBusca} rotulo="Buscar regra" />
								<button className="botao" aria-pressed={soSuspeitas} onClick={() => setSoSuspeitas(!soSuspeitas)}>
									Só com observação
								</button>
								{publicas.length > 0 && (
									<button className="botao" disabled={!admin} onClick={() => sel.definir(publicas, true)}>
										Marcar as de rede pública
									</button>
								)}
								<span className="fraco">{plural(d.doWindows, 'regra do Windows escondida', 'regras do Windows escondidas')}</span>
							</div>
							<table>
								<thead>
									<tr>
										<th className="col-marca">
											<span className="so-leitor">Marcar</span>
										</th>
										{th('nome', 'Regra')}
										{th('acao', 'O que faz')}
										{th('rede', 'Vale em')}
										{th('situacao', 'Situação')}
										<th />
									</tr>
								</thead>
								<tbody>
									{lista.slice(0, 300).map((r) => (
										<tr key={r.id}>
											<td>
												<Marcador rotulo={r.nome} marcado={sel.tem(r.id)} bloqueado={!admin} aoMudar={() => sel.alternar(r.id)} />
											</td>
											<td>
												<strong>{r.nome}</strong>
												<p className="caminho" title={r.programa}>
													{r.programa}
												</p>
												{r.motivos.map((m) => (
													<Etiqueta key={m} tom="atencao">
														{m}
													</Etiqueta>
												))}
											</td>
											<td>
												{r.permite ? 'Permite' : 'Bloqueia'} {r.entrada ? 'entrada' : 'saída'}
												<p>
													{r.portas === 'Todas' ? 'Todas as portas' : `Portas ${r.portas}`}
													{r.protocolo && `, ${r.protocolo}`}
												</p>
											</td>
											<td>
												{r.publica ? 'Todas as redes' : 'Só rede privada'}
												{!r.doApp && r.permite && r.entrada && (
													<p>
														<button
															className="ligacao"
															disabled={!admin || !!mudando}
															onClick={() => (r.publica ? void agir('privada', [r.id]) : setConfirmando({ acao: 'todas', regras: [r] }))}
														>
															{r.publica ? 'Deixar só na privada' : 'Liberar na rede pública'}
														</button>
													</p>
												)}
											</td>
											<td>{r.ativa ? 'Ligada' : <span className="fraco">Desligada</span>}</td>
											<td className="direita">
												<button
													className="icone"
													title="Excluir regra"
													aria-label={`Excluir regra ${r.nome}`}
													disabled={!admin || !!mudando}
													onClick={() => setConfirmando({ acao: 'apagar', regras: [r] })}
												>
													<Trash2 size={16} />
												</button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
							{lista.length > 300 && (
								<p className="fraco">Mostrando 300 de {lista.length.toLocaleString('pt-BR')}. Use a busca para achar as outras.</p>
							)}
						</Secao>
					</>
				)}
			</Conteudo>
			<BarraSelecao
				texto={marcadas.length ? plural(marcadas.length, 'regra marcada', 'regras marcadas') : null}
				acao="Desligar"
				icone={null}
				aoLimpar={sel.limpar}
				aoAgir={() => void agir('desligar')}
			>
				<button className="botao" disabled={!!mudando} onClick={() => void agir('privada')}>
					Só rede privada
				</button>
				<button className="botao" disabled={!!mudando} onClick={() => void agir('ligar')}>
					Ligar
				</button>
				{marcadas.some((r) => !r.publica && r.permite && r.entrada && !r.doApp) && (
					<button
						className="botao"
						disabled={!!mudando}
						onClick={() =>
							setConfirmando({ acao: 'todas', regras: marcadas.filter((r) => !r.publica && r.permite && r.entrada && !r.doApp) })
						}
					>
						Liberar na rede pública
					</button>
				)}
				<button className="botao" disabled={!!mudando} onClick={() => setConfirmando({ acao: 'apagar', regras: marcadas })}>
					<Trash2 size={16} />
					Excluir
				</button>
			</BarraSelecao>
			{confirmando?.acao === 'todas' && (
				<Dialogo
					titulo="Você quer mesmo liberar na rede pública?"
					confirmar="Liberar na rede pública"
					perigoso
					aoFechar={() => setConfirmando(null)}
					aoConfirmar={() =>
						void agir(
							'todas',
							confirmando.regras.map((r) => r.id),
						)
					}
				>
					<ListaConfirmacao itens={confirmando.regras.map((r) => ({ nome: r.nome }))} />
					<p>
						Em Wi-Fi de rua, hotel ou escola, qualquer aparelho da mesma rede vai poder tentar conexão com{' '}
						{confirmando.regras.length === 1 ? 'este programa' : 'estes programas'}. Em casa, a rede privada já basta.
					</p>
				</Dialogo>
			)}
			{confirmando?.acao === 'apagar' && (
				<Dialogo
					titulo={`Excluir ${plural(confirmando.regras.length, 'regra', 'regras')}?`}
					confirmar="Excluir com backup"
					perigoso
					aoFechar={() => setConfirmando(null)}
					aoConfirmar={() =>
						void mudar(
							'Excluindo regras',
							() =>
								api.mudarRegras(
									confirmando.regras.map((r) => r.id),
									'apagar',
								),
							(r) => plural(r.feitos, 'regra excluída', 'regras excluídas'),
							'firewall',
							'bloqueados',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={confirmando.regras.map((r) => ({ nome: r.nome, detalhe: r.permite ? 'Permite' : 'Bloqueia' }))} />
					<p>
						Se a regra permitia, o Windows costuma perguntar de novo quando o programa precisar receber conexões. Se ela bloqueava, o
						programa volta a ter acesso. Dá para restaurar na aba Backups, menos as regras criadas por este app.
					</p>
				</Dialogo>
			)}
			{desligando && (
				<Dialogo
					titulo={`Desligar o firewall em ${PERFIL[desligando] ?? desligando}?`}
					confirmar="Desligar firewall"
					perigoso
					aoFechar={() => setDesligando(null)}
					aoConfirmar={() => void perfil(desligando, false)}
				>
					<p>
						Qualquer aparelho nessa rede vai poder tentar entrar no PC. Só faça isso por pouco tempo, ou se o seu antivírus tiver firewall
						próprio ligado.
					</p>
				</Dialogo>
			)}
		</>
	);
}
