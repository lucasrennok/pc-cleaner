import { ExternalLink, ScanSearch, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { Excecao } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import {
	BarraSelecao,
	Cabecalho,
	Conteudo,
	dataCurta,
	Dialogo,
	Etiqueta,
	ListaConfirmacao,
	Marcador,
	Secao,
	TabelaVerificacoes,
	useSelecao,
} from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const ONDE: Record<string, string> = {
	aberto: 'Aberto agora',
	inicializacao: 'Abre com o Windows',
	tarefa: 'Tarefa agendada',
	servico: 'Serviço',
	driver: 'Driver',
	recente: 'Chegou nos últimos 30 dias',
	novo: 'Novo',
};

export function Ameacas() {
	const { dados, mudar, avisar, mudando, analisar } = useLoja();
	const [confirmando, setConfirmando] = useState(false);
	const [verificando, setVerificando] = useState(false);
	const d = dados.ameacas;
	const itens = d?.itens ?? [];
	const sel = useSelecao(itens.map((i) => i.id));
	const marcados = itens.filter((i) => sel.tem(i.id));
	const isolaveis = marcados.filter((i) => !i.bloqueio);
	const [confiando, setConfiando] = useState(false);
	const [nota, setNota] = useState('');
	const [aceitando, setAceitando] = useState<Excecao | null>(null);
	const minhas = dados.excecoes?.filter((e) => !e.situacao) ?? [];
	const paraConfirmar = dados.excecoes?.filter((e) => e.situacao) ?? [];
	const intrusas = paraConfirmar.filter((e) => e.situacao === 'intrusa');
	const ativos = d?.antivirus.filter((a) => a.ligado) ?? [];

	const aceitar = (caminho: string) =>
		api
			.confirmarExcecao(caminho)
			.catch((x: Error) => avisar({ tipo: 'erro', titulo: 'Não deu para confirmar', linhas: [x.message] }))
			.then(() => analisar('excecoes', 'ameacas'));

	const antivirus = async () => {
		setVerificando(true);
		try {
			avisar({ tipo: 'certo', titulo: await api.verificarComAntivirus(), linhas: [] });
		} catch (e) {
			avisar({ tipo: 'erro', titulo: (e as Error).message, linhas: [] });
		} finally {
			setVerificando(false);
		}
	};

	return (
		<>
			<Cabecalho
				titulo="Ameaças"
				texto="Procura sinais de vírus e rootkits no que está aberto, no que abre sozinho e no que chegou há pouco."
				chaves={['ameacas', 'excecoes']}
			/>
			<div className="nota">
				<ShieldAlert size={18} />
				<p>
					Isto é uma triagem, não um antivírus. Um item aqui pode ser inofensivo, e uma lista vazia não garante que o PC está limpo. Quem
					confirma é o antivírus
					{ativos.length > 0 && ` (${[...new Set(ativos.map((a) => a.nome))].join(', ')} ligado)`}.
				</p>
				<button className="botao" disabled={verificando || !!mudando} onClick={() => void antivirus()}>
					<ScanSearch size={16} />
					{verificando ? 'Verificando, pode demorar' : 'Verificar com o antivírus'}
				</button>
				<button className="botao" onClick={() => void api.abrirFerramentaMicrosoft()}>
					Ferramenta da Microsoft
				</button>
			</div>
			<Conteudo chave="ameacas" dados={d && [d]} vazio="">
				{paraConfirmar.length > 0 && (
					<Secao
						primeira
						titulo={intrusas.length ? 'Tentaram entrar na lista de falsos positivos' : 'Confirme os seus falsos positivos'}
						conta={paraConfirmar.length}
					>
						<p className="fraco">
							{intrusas.length
								? 'Só você pode pôr algo na lista, clicando no app. Estes apareceram sozinhos, então não valem. Se não foi você, trate como suspeito.'
								: 'O app agora protege esta lista, e não tem como saber quem pôs os itens antigos. Diga quais são seus.'}
						</p>
						{paraConfirmar.map((e) => (
							<div key={e.caminho} className="linha">
								<div className="linha-texto">
									<strong>{e.caminho.split('\\').at(-1)}</strong> {e.situacao === 'intrusa' && <Etiqueta tom="perigo">Suspeito</Etiqueta>}
									<p className="caminho" title={e.caminho}>
										{e.caminho}
									</p>
									{e.aberto !== undefined && (
										<p className={e.aberto ? 'texto-perigo' : ''}>
											{e.aberto ? 'Há um programa com esse nome em execução agora.' : 'Não está em execução.'}
										</p>
									)}
									{e.nota && <p>Nota: {e.nota}</p>}
								</div>
								<button className="botao" onClick={() => void api.tirarExcecao(e.caminho).then(() => analisar('excecoes', 'ameacas'))}>
									Não é meu, tirar
								</button>
								<button className="botao" onClick={() => (e.situacao === 'intrusa' ? setAceitando(e) : void aceitar(e.caminho))}>
									Fui eu
								</button>
							</div>
						))}
					</Secao>
				)}
				<Secao primeira={!paraConfirmar.length} titulo="Arquivos suspeitos" conta={itens.length}>
					{itens.length === 0 && <p>Nenhum sinal suspeito em {plural(d?.verificados ?? 0, 'arquivo conferido', 'arquivos conferidos')}.</p>}
					{itens.map((i) => (
						<div key={i.id} className="linha">
							<Marcador rotulo={i.nome} marcado={sel.tem(i.id)} aoMudar={() => sel.alternar(i.id)} />
							<div className="linha-texto">
								<strong>{i.nome}</strong>{' '}
								<Etiqueta tom={i.nivel === 'alto' ? 'perigo' : 'atencao'}>{i.nivel === 'alto' ? 'Muito suspeito' : 'Confira'}</Etiqueta>
								<p className="caminho" title={i.caminho}>
									{i.caminho}
								</p>
								<ul className="motivos">
									{i.motivos.map((m) => (
										<li key={m}>{m}</li>
									))}
								</ul>
								<p>
									{i.onde.map((o) => ONDE[o] ?? o).join(', ')}
									{i.bloqueio && `. Não dá para isolar por aqui: ${i.bloqueio.toLowerCase()}`}
								</p>
							</div>
							<span className="numero">{tamanho(i.bytes)}</span>
							<button
								className="botao"
								title="Abre o site só com o código do arquivo. O arquivo não é enviado."
								onClick={() => void api.consultarArquivo(i.id).catch((e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }))}
							>
								<ExternalLink size={16} />
								Ver no VirusTotal
							</button>
						</div>
					))}
				</Secao>
				{minhas.length > 0 && (
					<Secao titulo="Marcados como falso positivo" conta={minhas.length}>
						<p className="fraco">
							Só ficam fora da lista enquanto o arquivo for exatamente o mesmo. Se ele mudar, ou se surgir outro sinal, volta a aparecer.
						</p>
						{minhas.map((e) => (
							<div key={e.caminho} className="linha">
								<div className="linha-texto">
									<strong>{e.caminho.split('\\').at(-1)}</strong>
									<p className="caminho">{e.caminho}</p>
									{e.nota && <p>Sua nota: {e.nota}</p>}
									<p>{e.motivos.join('. ')}</p>
								</div>
								<span className="fraco">Desde {dataCurta(e.quando)}</span>
								<button className="botao" onClick={() => void api.tirarExcecao(e.caminho).then(() => analisar('excecoes', 'ameacas'))}>
									Voltar a avisar
								</button>
							</div>
						))}
					</Secao>
				)}
				<Secao titulo="Defesas contra rootkits" conta={d?.sistema.length ?? 0}>
					<TabelaVerificacoes itens={d?.sistema ?? []} />
				</Secao>
			</Conteudo>
			<BarraSelecao
				texto={sel.ids.length ? plural(sel.ids.length, 'arquivo marcado', 'arquivos marcados') : null}
				acao="Isolar"
				icone={<ShieldAlert size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setConfirmando(true)}
			>
				<button className="botao" disabled={!!mudando} onClick={() => (setNota(''), setConfiando(true))}>
					É falso positivo
				</button>
			</BarraSelecao>
			{aceitando && (
				<Dialogo
					titulo="Foi você mesmo?"
					confirmar="Fui eu, confiar"
					perigoso
					aoFechar={() => setAceitando(null)}
					aoConfirmar={() => void aceitar(aceitando.caminho)}
				>
					<ListaConfirmacao itens={[{ nome: aceitando.caminho }]} />
					<p>
						Este item não passou pelo app. É normal se você trocou o arquivo da lista ou trouxe ele de outro PC. Se não lembra disso,
						escolha Cancelar e depois "Não é meu, tirar".
					</p>
				</Dialogo>
			)}
			{confiando && (
				<Dialogo
					titulo={`Marcar ${plural(marcados.length, 'arquivo', 'arquivos')} como falso positivo?`}
					confirmar="Marcar como falso positivo"
					perigoso={marcados.some((i) => i.nivel === 'alto')}
					aoFechar={() => setConfiando(false)}
					aoConfirmar={() =>
						void mudar(
							'Marcando',
							() =>
								api.confiarEmArquivos(
									marcados.map((i) => i.id),
									nota,
								),
							(r) => plural(r.feitos, 'arquivo marcado como falso positivo', 'arquivos marcados como falso positivo'),
							'ameacas',
							'excecoes',
						)
					}
				>
					<ListaConfirmacao itens={marcados.map((i) => ({ nome: i.caminho }))} />
					<label className="entrada">
						<span>Por que você confia? (opcional)</span>
						<textarea rows={2} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} />
					</label>
					<p>Confira antes no VirusTotal. A exceção vale só para este arquivo como está hoje, e dá para desfazer nesta aba.</p>
				</Dialogo>
			)}
			{confirmando && (
				<Dialogo
					titulo={`Isolar ${plural(isolaveis.length, 'arquivo', 'arquivos')}?`}
					confirmar="Fechar e isolar"
					perigoso
					aoFechar={() => setConfirmando(false)}
					aoConfirmar={() =>
						void mudar(
							'Isolando',
							() => api.isolar(isolaveis.map((i) => i.id)),
							(r) => plural(r.feitos, 'arquivo isolado', 'arquivos isolados'),
							'ameacas',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={isolaveis.map((i) => ({ nome: i.caminho }))} />
					<p>
						O programa é fechado e o arquivo vai para um backup, com outro nome e sem extensão, para não abrir por engano. Se for
						inofensivo, restaure na aba Backups.
					</p>
				</Dialogo>
			)}
		</>
	);
}
