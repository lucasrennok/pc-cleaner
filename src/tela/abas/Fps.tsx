import { Gauge, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { EscolhaDePlaca, EstadoMedidor, Jogo, Medicao } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Campo, Etiqueta, PedirAdmin, Secao, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const n = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Compara a última de cada momento, no mesmo jogo. */
function Comparar({ medicoes }: { medicoes: Medicao[] }) {
	const jogos = [...new Set(medicoes.map((m) => m.jogo))];
	return jogos.map((jogo) => {
		const antes = medicoes.find((m) => m.jogo === jogo && m.momento === 'antes');
		const depois = medicoes.find((m) => m.jogo === jogo && m.momento === 'depois');
		if (!antes || !depois) return null;
		const mudou = (a: number, b: number) => (a ? Math.round((b / a - 1) * 100) : 0);
		const media = mudou(antes.media, depois.media);
		const baixo = mudou(antes.baixo, depois.baixo);
		// Duas medições iguais já variam uns 3%, então menos que isso não quer dizer nada.
		const nada = Math.abs(media) < 4 && Math.abs(baixo) < 4;
		const sinal = (v: number) => `${v > 0 ? '+' : ''}${v}%`;
		return (
			<div key={jogo} className="linha">
				<div className="linha-texto">
					<strong>{jogo}: antes e depois</strong>
					<p>
						Média de {n(antes.media)} para {n(depois.media)} FPS ({sinal(media)}). Piores momentos de {n(antes.baixo)} para{' '}
						{n(depois.baixo)} ({sinal(baixo)}). Travadinhas por minuto de {n(antes.travadas)} para {n(depois.travadas)}.
					</p>
				</div>
				<Etiqueta tom={nada ? 'calmo' : media + baixo > 0 ? 'certo' : 'perigo'}>
					{nada ? 'Sem diferença de verdade' : media + baixo > 0 ? 'Melhorou' : 'Piorou'}
				</Etiqueta>
			</div>
		);
	});
}

export function MedidorDeFps() {
	const { estado, salvarConfig, avisar } = useLoja();
	const ligado = estado.config.medidorFps;
	const admin = estado.administrador || estado.demonstracao;
	const [m, setM] = useState<EstadoMedidor | null>(null);
	const [abertos, setAbertos] = useState<Jogo[] | null>(null);
	const [lendo, setLendo] = useState(false);
	const [caminho, setCaminho] = useState('');
	const [segundos, setSegundos] = useState(60);
	const [momento, setMomento] = useState<'antes' | 'depois'>('antes');
	const o = useOrdem(m?.medicoes ?? [], {
		jogo: (x) => x.jogo,
		media: (x) => x.media,
		baixo: (x) => x.baixo,
		travadas: (x) => x.travadas,
		quando: (x) => x.quando,
	});
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	const medindo = m?.medindo ?? null;
	useEffect(() => {
		if (!ligado) return;
		const ler = () => void api.estadoMedidor().then(setM, () => {});
		ler();
		const t = window.setInterval(ler, medindo ? 1000 : 5000);
		return () => clearInterval(t);
	}, [ligado, medindo !== null]);
	const listar = async () => {
		setLendo(true);
		try {
			const l = await api.programasParaMedir();
			setAbertos(l);
			setCaminho(l[0]?.caminho ?? '');
		} catch (e) {
			falhou(e as Error);
		}
		setLendo(false);
	};
	const falta = medindo && Math.max(0, Math.ceil(((Date.now() < medindo.comeca ? medindo.comeca : medindo.termina) - Date.now()) / 1000));
	return (
		<Secao titulo="Medidor de FPS">
			<Campo
				nome="Usar o medidor"
				texto="Mostra se um ajuste ajudou de verdade. Só gasta alguma coisa enquanto mede, e bem pouco. Usa o PresentMon, da Intel, que não entra no jogo. O app baixa ele do GitHub na primeira vez, com 0,4 MB."
			>
				<input type="checkbox" checked={ligado} onChange={(e) => void salvarConfig({ medidorFps: e.target.checked })} />
			</Campo>
			{ligado && (
				<>
					<PedirAdmin quando={!admin} texto="O Windows só deixa medir o FPS com o app aberto como administrador." />
					<p className="fraco">
						Abra o jogo, meça <strong>Antes</strong>, faça o ajuste e meça <strong>Depois</strong>, na mesma parte do jogo. Você tem 10
						segundos para voltar para ele.
					</p>
					<div className="filtros">
						<button className="botao" disabled={lendo || !admin} onClick={() => void listar()}>
							{lendo ? 'Procurando' : abertos ? 'Atualizar lista' : 'Escolher o jogo aberto'}
						</button>
						{abertos && abertos.length > 0 && (
							<>
								<select aria-label="Jogo" value={caminho} onChange={(e) => setCaminho(e.target.value)}>
									{abertos.map((a) => (
										<option key={a.caminho} value={a.caminho}>
											{a.nome}
										</option>
									))}
								</select>
								<select aria-label="Momento" value={momento} onChange={(e) => setMomento(e.target.value as 'antes' | 'depois')}>
									<option value="antes">Antes do ajuste</option>
									<option value="depois">Depois do ajuste</option>
								</select>
								<select aria-label="Tempo" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))}>
									<option value={30}>30 segundos</option>
									<option value={60}>1 minuto</option>
									<option value={120}>2 minutos</option>
								</select>
								<button
									className="botao principal"
									disabled={!!medindo || !caminho}
									onClick={() => void api.medirFps(caminho, segundos, momento).then(setM, falhou)}
								>
									<Gauge size={16} />
									Medir
								</button>
							</>
						)}
						{abertos?.length === 0 && <span className="fraco">Nenhum programa para medir. Abra o jogo primeiro.</span>}
					</div>
					{medindo && (
						<p role="status">
							{Date.now() < medindo.comeca
								? `Volte para ${medindo.jogo}. Começa em ${falta} s.`
								: `Medindo ${medindo.jogo}. Faltam ${falta} s.`}
						</p>
					)}
					{m?.erro && !medindo && <p className="texto-atencao">{m.erro}</p>}
					{m && <Comparar medicoes={m.medicoes} />}
					{m && m.medicoes.length > 0 && (
						<table>
							<thead>
								<tr>
									{o.th('jogo', 'Jogo')}
									{o.th('media', 'Média', true)}
									{o.th('baixo', 'Piores 1%', true)}
									{o.th('travadas', 'Travadinhas por minuto', true)}
									{o.th('quando', 'Quando')}
									<th />
								</tr>
							</thead>
							<tbody>
								{o.lista.map((x) => (
									<tr key={x.id}>
										<td>
											<strong>{x.jogo}</strong>
											<p>
												{x.momento === 'antes' ? 'Antes' : 'Depois'}
												{x.modoJogo && ', com o modo jogo'}
											</p>
										</td>
										<td className="numero">{n(x.media)} FPS</td>
										<td className="numero">{n(x.baixo)} FPS</td>
										<td className="numero">{n(x.travadas)}</td>
										<td>{quando(x.quando)}</td>
										<td className="direita">
											<button
												className="icone"
												aria-label="Apagar medição"
												title="Apagar medição"
												onClick={() => void api.apagarMedicao(x.id).then(setM, falhou)}
											>
												<Trash2 size={16} />
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
				</>
			)}
		</Secao>
	);
}

export function PlacaPorJogo() {
	const { dados, trocar, estado, salvarConfig, avisar } = useLoja();
	const d = dados.placas;
	const [mudando, setMudando] = useState(false);
	if (!d?.duas) return null;
	const fazer = async (acao: () => Promise<EscolhaDePlaca | null>) => {
		setMudando(true);
		try {
			const r = await acao();
			if (r) trocar('placas', r);
		} catch (e) {
			avisar({ tipo: 'erro', titulo: (e as Error).message, linhas: [] });
		}
		setMudando(false);
	};
	return (
		<Secao titulo="Placa de vídeo de cada jogo" conta={d.jogos.length}>
			<p className="fraco">
				Este PC tem duas: {d.duas.forte}, a forte, e {d.duas.fraca}, a econômica. Às vezes o Windows abre o jogo na econômica. A escolha
				vale na próxima vez que ele abrir.
			</p>
			<Campo nome="Usar a placa forte em todo jogo novo" texto="Precisa de Perceber quando abro um jogo, no alto desta aba.">
				<input
					type="checkbox"
					checked={estado.config.placaForteSempre}
					onChange={(e) => void salvarConfig({ placaForteSempre: e.target.checked })}
				/>
			</Campo>
			{d.jogos.map((j) => (
				<div key={j.caminho} className="linha">
					<div className="linha-texto">
						<strong>{j.nome}</strong>
						<p className="caminho">{j.caminho}</p>
					</div>
					<Etiqueta tom={j.forte ? 'certo' : 'calmo'}>{j.forte ? 'Placa forte' : 'O Windows escolhe'}</Etiqueta>
					<button className="botao" disabled={mudando} onClick={() => void fazer(() => api.mudarPlaca(j.caminho, !j.forte))}>
						{j.forte ? 'Deixar o Windows escolher' : 'Usar a placa forte'}
					</button>
				</div>
			))}
			<p className="solto-acima">
				<button className="botao" disabled={mudando} onClick={() => void fazer(api.adicionarJogo)}>
					Adicionar jogo
				</button>
			</p>
		</Secao>
	);
}
