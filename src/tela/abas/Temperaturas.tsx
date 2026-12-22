import { ExternalLink, Fan, Flame, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tamanho } from '../../compartilhado/formato.ts';
import type {
	AjusteTermico,
	AlvoEstresse,
	EstadoTermico,
	ModoVentoinha,
	PeriodoTermico,
	PontoTermico,
	ResultadoEstresse,
} from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Campo, Dialogo, Etiqueta, PedirAdmin } from '../componentes.tsx';
import { Grafico, SERIES } from '../Grafico.tsx';
import { useLoja } from '../loja.tsx';
import { PortaSenha } from '../SenhaMestra.tsx';
import { Numero } from './Configuracoes.tsx';

const PERIODOS: Record<PeriodoTermico, string> = { agora: '10 minutos', hora: '1 hora', dia: '24 horas', semana: '7 dias' };
const MODOS: Record<ModoVentoinha, [string, string]> = {
	automatico: ['Automático', 'O próprio PC decide. É o mais seguro e o mais silencioso.'],
	curva: ['Conforme a temperatura', 'Você escolhe a velocidade em cada temperatura.'],
	fixa: ['Velocidade fixa', 'Sempre a mesma, até esquentar demais.'],
	maximo: ['Sempre no máximo', 'O mais frio e o mais barulhento.'],
};
const graus = (t: number | null | undefined) => (t === null || t === undefined ? 'Sem leitura' : `${Math.round(t)} °C`);
const faixa = (f: { inicio: number; maxima: number } | null, unidade = '°C') =>
	f ? `${Math.round(f.inicio)} para ${Math.round(f.maxima)} ${unidade}` : 'Não medido';

function situacao(e: EstadoTermico): ['certo' | 'atencao' | 'perigo', string] | null {
	const l = e.leitura;
	const t = Math.max(l?.placa?.temp ?? 0, l?.processador.temp ?? 0);
	if (!l || !t) return null;
	if (l.placa?.freadaPorCalor) return ['perigo', 'Quente demais: a placa de vídeo está se freando sozinha, e o FPS cai'];
	if (t >= 92) return ['perigo', 'Quente demais. Feche o jogo e veja se a saída de ar está livre'];
	if (t >= 84) return ['atencao', 'Quente, mas dentro do que um notebook aguenta em jogo pesado'];
	return ['certo', 'Temperatura normal'];
}

function Resultado({ r }: { r: ResultadoEstresse }) {
	return (
		<div className="resultado">
			<p>
				<Etiqueta tom={r.passou ? 'certo' : 'atencao'}>{r.passou ? 'Passou' : 'Interrompido'}</Etiqueta> <strong>{r.motivo}</strong>
			</p>
			<dl className="numeros">
				<div>
					<dt>Placa de vídeo</dt>
					<dd>{faixa(r.placa)}</dd>
				</div>
				<div>
					<dt>Processador</dt>
					<dd>{faixa(r.processador)}</dd>
				</div>
				<div>
					<dt>Ventoinha</dt>
					<dd>{faixa(r.ventoinha, r.ventoinha?.unidade)}</dd>
				</div>
				<div>
					<dt>Duração</dt>
					<dd>{r.segundos} s</dd>
				</div>
			</dl>
			{r.notas.map((n) => (
				<p key={n}>{n}</p>
			))}
		</div>
	);
}

