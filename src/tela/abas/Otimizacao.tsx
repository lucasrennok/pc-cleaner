import { Download, ExternalLink, Gamepad2, Info, TriangleAlert, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tamanho } from '../../compartilhado/formato.ts';
import type { AcaoPrograma, Ajuste, Dica, EstadoJogo, PlanoDeEnergia, ProgramaPesado } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Campo, Conteudo, Dialogo, Etiqueta, PedirAdmin, Secao, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';
import { MedidorDeFps, PlacaPorJogo } from './Fps.tsx';

const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { timeStyle: 'short' });
const PRAZOS: [number, string][] = [
	[0, 'Até o jogo fechar'],
	[5, 'Por 5 minutos'],
	[15, 'Por 15 minutos'],
	[30, 'Por 30 minutos'],
	[60, 'Por 1 hora'],
	[120, 'Por 2 horas'],
];

function ModoJogo() {
	const { estado, salvarConfig, avisar } = useLoja();
	const c = estado.config;
	const [j, setJ] = useState<EstadoJogo | null>(null);
	const [mudando, setMudando] = useState(false);
	useEffect(() => {
		const ler = () => void api.estadoJogo().then(setJ, () => {});
		ler();
		const t = window.setInterval(ler, 4000);
		return () => clearInterval(t);
	}, []);
	const fazer = async (acao: () => Promise<EstadoJogo>) => {
		setMudando(true);
		try {
			setJ(await acao());
		} catch (e) {
			avisar({ tipo: 'erro', titulo: 'O modo jogo não mudou', linhas: [(e as Error).message] });
		}
		setMudando(false);
	};
	if (!j) return null;
	return (
		<section className={`modo-jogo ${j.ligado ? 'ligado' : ''}`}>
			<div className="modo-jogo-topo">
				<Gamepad2 size={26} aria-hidden />
				<div>
					<h2>{j.ligado ? 'Modo jogo ligado' : j.jogo ? `Você está jogando ${j.jogo.nome}` : 'Modo jogo'}</h2>
					<p>
						{j.ligado
							? j.ate
								? `Tudo volta como era às ${hora(j.ate)}.`
								: j.jogo && c.detectarJogos
									? `Tudo volta como era quando ${j.jogo.nome} fechar.`
									: 'Tudo volta como era quando você desligar.'
							: 'Fecha e pausa o que você escolher abaixo, e devolve tudo depois.'}
					</p>
				</div>
				{!j.ligado && (
					<select aria-label="Duração" value={c.minutosJogo} onChange={(e) => void salvarConfig({ minutosJogo: Number(e.target.value) })}>
						{PRAZOS.map(([m, nome]) => (
							<option key={m} value={m}>
								{m === 0 && !c.detectarJogos ? 'Até eu desligar' : nome}
							</option>
						))}
					</select>
				)}
				<button
					className={j.ligado ? 'botao' : 'botao principal'}
					disabled={mudando}
					onClick={() => void fazer(() => (j.ligado ? api.desligarModoJogo() : api.ligarModoJogo(c.minutosJogo)))}
				>
					{mudando ? 'Mudando' : j.ligado ? 'Desligar e voltar ao normal' : 'Ligar agora'}
				</button>
			</div>
			{(j.feito.length > 0 || j.avisos.length > 0) && (
				<ul className="motivos">
					{j.feito.map((f) => (
						<li key={f}>{f}</li>
					))}
					{j.avisos.map((a) => (
						<li key={a} className="texto-atencao">
							{a}
						</li>
					))}
				</ul>
			)}
			{j.duvida && (
				<div className="linha">
					<div className="linha-texto">
						<strong>{j.duvida.nome} é um jogo?</strong>
						<p>Ficou em tela cheia e o app não reconheceu.</p>
					</div>
					<button className="botao" onClick={() => void fazer(api.marcarComoJogo)}>
						É um jogo
					</button>
				</div>
			)}
			<Campo
				nome="Perceber quando abro um jogo"
				texto="Olha qual janela está na frente e avisa se algo estiver pesando. O app fica ao lado do relógio."
			>
				<input type="checkbox" checked={c.detectarJogos} onChange={(e) => void salvarConfig({ detectarJogos: e.target.checked })} />
			</Campo>
			<Campo nome="Ligar o modo jogo sozinho" texto="Sem perguntar, 10 segundos depois de o jogo abrir.">
				<input
					type="checkbox"
					disabled={!c.detectarJogos}
					checked={c.modoJogoSozinho}
					onChange={(e) => void salvarConfig({ modoJogoSozinho: e.target.checked })}
				/>
			</Campo>
			{j.adicionados.length > 0 && (
				<p className="fraco">
					Jogos que você marcou:{' '}
					{j.adicionados.map((x) => (
						<button key={x.caminho} className="ligacao" title="Tirar da lista" onClick={() => void fazer(() => api.esquecerJogo(x.nome))}>
							{x.nome} (tirar)
						</button>
					))}
				</p>
			)}
		</section>
	);
}

