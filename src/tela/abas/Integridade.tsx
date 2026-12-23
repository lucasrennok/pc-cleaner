import { ExternalLink, FilePlus2, RotateCw, Search } from 'lucide-react';
import { useState } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { AnaliseIntegridade, ArquivoVigiado } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Busca, Cabecalho, Conteudo, Dialogo, Etiqueta, Secao, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const ESTADO: Record<ArquivoVigiado['estado'], string> = {
	igual: 'Igual',
	atualizado: 'Atualizado',
	mudou: 'Mudou',
	novo: 'Novo',
	sumiu: 'Sumiu',
	assinatura: 'Assinatura',
};
const TOM = { ok: 'certo', info: 'calmo', atencao: 'atencao', perigo: 'perigo' } as const;

function Conferir({ itens }: { itens: ArquivoVigiado[] }) {
	const { mudar, mudando, avisar } = useLoja();
	const [aceitando, setAceitando] = useState<ArquivoVigiado | null>(null);
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	return (
		<Secao titulo="Para conferir" conta={itens.length}>
			{!itens.length && <p>Nada mudou sem explicação.</p>}
			{itens.map((i) => (
				<div key={i.id} className="linha">
					<div className="linha-texto">
						<strong>{i.nome}</strong>{' '}
						<Etiqueta tom={TOM[i.nivel]}>{i.nivel === 'perigo' ? 'Sinal de adulteração' : ESTADO[i.estado]}</Etiqueta>
						<p>{i.texto}</p>
						<p>{i.oQue}</p>
						<p className="caminho">{i.caminho}</p>
					</div>
					<button className="botao" onClick={() => void api.pesquisarVigiado(i.id, 'busca').catch(falhou)}>
						<Search size={16} />
						Pesquisar
					</button>
					{i.estado !== 'sumiu' && (
						<button className="botao" onClick={() => void api.pesquisarVigiado(i.id, 'virustotal').catch(falhou)}>
							<ExternalLink size={16} />
							VirusTotal
						</button>
					)}
					<button className="botao" disabled={!!mudando} onClick={() => setAceitando(i)}>
						Eu conheço
					</button>
				</div>
			))}
			{aceitando && (
				<Dialogo
					titulo={`Você conhece a mudança em ${aceitando.nome}?`}
					confirmar="Sim, está certo"
					perigoso={aceitando.nivel === 'perigo'}
					aoFechar={() => setAceitando(null)}
					aoConfirmar={() =>
						void mudar(
							'Anotando',
							() => api.aceitarArquivos([aceitando.id]),
							() => `${aceitando.nome} passa a valer como está agora`,
							'integridade',
						)
					}
				>
					<p>O app passa a comparar com o conteúdo de agora. Se mudar de novo, ele avisa de novo.</p>
					{aceitando.nivel === 'perigo' && (
						<p className="texto-perigo">
							Este é um sinal forte. Antes de aceitar, confira no VirusTotal e faça a verificação com o Windows fechado.
						</p>
					)}
				</Dialogo>
			)}
		</Secao>
	);
}

function Lista({
	titulo,
	texto,
	itens,
	aoTirar,
}: {
	titulo: string;
	texto: string;
	itens: ArquivoVigiado[];
	aoTirar?(i: ArquivoVigiado): void;
}) {
	const [busca, setBusca] = useState('');
	const o = useOrdem(
		itens.filter((i) => `${i.nome} ${i.oQue} ${i.assinante}`.toLowerCase().includes(busca.toLowerCase())),
		{ nome: (i) => i.nome, estado: (i) => ESTADO[i.estado], assinante: (i) => i.assinante, desde: (i) => i.desde },
	);
	return (
		<Secao titulo={titulo} conta={itens.length}>
			<p className="fraco">{texto}</p>
			{itens.length > 20 && (
				<div className="filtros">
					<Busca valor={busca} aoMudar={setBusca} rotulo="Buscar arquivo" />
				</div>
			)}
			<table>
				<thead>
					<tr>
						{o.th('nome', 'Arquivo')}
						{o.th('estado', 'Situação')}
						{o.th('assinante', 'Quem assina')}
						{o.th('desde', 'Igual desde')}
						{aoTirar && <th />}
					</tr>
				</thead>
				<tbody>
					{o.lista.slice(0, 200).map((i) => (
						<tr key={i.id}>
							<td title={i.caminho}>
								<strong>{i.nome}</strong>
								<p>{i.oQue}</p>
							</td>
							<td>
								<Etiqueta tom={TOM[i.nivel]}>{ESTADO[i.estado]}</Etiqueta>
							</td>
							<td>{i.assinante || <span className="fraco">Sem assinatura</span>}</td>
							<td>{quando(i.desde)}</td>
							{aoTirar && (
								<td className="direita">
									{i.extra && (
										<button className="botao" onClick={() => aoTirar(i)}>
											Tirar
										</button>
									)}
								</td>
							)}
						</tr>
					))}
				</tbody>
			</table>
			{o.lista.length > 200 && <p className="fraco">E mais {o.lista.length - 200}. Use a busca para achar.</p>}
		</Secao>
	);
}

