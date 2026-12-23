import { Activity, ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { MedidaRede, ProgramaNaRede } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Conteudo, Dialogo, PedirAdmin, Secao, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';
import { Aparelhos } from './Aparelhos.tsx';

const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { timeStyle: 'short' });
const ms = (v: number | null | undefined) => (v === null || v === undefined ? 'Sem resposta' : `${v} ms`);

function Medidas({ medidas }: { medidas: MedidaRede[] }) {
	const ultimas = medidas.slice(-60);
	const teto = Math.max(50, ...ultimas.map((m) => m.internet.ms ?? 0));
	return (
		<>
			<div className="medidas" role="img" aria-label={`Demora da internet nas últimas ${ultimas.length} medidas, até ${teto} ms`}>
				{ultimas.map((m) => (
					<i
						key={m.quando}
						className={m.internet.ms === null ? 'fora' : m.situacao === 'boa' ? '' : 'ruim'}
						style={{ height: `${m.internet.ms === null ? 100 : (m.internet.ms / teto) * 100}%` }}
						title={`${hora(m.quando)}: ${ms(m.internet.ms)}, ${m.internet.perda}% de perda. ${m.texto}`}
					/>
				))}
			</div>
			<p className="legenda">
				Demora em ms, topo em {teto} ms{ultimas[0] && `, desde ${hora(ultimas[0].quando)}`}
				<i style={{ background: 'var(--atencao)' }} />
				Com problema
				<i style={{ background: 'var(--perigo)' }} />
				Sem internet
			</p>
		</>
	);
}