function Programas({ itens }: { itens: ProgramaPesado[] }) {
	const { mudar, mudando, avisar, trocar } = useLoja();
	const [fechando, setFechando] = useState<ProgramaPesado | null>(null);
	const o = useOrdem(itens, { nome: (p) => p.nome, cpu: (p) => p.cpu, memoria: (p) => p.memoria, noJogo: (p) => p.noJogo });
	const escolher = (p: ProgramaPesado, acao: AcaoPrograma | null) =>
		void api.programaNoJogo(p.id, acao).then(
			// Mostra a escolha na hora. Medir tudo de novo levaria uns 5 segundos, com o campo parado.
			() => trocar('otimizacao', (d) => ({ ...d, programas: d.programas.map((x) => (x.id === p.id ? { ...x, noJogo: acao } : x)) })),
			(e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }),
		);
	return (
		<Secao titulo="Quem está pesando agora" conta={itens.length}>
			<p className="fraco">Medido por 3 segundos. Para um programa não abrir mais com o Windows, use a aba Inicialização.</p>
			<table>
				<thead>
					<tr>
						{o.th('nome', 'Programa')}
						{o.th('cpu', 'Processador', true)}
						{o.th('memoria', 'Memória', true)}
						{o.th('noJogo', 'No modo jogo')}
						<th />
					</tr>
				</thead>
				<tbody>
					{o.lista.map((p) => (
						<tr key={p.id}>
							<td>
								<strong>{p.nome}</strong>
								{p.dica && <p>{p.dica}</p>}
								{p.bloqueio && <p>{p.bloqueio}.</p>}
							</td>
							<td className="numero">{p.aberto ? `${p.cpu.toFixed(1).replace('.', ',')}%` : 'Fechado'}</td>
							<td className="numero">{p.aberto ? tamanho(p.memoria) : ''}</td>
							<td>
								{!p.bloqueio && (
									<select
										aria-label={`${p.nome} no modo jogo`}
										value={p.noJogo ?? ''}
										onChange={(e) => escolher(p, (e.target.value || null) as AcaoPrograma | null)}
									>
										<option value="">Deixar como está</option>
										<option value="prioridade">Deixar por último</option>
										<option value="fechar">Fechar e reabrir depois</option>
									</select>
								)}
							</td>
							<td className="direita">
								{!p.bloqueio && p.aberto && (
									<button className="botao" disabled={!!mudando} onClick={() => setFechando(p)}>
										Fechar agora
									</button>
								)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
			{fechando && (
				<Dialogo
					titulo={`Fechar ${fechando.nome}?`}
					confirmar="Fechar programa"
					aoFechar={() => setFechando(null)}
					aoConfirmar={() =>
						void mudar(
							'Fechando',
							() => api.fecharProgramas([fechando.id]),
							(r) => `${fechando.nome} fechado, ${tamanho(r.bytes)} de memória livres`,
							'otimizacao',
						)
					}
				>
					<p>Salve o que estiver fazendo nele antes. Se ele perguntar algo, o app não força e ele continua aberto.</p>
				</Dialogo>
			)}
		</Secao>
	);
}

/** Marca ou desmarca um ajuste para o modo jogo e já mostra a escolha. */
function useNoModoJogo() {
	const { trocar } = useLoja();
	return (id: string, ligar: boolean) =>
		void api
			.ajusteNoJogo(id, ligar)
			.then(() => trocar('otimizacao', (d) => ({ ...d, ajustes: d.ajustes.map((a) => (a.id === id ? { ...a, noJogo: ligar } : a)) })));
}

function Energia({ e, ajuste }: { e: PlanoDeEnergia; ajuste: Ajuste | undefined }) {
	const { mudar, mudando } = useLoja();
	const noModoJogo = useNoModoJogo();
	return (
		<Secao titulo="Plano de energia">
			<div className="linha">
				<Zap size={18} className={e.recomendado ? 'texto-atencao' : 'fraco'} aria-hidden />
				<div className="linha-texto">
					<strong>
						Em uso agora: {e.atual}
						{e.deslizante && `, com o controle do Windows em ${e.deslizante}`}
					</strong>
					{e.recomendado && <p>Recomendado para jogar: {e.recomendado}</p>}
					<p>{e.texto}</p>
					{!e.naTomada && <p className="texto-atencao">O PC está na bateria. O plano rápido só faz diferença de verdade na tomada.</p>}
				</div>
				{e.mudar && ajuste && (
					<>
						<label className="opcao-curta">
							<input type="checkbox" checked={ajuste.noJogo} onChange={(x) => noModoJogo('energia', x.target.checked)} />
							Só no modo jogo
						</label>
						<button
							className="botao"
							disabled={!!mudando}
							onClick={() =>
								void mudar(
									'Mudando o plano de energia',
									() => api.mudarAjuste('energia', 'aplicar'),
									() => `Plano ${e.recomendado} em uso`,
									'otimizacao',
								)
							}
						>
							Usar agora
						</button>
					</>
				)}
				{ajuste?.mudado && (
					<button
						className="botao"
						disabled={!!mudando}
						onClick={() =>
							void mudar(
								'Mudando o plano de energia',
								() => api.mudarAjuste('energia', 'voltar'),
								() => 'Voltou ao plano de antes',
								'otimizacao',
							)
						}
					>
						Voltar como era
					</button>
				)}
			</div>
		</Secao>
	);
}

function Ajustes({ itens }: { itens: Ajuste[] }) {
	const { mudar, mudando, estado } = useLoja();
	const noModoJogo = useNoModoJogo();
	const [fazendo, setFazendo] = useState<{ a: Ajuste; acao: 'aplicar' | 'voltar' } | null>(null);
	const pode = (a: Ajuste) => !a.precisaAdmin || estado.administrador || estado.demonstracao;
	return (
		<Secao titulo="Ajustes do Windows" conta={itens.length}>
			<PedirAdmin quando={itens.some((a) => a.precisaAdmin) && !estado.demonstracao} />
			{itens.map((a) => (
				<div key={a.id} className="linha">
					<div className="linha-texto">
						<strong>{a.nome}</strong> {a.ganhoPequeno && <Etiqueta tom="calmo">Ganho pequeno</Etiqueta>}
						<p>{a.explicacao}</p>
						{a.alerta && !a.pronto && <p className="texto-atencao">{a.alerta}</p>}
					</div>
					{a.pronto && <Etiqueta tom="certo">{a.mudado ? 'Mudado pelo app' : 'Já está assim'}</Etiqueta>}
					{a.podeNoJogo && (!a.pronto || a.noJogo) && (
						<label className="opcao-curta">
							<input type="checkbox" checked={a.noJogo} onChange={(e) => noModoJogo(a.id, e.target.checked)} />
							No modo jogo
						</label>
					)}
					{a.mudado ? (
						<button className="botao" disabled={!pode(a) || !!mudando} onClick={() => setFazendo({ a, acao: 'voltar' })}>
							Voltar como era
						</button>
					) : (
						!a.pronto &&
						!a.soNoJogo && (
							<button className="botao" disabled={!pode(a) || !!mudando} onClick={() => setFazendo({ a, acao: 'aplicar' })}>
								Mudar de vez
							</button>
						)
					)}
				</div>
			))}
			{fazendo && (
				<Dialogo
					titulo={fazendo.acao === 'aplicar' ? `${fazendo.a.nome}?` : 'Voltar como era?'}
					confirmar={fazendo.acao === 'aplicar' ? 'Mudar de vez' : 'Voltar como era'}
					aoFechar={() => setFazendo(null)}
					aoConfirmar={() =>
						void mudar(
							'Mudando o Windows',
							() => api.mudarAjuste(fazendo.a.id, fazendo.acao),
							() => (fazendo.acao === 'aplicar' ? 'Ajuste aplicado' : 'Voltou como era'),
							'otimizacao',
						)
					}
				>
					<p>{fazendo.a.explicacao}</p>
					{fazendo.acao === 'aplicar' && fazendo.a.alerta && <p className="texto-perigo">{fazendo.a.alerta}</p>}
					{fazendo.acao === 'aplicar' && <p>O app guarda como estava antes. Você pode voltar por aqui quando quiser.</p>}
					{fazendo.a.reiniciar && <p>Só vale depois de reiniciar o PC.</p>}
				</Dialogo>
			)}
		</Secao>
	);
}

function Drivers() {
	const { dados, mudar, mudando, avisar, analisar, lendo, estado } = useLoja();
	const [instalando, setInstalando] = useState(false);
	const [verificando, setVerificando] = useState(false);
	const d = dados.drivers;
	const o = useOrdem(d?.drivers ?? [], { nome: (x) => x.nome, versao: (x) => x.versao, data: (x) => x.data });
	const ocupado = lendo.has('drivers');
	const responder = (r: 'atualizado' | 'nunca') =>
		void api.responderAvisoPlaca(r).then(
			() => {
				avisar({
					tipo: 'certo',
					titulo: r === 'nunca' ? 'O app não vai mais lembrar do driver da placa de vídeo' : 'O app só volta a lembrar daqui a 60 dias',
					linhas: [],
				});
				return analisar('drivers');
			},
			(e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }),
		);
	const verificar = async () => {
		setVerificando(true);
		try {
			avisar({ tipo: 'certo', titulo: await api.verificarWindows(), linhas: [] });
		} catch (e) {
			avisar({ tipo: 'erro', titulo: (e as Error).message, linhas: [] });
		}
		setVerificando(false);
	};
	return (
		<Secao titulo="Drivers e DLLs">
			<div className="filtros">
				<button className="botao" disabled={ocupado} onClick={() => void analisar('drivers')}>
					{ocupado ? 'Procurando' : d ? 'Procurar de novo' : 'Procurar problemas'}
				</button>
				<button
					className="botao"
					disabled={verificando || !!mudando || !(estado.administrador || estado.demonstracao)}
					title={estado.administrador ? undefined : 'Precisa do app aberto como administrador'}
					onClick={() => void verificar()}
				>
					{verificando ? 'Verificando, leva até 20 minutos' : 'Verificar arquivos do Windows'}
				</button>
			</div>
			{!d && <p className="fraco">Confere os drivers, procura novos no Windows Update e vê se falta alguma DLL que os jogos usam.</p>}
			{d && (
				<>
					{d.problemas.map((p) => (
						<div key={p.nome + p.codigo} className="linha">
							<div className="linha-texto">
								<strong>{p.nome}</strong>
								<p>{p.texto}</p>
							</div>
							<Etiqueta tom="perigo">Com problema</Etiqueta>
						</div>
					))}
					{d.avisoPlaca && (
						<div className="linha">
							<div className="linha-texto">
								<strong>Pode haver driver novo para a {d.avisoPlaca.placa}</strong>
								<p>
									O {d.avisoPlaca.versao} tem {d.avisoPlaca.meses} meses. Confira no {d.avisoPlaca.app}, que sabe qual é a versão mais
									recente.
								</p>
							</div>
							<button className="botao" onClick={() => responder('atualizado')}>
								Já está atualizado
							</button>
							<button className="botao" onClick={() => responder('nunca')}>
								Não avisar mais
							</button>
						</div>
					)}
					{d.novos.length > 0 && (
						<div className="linha">
							<div className="linha-texto">
								<strong>O Windows Update tem drivers novos</strong>
								<p>{d.novos.join(', ')}</p>
							</div>
							<button className="botao" onClick={() => void api.abrirWindowsUpdate()}>
								<ExternalLink size={16} />
								Abrir o Windows Update
							</button>
						</div>
					)}
					{d.reclamacoes.map((r) => (
						<div key={r.programa + r.dll} className="linha">
							<div className="linha-texto">
								<strong>
									{r.programa} não achou {r.dll}
								</strong>
								<p>
									Em {new Date(r.quando).toLocaleDateString('pt-BR')}. Não baixe DLL solta de sites: costuma vir com vírus. Instale o
									componente abaixo ou reinstale o programa.
								</p>
							</div>
						</div>
					))}
					{d.componentes.map((c) => (
						<div key={c.id} className="linha">
							<div className="linha-texto">
								<strong>{c.nome}</strong>
								<p>{c.explicacao}</p>
								<p className="caminho">Falta: {c.faltando.join(', ')}</p>
							</div>
						</div>
					))}
					{d.componentes.length > 0 && (
						<p className="solto-acima">
							<button className="botao principal" disabled={!!mudando} onClick={() => setInstalando(true)}>
								<Download size={16} />
								Instalar os que faltam
							</button>
						</p>
					)}
					{!d.problemas.length && !d.novos.length && !d.reclamacoes.length && !d.componentes.length && (
						<p>Tudo certo com os drivers e as DLLs comuns.</p>
					)}
					{d.falhas.map((f) => (
						<p key={f} className="texto-atencao">
							{f}
						</p>
					))}
					<table>
						<thead>
							<tr>
								{o.th('nome', 'Driver')}
								{o.th('versao', 'Versão')}
								{o.th('data', 'Data')}
								<th />
							</tr>
						</thead>
						<tbody>
							{o.lista.map((x) => (
								<tr key={x.nome + x.versao}>
									<td>
										<strong>{x.nome}</strong>
										<p>{x.tipo}</p>
										{x.nota && <p className="texto-atencao">{x.nota}</p>}
									</td>
									<td>{x.versao}</td>
									<td>{x.data?.split('-').reverse().join('/')}</td>
									<td className="direita">
										{x.site && (
											<button className="botao" onClick={() => void api.abrirSiteOficial(x.site!)}>
												<ExternalLink size={16} />
												Site oficial
											</button>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</>
			)}
			{instalando && d && (
				<Dialogo
					titulo="Instalar os componentes que faltam?"
					confirmar="Aceitar e instalar"
					aoFechar={() => setInstalando(false)}
					aoConfirmar={() =>
						void mudar(
							'Instalando',
							() => api.instalarComponentes(d.componentes.map((c) => c.id)),
							(r) => (r.feitos === 1 ? '1 componente instalado' : `${r.feitos} componentes instalados`),
							'drivers',
						)
					}
				>
					<p>{d.componentes.map((c) => c.nome).join(', ')}.</p>
					<p>
						São pacotes oficiais da Microsoft, baixados pelo winget. Instalar aceita os termos de uso deles. O Windows pode pedir permissão.
					</p>
				</Dialogo>
			)}
		</Secao>
	);
}

function Dicas({ titulo, itens }: { titulo: string; itens: Dica[] }) {
	return (
		<Secao titulo={titulo} conta={itens.length}>
			{itens.map((x) => (
				<div key={x.nome} className="linha">
					{x.tom === 'atencao' ? <TriangleAlert size={18} className="texto-atencao" /> : <Info size={18} className="fraco" />}
					<div className="linha-texto">
						<strong>{x.nome}</strong>
						<p>{x.texto}</p>
					</div>
				</div>
			))}
		</Secao>
	);
}

export function Otimizacao() {
	const { dados } = useLoja();
	const d = dados.otimizacao;
	return (
		<>
			<Cabecalho
				titulo="Otimização"
				texto="Deixa o PC livre para o jogo. Tudo o que o app muda aqui pode voltar como era."
				chaves={['otimizacao', 'placas']}
			/>
			<ModoJogo />
			<MedidorDeFps />
			<Conteudo chave="otimizacao" dados={d && [d]} vazio="">
				{d && (
					<>
						{d.energia && <Energia e={d.energia} ajuste={d.ajustes.find((a) => a.id === 'energia')} />}
						<PlacaPorJogo />
						{d.estabilidade.length > 0 && <Dicas titulo="O que pode travar ou fechar seus jogos" itens={d.estabilidade} />}
						{d.dicas.length > 0 && <Dicas titulo="O que mais faz diferença neste PC" itens={d.dicas} />}
						<Programas itens={d.programas} />
						<Ajustes itens={d.ajustes.filter((a) => a.id !== 'energia' || !d.energia)} />
					</>
				)}
			</Conteudo>
			<Drivers />
		</>
	);
}