function AntesDoWindows({ a }: { a: AnaliseIntegridade['antesDoWindows'] }) {
	return (
		<Secao titulo="Verifique também com o Windows fechado">
			<p>
				Um rootkit já instalado pode mentir para qualquer programa que rode dentro do Windows, inclusive este. Com o Windows fechado ele não
				tem como se esconder. Vale fazer uma vez por mês, ou quando algo aparecer em <strong>Para conferir</strong>.
			</p>
			<h3 className="titulo-grupo">
				{a.agenda ? `Agende no ${a.nome} para a próxima vez que o PC reiniciar` : `Como fazer com o ${a.nome}`}
			</h3>
			<ol className="passos">
				{a.passos.map((p) => (
					<li key={p}>{p}</li>
				))}
			</ol>
			{a.ajuda && (
				<button className="botao" onClick={() => void api.abrirAjudaAntivirus(a.ajuda!)}>
					<ExternalLink size={16} />
					{a.botao}
				</button>
			)}
		</Secao>
	);
}

export function Integridade() {
	const { dados, analisar, avisar } = useLoja();
	const d = dados.integridade;
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	const sistema = d?.itens.filter((i) => i.grupo === 'sistema') ?? [];
	const fixos = d?.itens.filter((i) => i.grupo === 'fixo') ?? [];
	const conferir = d?.itens.filter((i) => i.nivel === 'perigo' || i.nivel === 'atencao') ?? [];
	const atualizados = sistema.filter((i) => i.nivel === 'info' && i.estado !== 'igual').length;
	return (
		<>
			<Cabecalho
				titulo="Integridade"
				texto="Anota como cada arquivo importante é e avisa se algum mudar sem explicação, que é o que um rootkit faz."
				chaves={['integridade']}
				rotulo="Verificar arquivos"
			>
				{d && (
					<button className="botao" onClick={() => void api.vigiarArquivo().then((c) => (c ? analisar('integridade') : undefined), falhou)}>
						<FilePlus2 size={16} />
						Vigiar outro arquivo
					</button>
				)}
			</Cabecalho>
			{!d && <p className="fraco">A primeira vez confere a assinatura de centenas de arquivos e pode levar alguns minutos.</p>}
			<Conteudo chave="integridade" dados={d && [d]} vazio="">
				{d && (
					<>
						{d.primeira ? (
							<div className="nota">
								<RotateCw size={18} />
								<p>
									Primeira verificação: os arquivos foram anotados agora, e as próximas comparam com eles. As assinaturas já foram
									conferidas desta vez.
								</p>
							</div>
						) : (
							<p>
								Comparado com {d.anterior ? quando(d.anterior) : 'a última vez'}. O app acompanha desde {quando(d.criada)}.
								{atualizados > 0 &&
									` ${plural(atualizados, 'arquivo mudou', 'arquivos mudaram')} de um jeito normal, com assinatura válida.`}
							</p>
						)}
						{d.modoDeTeste && (
							<p className="texto-perigo">
								O Windows está no modo de teste e aceita drivers sem assinatura. Para sair, abra o Prompt como administrador, rode bcdedit
								/set testsigning off e reinicie.
							</p>
						)}
						{d.secureBoot === false && (
							<p className="texto-atencao">
								O Secure Boot está desligado. Ligado, ele impede que algo se instale antes do Windows. Fica na BIOS do PC.
							</p>
						)}
						{d.secureBoot === true && <p>Secure Boot ligado.</p>}
						{d.semAcesso > 0 && (
							<p className="fraco">
								{plural(d.semAcesso, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos')}. Como administrador, o app lê mais.
							</p>
						)}
						<Conferir itens={conferir} />
						<AntesDoWindows a={d.antesDoWindows} />
						<Lista
							titulo="Arquivos do sistema"
							texto="O coração do Windows e os drivers. Só mudam com atualizações, e o arquivo novo sempre vem assinado."
							itens={sistema}
						/>
						<Lista
							titulo="Arquivos que quase nunca mudam"
							texto="Sem assinatura para conferir. Se um deles mudar, o app pergunta se foi você."
							itens={fixos}
							aoTirar={(i) => void api.deixarDeVigiar(i.id).then(() => analisar('integridade'), falhou)}
						/>
					</>
				)}
			</Conteudo>
		</>
	);
}