export function Rede() {
	const { dados, avisar, mudar, mudando, estado } = useLoja();
	const d = dados.rede;
	const [novas, setNovas] = useState<MedidaRede[]>([]);
	const [acompanhando, setAcompanhando] = useState(false);
	const [cortando, setCortando] = useState<ProgramaNaRede | null>(null);
	const o = useOrdem(d?.programas ?? [], { nome: (p) => p.programa, conexoes: (p) => p.conexoes, portas: (p) => p.escutando.length }, [
		'conexoes',
		-1,
	]);
	const admin = estado.administrador || estado.demonstracao;
	const ativo = useRef(false);

	useEffect(() => setNovas([]), [d]);
	useEffect(() => {
		ativo.current = acompanhando;
		if (!acompanhando) return;
		let espera: number;
		const medir = async () => {
			try {
				const m = await api.medirRede();
				setNovas((n) => [...n, m]);
			} catch (e) {
				avisar({ tipo: 'erro', titulo: 'A medida falhou', linhas: [(e as Error).message] });
				setAcompanhando(false);
			}
			if (ativo.current) espera = window.setTimeout(() => void medir(), 3000);
		};
		void medir();
		return () => {
			ativo.current = false;
			clearTimeout(espera);
		};
	}, [acompanhando]);

	const medidas = [...(d?.medidas ?? []), ...novas];
	const ultima = medidas.at(-1);
	const bloquear = (ip: string) =>
		mudar(
			`Bloqueando ${ip}`,
			() => api.bloquearIp(ip),
			() => `${ip} bloqueado. Para liberar, use a aba Firewall.`,
			'rede',
			'bloqueados',
		);

	const blindar = (ligar: boolean) =>
		mudar(
			'Mudando o firewall',
			() => api.blindar(ligar),
			() => (ligar ? 'Blindagem ligada' : 'Blindagem desligada'),
			'rede',
		);

	return (
		<>
			<Cabecalho
				titulo="Rede"
				texto="Mede a conexão, mostra quem está usando a internet, quais aparelhos estão na sua rede e procura sinais de ataque."
				chaves={['rede']}
			>
				{d && (
					<button className="botao" aria-pressed={acompanhando} onClick={() => setAcompanhando(!acompanhando)}>
						<Activity size={16} />
						{acompanhando ? 'Parar de acompanhar' : 'Acompanhar ao vivo'}
					</button>
				)}
			</Cabecalho>
			<PedirAdmin quando={!!d} />
			<Conteudo chave="rede" dados={d && [d]} vazio="">
				{d && ultima && (
					<>
						<h2 className={ultima.situacao === 'boa' ? '' : 'texto-atencao'}>{ultima.texto}</h2>
						<Medidas medidas={medidas} />
						<dl className="numeros">
							<div>
								<dt>Até o roteador</dt>
								<dd>{ultima.roteador ? ms(ultima.roteador.ms) : 'Não encontrado'}</dd>
							</div>
							<div>
								<dt>Até a internet</dt>
								<dd>{ms(ultima.internet.ms)}</dd>
							</div>
							<div>
								<dt>Pacotes perdidos</dt>
								<dd>{ultima.internet.perda}%</dd>
							</div>
							<div>
								<dt>Oscilação</dt>
								<dd>{ultima.internet.oscilacao} ms</dd>
							</div>
							<div>
								<dt>Resposta do DNS</dt>
								<dd>{ms(ultima.dnsMs)}</dd>
							</div>
							{d.trafego && (
								<>
									<div>
										<dt>Recebendo</dt>
										<dd>{tamanho(d.trafego.recebido)}/s</dd>
									</div>
									<div>
										<dt>Enviando</dt>
										<dd>{tamanho(d.trafego.enviado)}/s</dd>
									</div>
								</>
							)}
						</dl>

						<h2 className="solto">Sinais de ataque</h2>
						{!d.ataque && <p>Nenhum no momento da análise.</p>}
						{d.ataque && (
							<>
								<p className="texto-perigo">{d.ataque.motivo}.</p>
								{d.ataque.origens.map((o) => (
									<div key={o.ip} className="linha">
										<div className="linha-texto">
											<strong>{o.ip}</strong>
											<p>{plural(o.conexoes, 'conexão', 'conexões')}</p>
										</div>
										<button className="botao" onClick={() => void api.consultarIp(o.ip)}>
											<ExternalLink size={16} />
											Quem é
										</button>
										<button className="botao" disabled={!admin || !!mudando} onClick={() => void bloquear(o.ip)}>
											Bloquear
										</button>
									</div>
								))}
							</>
						)}
						<div className="campo">
							<span>
								<strong>Blindagem</strong>
								<p>
									Barra toda conexão vinda de fora, até as liberadas em regras. Navegar e jogar online continua funcionando, mas hospedar
									partidas, acesso remoto e compartilhar arquivos param. Se o antivírus tiver firewall próprio, ligue a proteção dele
									também.
								</p>
							</span>
							<button
								className={d.blindado ? 'botao' : 'botao principal'}
								disabled={!admin || !!mudando}
								onClick={() => void blindar(!d.blindado)}
							>
								{d.blindado ? 'Desligar blindagem' : 'Ligar blindagem'}
							</button>
						</div>
						<p className="fraco solto-acima">
							Isso protege o PC de invasões, varreduras e abusos de poucas origens. Já um DDoS grande lota a sua internet antes de chegar
							aqui, e nenhum programa no PC consegue segurar. Nesse caso, desligue o roteador por alguns minutos para tentar trocar de IP e
							peça ajuda ao provedor.
						</p>

						{d.cortados.length > 0 && (
							<Secao titulo="Sem internet por sua escolha" conta={d.cortados.length}>
								{d.cortados.map((c) => (
									<div key={c.id} className="linha">
										<div className="linha-texto">
											<strong>{c.programa}</strong>
											<p className="caminho">{c.caminho}</p>
										</div>
										<button
											className="botao"
											disabled={!admin || !!mudando}
											onClick={() =>
												void mudar(
													'Mudando o firewall',
													() => api.voltarInternet(c.id),
													() => `${c.programa} voltou a ter internet`,
													'rede',
												)
											}
										>
											Voltar internet
										</button>
									</div>
								))}
							</Secao>
						)}

						<Secao titulo="Quem está usando a internet" conta={o.lista.length}>
							<table>
								<thead>
									<tr>
										{o.th('nome', 'Programa')}
										{o.th('conexoes', 'Conexões', true)}
										{o.th('portas', 'Aceita conexões nas portas')}
										<th />
									</tr>
								</thead>
								<tbody>
									{o.lista.map((p) => (
										<tr key={p.id}>
											<td>
												<strong>{p.programa}</strong>
												<p className="caminho" title={p.remotos.join('\n')}>
													{p.caminho || 'Sistema'}
												</p>
											</td>
											<td className="numero">{p.conexoes}</td>
											<td>
												{p.escutando.length ? (
													`${p.escutando.slice(0, 6).join(', ')}${p.escutando.length > 6 ? ` e mais ${p.escutando.length - 6}` : ''}`
												) : (
													<span className="fraco">Nenhuma</span>
												)}
											</td>
											<td className="direita">
												{p.caminho && !p.doWindows && (
													<button
														className="botao"
														disabled={!admin || !!mudando}
														title={admin ? undefined : 'Precisa do app aberto como administrador'}
														onClick={() => setCortando(p)}
													>
														Cortar internet
													</button>
												)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</Secao>
					</>
				)}
			</Conteudo>
			<Aparelhos />
			{cortando && (
				<Dialogo
					titulo={`Cortar a internet de ${cortando.programa}?`}
					confirmar="Cortar internet"
					aoFechar={() => setCortando(null)}
					aoConfirmar={() =>
						void mudar(
							'Mudando o firewall',
							() => api.cortarInternet(cortando.id),
							() => `${cortando.programa} está sem internet`,
							'rede',
						)
					}
				>
					<p>Ele continua funcionando, mas não consegue se conectar. Para desfazer, use Voltar internet, que aparece nesta aba.</p>
				</Dialogo>
			)}
		</>
	);
}
