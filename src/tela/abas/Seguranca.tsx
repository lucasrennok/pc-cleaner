import { Camera, Check, ExternalLink, Keyboard, Mic, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { Espiao, ResultadoIsca, UsoDeSensor } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Conteudo, dataCurta, Dialogo, Etiqueta, Secao, TabelaVerificacoes, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const TIPO: Record<Espiao['tipo'], string> = {
	controle: 'Controle remoto',
	vigilancia: 'Vigilância',
	mineracao: 'Mineração',
	teclado: 'Vê o teclado',
	senha: 'Vê a senha do Windows',
};
const quando = (u: UsoDeSensor) => (u.ultimo ? new Date(u.ultimo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

function Sensores({ usos }: { usos: UsoDeSensor[] }) {
	const o = useOrdem(
		usos,
		{ programa: (u) => u.programa, sensor: (u) => u.sensor, ultimo: (u) => (u.emUso ? Number.MAX_SAFE_INTEGER : u.ultimo) },
		['ultimo', -1],
	);
	if (!usos.length) return <p className="fraco">Nenhum programa usou a câmera ou o microfone.</p>;
	return (
		<table>
			<thead>
				<tr>
					{o.th('programa', 'Programa')}
					{o.th('sensor', 'O que usou')}
					{o.th('ultimo', 'Último uso')}
				</tr>
			</thead>
			<tbody>
				{o.lista.map((u) => (
					<tr key={u.sensor + u.programa + u.caminho}>
						<td>
							<strong>{u.programa}</strong>
							<p className="caminho">{u.caminho || 'App da loja'}</p>
						</td>
						<td className="com-icone">
							{u.sensor === 'camera' ? <Camera size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
							{u.sensor === 'camera' ? 'Câmera' : 'Microfone'}
						</td>
						<td>{u.emUso ? <Etiqueta tom="atencao">Usando agora</Etiqueta> : quando(u)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

const CERTEZA: Record<Espiao['certeza'], ['calmo' | 'atencao' | 'perigo', string]> = {
	conhecido: ['calmo', 'Programa conhecido, não é vírus'],
	suspeita: ['atencao', 'Suspeita, vale pesquisar para ter certeza'],
	forte: ['perigo', 'Típico de invasor'],
};

function Itens({ itens }: { itens: Espiao[] }) {
	const { avisar, analisar } = useLoja();
	const [aceitando, setAceitando] = useState<Espiao | null>(null);
	const [nota, setNota] = useState('');
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	return (
		<>
			{itens.map((i) => (
				<div key={i.id} className="linha">
					<div className="linha-texto">
						<strong>{i.nome}</strong> <Etiqueta tom="calmo">{TIPO[i.tipo]}</Etiqueta>{' '}
						<Etiqueta tom={CERTEZA[i.certeza][0]}>{CERTEZA[i.certeza][1]}</Etiqueta>
						<p>{i.texto}</p>
						{i.caminho && <p className="caminho">{i.caminho}</p>}
						{i.assinante && <p>Assinado por {i.assinante}</p>}
						<p className="acoes-item">
							<button className="botao" onClick={() => void api.pesquisarEspiao(i.id, 'busca').catch(falhou)}>
								<Search size={16} />
								Pesquisar
							</button>
							{i.caminho && (
								<button
									className="botao"
									title="Abre o site só com o código do arquivo. O arquivo não é enviado."
									onClick={() => void api.pesquisarEspiao(i.id, 'virustotal').catch(falhou)}
								>
									<ExternalLink size={16} />
									Ver no VirusTotal
								</button>
							)}
							<button
								className="botao"
								onClick={() => {
									setNota('');
									setAceitando(i);
								}}
							>
								<Check size={16} />
								Eu conheço
							</button>
						</p>
					</div>
					<span className={i.aberto ? '' : 'fraco'}>{i.aberto ? 'Ativo agora' : 'Instalado'}</span>
				</div>
			))}
			{aceitando && (
				<Dialogo
					titulo={`Tirar ${aceitando.nome} da lista?`}
					confirmar="É falso positivo"
					perigoso={aceitando.certeza === 'forte'}
					aoFechar={() => setAceitando(null)}
					aoConfirmar={() => void api.aceitarEspiao(aceitando.id, nota).then(() => analisar('privacidade'), falhou)}
				>
					<label className="entrada">
						<span>Por que você confia? (opcional)</span>
						<textarea
							rows={2}
							maxLength={500}
							value={nota}
							placeholder="Uso para ajudar minha família"
							onChange={(e) => setNota(e.target.value)}
						/>
					</label>
					<p>
						{aceitando.assinante
							? `Continua fora da lista enquanto for assinado por ${aceitando.assinante} e estiver no mesmo lugar.`
							: 'Continua fora da lista enquanto o arquivo for exatamente o mesmo.'}{' '}
						Se mudar, volta a aparecer.
					</p>
				</Dialogo>
			)}
		</>
	);
}

/** Uma palavra sorteada, que só um programa gravando o teclado teria guardada. */
function Isca() {
	const { avisar, progresso } = useLoja();
	const [palavra, setPalavra] = useState<string | null>(null);
	const [digitado, setDigitado] = useState('');
	const [procurando, setProcurando] = useState(false);
	const [resultado, setResultado] = useState<ResultadoIsca | null>(null);
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	const conferir = async (e: FormEvent) => {
		e.preventDefault();
		setProcurando(true);
		try {
			setResultado(await api.conferirIsca());
		} catch (x) {
			falhou(x as Error);
		}
		setProcurando(false);
		setPalavra(null);
		setDigitado('');
	};
	return (
		<>
			<div className="campo">
				<span>
					<strong>Teste da isca</strong>
					<p>
						Você digita uma palavra sorteada e o app procura ela nos arquivos que mudaram nesse meio tempo. Quem tiver a palavra guardada
						está gravando o teclado.
					</p>
				</span>
				{!palavra && (
					<button
						className="botao"
						onClick={() => {
							setResultado(null);
							void api.comecarIsca().then(setPalavra, falhou);
						}}
					>
						<Keyboard size={16} />
						{resultado ? 'Repetir o teste' : 'Começar'}
					</button>
				)}
			</div>
			{palavra && (
				<form className="isca" onSubmit={(e) => void conferir(e)}>
					<p>
						Digite, sem colar: <code>{palavra}</code>
					</p>
					<input
						autoFocus
						aria-label="Palavra do teste"
						autoComplete="off"
						spellCheck={false}
						value={digitado}
						disabled={procurando}
						onPaste={(e) => e.preventDefault()}
						onChange={(e) => setDigitado(e.target.value)}
					/>
					<button className="botao principal" disabled={procurando || digitado.trim().toLowerCase() !== palavra}>
						{procurando ? 'Procurando, até 2 minutos' : 'Procurar quem gravou'}
					</button>
					{procurando && <p className="caminho">{progresso}</p>}
				</form>
			)}
			{resultado && (
				<div className="resultado" role="status">
					{resultado.achados.length ? (
						<>
							<p className="texto-perigo">
								<strong>A palavra foi gravada. Há um programa registrando o que você digita.</strong>
							</p>
							{resultado.achados.map((a) => (
								<p key={a} className="caminho">
									{a}
								</p>
							))}
							<p>
								Não digite senhas neste PC. Rode o antivírus na aba Ameaças, procure pelo nome da pasta acima e troque as suas senhas usando
								outro aparelho.
							</p>
						</>
					) : (
						<p>
							Ninguém gravou a palavra em {plural(resultado.lidos, 'arquivo mudado', 'arquivos mudados')} nesse tempo.
							{!resultado.terminou && ' O tempo acabou antes de olhar todas as pastas.'} Um keylogger que esconde o que grava, ou que só
							envia pela internet, não aparece neste teste.
						</p>
					)}
				</div>
			)}
		</>
	);
}

export function Seguranca() {
	const { dados, analisar } = useLoja();
	const p = dados.privacidade;
	const doTeclado = (i: Espiao) => i.tipo === 'teclado' || i.tipo === 'senha';
	const teclado = p?.itens.filter(doTeclado) ?? [];
	const outros = p?.itens.filter((i) => !doTeclado(i)) ?? [];
	return (
		<>
			<Cabecalho
				titulo="Segurança"
				texto="Quem pode estar vendo, ouvindo ou controlando o PC, e se as defesas do Windows estão ligadas. A análise só lê."
				chaves={['privacidade', 'seguranca']}
			/>
			<Conteudo chave="privacidade" dados={p && [p]} vazio="">
				<Secao primeira titulo="Controle remoto, vigilância e mineração" conta={outros.length}>
					<p className="fraco">Estar aqui não quer dizer que é vírus. A etiqueta diz o quanto desconfiar.</p>
					{!outros.length && <p>Nenhum programa conhecido desses tipos.</p>}
					<Itens itens={outros} />
				</Secao>

				<Secao titulo="Keyloggers" conta={teclado.length}>
					<p className="fraco">
						O app olha os drivers do teclado, as bibliotecas que entram nos outros programas, quem recebe a senha do Windows, os scripts
						abertos e os programas sem janela e sem assinatura que sabem ler o teclado.
					</p>
					{!teclado.length && <p>Nada estranho preso ao teclado nem à senha do Windows.</p>}
					<Itens itens={teclado} />
					<Isca />
				</Secao>

				<Secao titulo="Câmera e microfone" conta={p?.usos.length ?? 0}>
					<div className="filtros">
						<button className="botao" onClick={() => void api.abrirPrivacidade('camera')}>
							Permissões da câmera
						</button>
						<button className="botao" onClick={() => void api.abrirPrivacidade('microfone')}>
							Permissões do microfone
						</button>
					</div>
					<Sensores usos={p?.usos ?? []} />
				</Secao>
			</Conteudo>
			{p && (
				<Secao titulo="Defesas do Windows" conta={dados.seguranca?.length ?? 0}>
					<Conteudo chave="seguranca" dados={dados.seguranca} vazio="Nada para mostrar.">
						<TabelaVerificacoes itens={dados.seguranca ?? []} />
					</Conteudo>
					<div className="campo">
						<span>
							<strong>Criptografar o disco</strong>
							<p>
								O PC Cleaner não faz BitLocker. Consideramos as desvantagens e deixamos de fora: quem perde a chave de recuperação perde os
								arquivos. Se quiser proteger o disco contra roubo, há outras opções no mercado: o próprio Windows, com a Criptografia do
								dispositivo ou o BitLocker, e o VeraCrypt, que é livre. Guarde a chave fora do PC antes de ligar.
							</p>
						</span>
						<button className="botao" onClick={() => void api.abrirNoWindows('criptografia')}>
							Ver no Windows
						</button>
					</div>
				</Secao>
			)}
			{p && p.aceitos.length > 0 && (
				<Secao titulo="O que você disse conhecer" conta={p.aceitos.length}>
					{p.aceitos.map((a) => (
						<div key={a.id} className="linha">
							<div className="linha-texto">
								<strong>{a.nome}</strong>
								{a.situacao && (
									<p className={a.situacao === 'intrusa' ? 'texto-perigo' : 'texto-atencao'}>
										{a.situacao === 'intrusa'
											? 'Apareceu aqui sem passar pelo app, então não vale. Tire, e confira o programa na lista acima.'
											: 'Veio de uma versão antiga do app, então não vale mais. Se conhece, marque de novo na lista acima.'}
									</p>
								)}
								{a.nota && <p>{a.nota}</p>}
								{a.caminho && <p className="caminho">{a.caminho}</p>}
							</div>
							<span className="fraco">Desde {dataCurta(a.quando)}</span>
							<button className="botao" onClick={() => void api.tirarEspiaoAceito(a.id).then(() => analisar('privacidade'))}>
								Voltar a avisar
							</button>
						</div>
					))}
				</Secao>
			)}
		</>
	);
}