function Controles({ e, mudar }: { e: EstadoTermico; mudar(fazer: () => Promise<EstadoTermico>, titulo?: string): Promise<void> }) {
	const { avisar } = useLoja();
	const [a, setA] = useState<AjusteTermico>(e.ajuste);
	const [alvo, setAlvo] = useState<AlvoEstresse>('ambos');
	const [minutos, setMinutos] = useState(3);
	const [corte, setCorte] = useState(88);
	const [confirmando, setConfirmando] = useState(false);
	const [testando, setTestando] = useState(false);
	const temControle = !!e.leitura?.controle;
	const soMaximo = e.leitura?.ajusteVentoinha === 'maximo';
	const modos = (Object.entries(MODOS) as [ModoVentoinha, [string, string]][]).filter(
		([m]) => !soMaximo || m === 'automatico' || m === 'maximo',
	);
	const v = (m: Partial<AjusteTermico['ventoinha']>) => setA((x) => ({ ...x, ventoinha: { ...x.ventoinha, ...m } }));
	const l = (m: Partial<AjusteTermico['limite']>) => setA((x) => ({ ...x, limite: { ...x.limite, ...m } }));
	const nada = a.ventoinha.modo === 'automatico' && !a.limite.ligado;
	const testar = async () => {
		setTestando(true);
		try {
			avisar({ tipo: 'certo', titulo: 'Teste da ventoinha', linhas: [await api.testarVentoinha()] });
		} catch (x) {
			avisar({ tipo: 'erro', titulo: (x as Error).message, linhas: [] });
		}
		setTestando(false);
	};
	return (
		<>
			<section className="campos">
				<h2>Ventoinha</h2>
				{e.problemaVentoinha && (
					<p className="texto-atencao" role="alert">
						{e.problemaVentoinha}
					</p>
				)}
				{temControle && !e.problemaVentoinha && e.disputam.length > 0 && (
					<p className="texto-atencao">
						Aberto agora e também manda na ventoinha: {e.disputam.join(', ')}. Feche antes de aplicar, para um não desfazer o que o outro
						faz.
					</p>
				)}
				{!temControle && <p className="fraco">O limite de temperatura e o teste de estresse abaixo funcionam mesmo assim.</p>}
				{temControle && (
					<>
						<fieldset className="modos">
							<legend className="so-leitor">Como a ventoinha funciona</legend>
							{modos.map(([m, [nome, texto]]) => (
								<label key={m} className="opcao">
									<input type="radio" name="modo" checked={a.ventoinha.modo === m} onChange={() => v({ modo: m })} />
									<span>
										<strong>{nome}</strong>
										<p className="fraco">{texto}</p>
									</span>
								</label>
							))}
						</fieldset>
						{a.ventoinha.modo === 'fixa' && (
							<label className="deslizante">
								<span>Velocidade</span>
								<input
									type="range"
									min={30}
									max={100}
									step={5}
									value={a.ventoinha.fixa}
									onChange={(x) => v({ fixa: Number(x.target.value) })}
								/>
								<strong>{a.ventoinha.fixa}%</strong>
							</label>
						)}
						{a.ventoinha.modo === 'curva' &&
							a.ventoinha.curva.map(([t, p], i, todos) => (
								<label key={t} className="deslizante">
									<span>{i === 0 ? `Até ${t} °C` : `Em ${t} °C`}</span>
									<input
										type="range"
										min={30}
										max={100}
										step={5}
										value={p}
										disabled={i === todos.length - 1}
										onChange={(x) => {
											const novo = Number(x.target.value);
											// Quem vem depois nunca fica mais lento do que quem vem antes.
											v({ curva: todos.map(([tt, pp], k) => [tt, k === i ? novo : k > i ? Math.max(pp, novo) : Math.min(pp, novo)]) });
										}}
									/>
									<strong>{p}%</strong>
								</label>
							))}
						<p className="fraco">
							{soMaximo
								? 'O fabricante só deixa outros programas ligarem no máximo ou devolverem ao automático.'
								: 'Nunca fica abaixo de 30%, e vai a 100% se passar de 90 °C.'}
						</p>
					</>
				)}

				<h2>Limite de temperatura</h2>
				<Campo
					nome="Agir quando esquentar"
					texto="Segura o PC aos poucos e solta quando esfria 8 graus. O jogo pode perder FPS enquanto isso."
				>
					<input type="checkbox" checked={a.limite.ligado} onChange={(x) => l({ ligado: x.target.checked })} />
				</Campo>
				{a.limite.ligado && (
					<>
						<Campo nome="Temperatura" texto="Entre 65 e 95 °C. Em notebooks, menos de 80 costuma limitar o tempo todo.">
							<Numero valor={a.limite.temperatura} unidade="°C" minimo={65} maximo={95} aoSalvar={(n) => l({ temperatura: n })} />
						</Campo>
						<Campo nome="Diminuir o processador" texto="Primeiro desliga o turbo, depois baixa para 80% e 60%.">
							<input type="checkbox" checked={a.limite.processador} onChange={(x) => l({ processador: x.target.checked })} />
						</Campo>
						<Campo
							nome="Diminuir a placa de vídeo"
							texto="Baixa o clock máximo para 80%, 65% e 50%. Algumas placas de notebook não aceitam."
						>
							<input type="checkbox" checked={a.limite.placa} onChange={(x) => l({ placa: x.target.checked })} />
						</Campo>
						{temControle && (
							<Campo nome="Ventoinha no máximo" texto="Enquanto estiver acima do limite.">
								<input type="checkbox" checked={a.limite.ventoinha} onChange={(x) => l({ ventoinha: x.target.checked })} />
							</Campo>
						)}
					</>
				)}
				<div className="acoes">
					<button
						className="botao principal"
						disabled={nada && !e.valendo}
						onClick={() => void mudar(() => api.ajustarTermica(a), nada ? 'Voltou ao automático' : 'Ajuste valendo')}
					>
						Aplicar
					</button>
					{temControle && (
						<button className="botao" disabled={testando || !!e.estresse} onClick={() => void testar()}>
							<Fan size={16} className={testando ? 'gira' : ''} />
							{testando ? 'Testando por 12 segundos' : 'Testar ventoinha'}
						</button>
					)}
				</div>
				<p className="fraco">Vale enquanto o app estiver aberto, até ao lado do relógio. Ao sair, tudo volta ao automático.</p>

				<h2>Undervolt</h2>
				<div className="campo">
					<span>
						<strong>Precisa de undervolt?</strong>
						<p>
							Diminui a voltagem e a temperatura quase sem perder FPS. O PC Cleaner não faz, porque exige um driver com acesso total ao PC.
							Use o MSI Afterburner.
						</p>
					</span>
					<button className="botao" onClick={() => void api.abrirSiteOficial('afterburner')}>
						<ExternalLink size={16} />
						Site do Afterburner
					</button>
				</div>

				<h2>Teste de estresse</h2>
				<p className="fraco">
					Usa o PC no máximo para ver até onde a temperatura vai. Para sozinho se chegar ao limite ou se um sensor falhar.
				</p>
				<Campo nome="O que testar" texto="A placa de vídeo abre uma janela, que precisa ficar visível.">
					<select value={alvo} onChange={(x) => setAlvo(x.target.value as AlvoEstresse)}>
						<option value="ambos">Os dois juntos</option>
						<option value="placa">Placa de vídeo</option>
						<option value="processador">Processador</option>
					</select>
				</Campo>
				<Campo nome="Duração" texto="Com 3 minutos já dá para ver se a refrigeração dá conta.">
					<Numero valor={minutos} unidade="minutos" minimo={1} maximo={10} aoSalvar={setMinutos} />
				</Campo>
				<Campo nome="Parar em" texto="Entre 70 e 95 °C.">
					<Numero valor={corte} unidade="°C" minimo={70} maximo={95} aoSalvar={setCorte} />
				</Campo>
				<div className="acoes">
					<button className="botao" disabled={!!e.estresse} onClick={() => setConfirmando(true)}>
						<Flame size={16} />
						Começar teste
					</button>
				</div>
			</section>
			{confirmando && (
				<Dialogo
					titulo="Começar o teste de estresse?"
					confirmar="Começar teste"
					aoFechar={() => setConfirmando(false)}
					aoConfirmar={() => void mudar(() => api.iniciarEstresse(alvo, minutos, corte))}
				>
					<p>O PC vai esquentar e ficar lento por {minutos === 1 ? '1 minuto' : `${minutos} minutos`}. Salve o que estiver fazendo.</p>
					<p>Deixe o notebook na tomada, em uma mesa, com as saídas de ar livres.</p>
				</Dialogo>
			)}
		</>
	);
}

export function Temperaturas() {
	const { estado, avisar, cofre } = useLoja();
	const [e, setE] = useState<EstadoTermico | null>(null);
	const [periodo, setPeriodo] = useState<PeriodoTermico>('agora');
	const [pontos, setPontos] = useState<PontoTermico[]>([]);
	const admin = estado.administrador || estado.demonstracao;

	useEffect(() => {
		let vivo = true;
		const ler = async () => {
			// Com a janela escondida, os sensores descansam.
			if (document.hidden) return;
			try {
				const [novo, p] = await Promise.all([api.estadoTermico(), api.historicoTermico(periodo)]);
				if (vivo) {
					setE(novo);
					setPontos(p);
				}
			} catch {
				// O erro já foi para o log; tenta de novo na próxima volta.
			}
		};
		void ler();
		const t = window.setInterval(() => void ler(), 2000);
		return () => {
			vivo = false;
			clearInterval(t);
		};
	}, [periodo]);

	const mudar = async (fazer: () => Promise<EstadoTermico>, titulo?: string) => {
		try {
			setE(await fazer());
			if (titulo) avisar({ tipo: 'certo', titulo, linhas: [] });
		} catch (x) {
			avisar({ tipo: 'erro', titulo: (x as Error).message, linhas: [] });
		}
	};

	const l = e?.leitura;
	const s = e && situacao(e);
	return (
		<>
			<Cabecalho titulo="Temperaturas" texto="Mede enquanto esta aba está aberta. Com um ajuste valendo, continua ao lado do relógio.">
				{(e?.valendo || e?.estresse) && (
					<button className="botao perigo" onClick={() => void mudar(api.pararTermica, 'Tudo voltou ao automático')}>
						<Square size={14} />
						Parar tudo
					</button>
				)}
			</Cabecalho>
			{e?.estresse && (
				<div className="faixa" role="status">
					<Flame size={18} />
					<div>
						<strong>Teste em andamento, faltam {e.estresse.restam} s</strong>
						<p>Para sozinho em {e.estresse.corte} °C.</p>
					</div>
				</div>
			)}
			{e?.limitando && <p className="texto-atencao">O limite foi atingido e o PC está mais lento até esfriar.</p>}
			{!l && (
				<div className="vazio">
					<p>Abrindo os sensores. A primeira leitura leva alguns segundos.</p>
				</div>
			)}
			{l && (
				<>
					{s && <h2 className={s[0] === 'certo' ? '' : `texto-${s[0]}`}>{s[1]}</h2>}
					<dl className="numeros">
						<div>
							<dt>Placa de vídeo</dt>
							<dd>{l.placa?.dormindo && l.placa.temp === null ? 'Dormindo' : graus(l.placa?.temp)}</dd>
						</div>
						<div>
							<dt>Processador{l.processador.fonte.includes('aproximada') ? ' (aproximada)' : ''}</dt>
							<dd>{graus(l.processador.temp)}</dd>
						</div>
						{l.ventoinhas.map((x) => (
							<div key={x.nome}>
								<dt>Ventoinha: {x.nome.toLowerCase()}</dt>
								<dd>{x.rpm !== null && x.rpm !== undefined ? `${x.rpm} RPM` : `${x.porcento ?? '?'}%`}</dd>
							</div>
						))}
						<div>
							<dt>Uso da placa</dt>
							<dd>{l.placa?.uso ?? '?'}%</dd>
						</div>
						<div>
							<dt>Uso do processador</dt>
							<dd>{l.processador.uso}%</dd>
						</div>
						{l.placa?.watts != null && (
							<div>
								<dt>Consumo da placa</dt>
								<dd>{Math.round(l.placa.watts)} W</dd>
							</div>
						)}
						{l.placa?.clock != null && (
							<div>
								<dt>Clock da placa</dt>
								<dd>{Math.round(l.placa.clock)} MHz</dd>
							</div>
						)}
						{l.placa?.memoriaUsada != null && (
							<div>
								<dt>Memória de vídeo</dt>
								<dd>
									{tamanho(l.placa.memoriaUsada)} de {tamanho(l.placa.memoriaTotal ?? 0)}
								</dd>
							</div>
						)}
					</dl>
					{l.placa?.dormindo && l.placa.temp === null && (
						<p className="fraco">
							A placa de vídeo está desligada para economizar energia, porque nenhum programa está usando. A temperatura aparece quando um
							jogo abrir.
						</p>
					)}
					{!l.placa && <p className="fraco">Nenhuma placa de vídeo deste PC informou a temperatura.</p>}
					{l.processador.temp === null && (
						<p className="fraco">
							Nada neste PC informou a temperatura do processador. Veja o motivo em "De onde vêm as leituras", no fim da página. Uma saída
							que funciona em quase todo PC é abrir o MSI Afterburner com o gráfico "CPU temperature" ligado.
						</p>
					)}
					<div className="filtros">
						{(Object.entries(PERIODOS) as [PeriodoTermico, string][]).map(([p, nome]) => (
							<button key={p} className="botao" aria-pressed={periodo === p} onClick={() => setPeriodo(p)}>
								{nome}
							</button>
						))}
					</div>
					<Grafico
						pontos={pontos}
						limite={e.valendo && e.ajuste.limite.ligado ? e.ajuste.limite.temperatura : null}
						longo={periodo === 'dia' || periodo === 'semana'}
					/>
					<table>
						<thead>
							<tr>
								<th>Em {PERIODOS[periodo]}</th>
								<th className="direita">Mais baixa</th>
								<th className="direita">Média</th>
								<th className="direita">Mais alta</th>
							</tr>
						</thead>
						<tbody>
							{SERIES.map(([k, nome]) => {
								const v = pontos.map((p) => p[k]).filter((x): x is number => x !== null);
								return (
									<tr key={k}>
										<td>{nome}</td>
										<td className="numero">{v.length ? graus(Math.min(...v)) : 'Sem leitura'}</td>
										<td className="numero">{v.length ? graus(v.reduce((x, y) => x + y, 0) / v.length) : ''}</td>
										<td className="numero">{v.length ? graus(Math.max(...v)) : ''}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
					{e.ultimoEstresse && (
						<>
							<h2 className="solto">Último teste de estresse</h2>
							<Resultado r={e.ultimoEstresse} />
						</>
					)}
					{(l.fontes?.length ?? 0) > 0 && (
						<>
							<h2 className="solto">De onde vêm as leituras</h2>
							{l.fontes?.map((f) => (
								<div key={f.nome} className="linha">
									<div className="linha-texto">
										<strong>{f.nome}</strong>
										<p>{f.texto}</p>
									</div>
									<Etiqueta tom={f.ok ? 'certo' : 'calmo'}>{f.ok ? 'Em uso' : 'Fora'}</Etiqueta>
								</div>
							))}
						</>
					)}
					<h2 className="solto">Controles do hardware</h2>
					{l.semControle && (
						<div className="nota" role="note">
							<Fan size={18} />
							<p>
								<strong>Ventoinha: não é possível controlar por falta de compatibilidade ou problema específico.</strong>{' '}
								{l.semControle.texto}
							</p>
							{l.semControle.suporteGigabyte && (
								<button className="botao" onClick={() => void api.abrirSiteOficial('gigabyte')}>
									<ExternalLink size={16} />
									Suporte da Gigabyte
								</button>
							)}
						</div>
					)}
					{admin ? (
						<PortaSenha texto="Mexer na ventoinha e nos limites é delicado, então precisa da senha mestra.">
							<Controles key={String(cofre?.aberto)} e={e} mudar={mudar} />
						</PortaSenha>
					) : (
						<PedirAdmin quando texto="A ventoinha, os limites e o teste de estresse só funcionam com o app aberto como administrador." />
					)}
				</>
			)}
		</>
	);
}
