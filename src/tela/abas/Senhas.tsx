import { Check, Copy, Dices, Eye, EyeOff, FileDown, LockKeyhole, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { CopiaAutomatica, OpcoesSenha, ResultadoCopia, ResultadoImportacao, Senha, SenhaNova } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Busca, Cabecalho, Dialogo, Etiqueta, Janela, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';
import { Codigos } from './Codigos.tsx';
import { Vazamentos } from './Vazamentos.tsx';
import { CampoSenha, CofresAntigos, PortaSenha, TrocarSenhaMestra } from '../SenhaMestra.tsx';

const VAZIA: SenhaNova = { nome: '', usuario: '', site: '', notas: '', senha: '' };

function Formulario({ inicial, aoSalvar, aoFechar }: { inicial: SenhaNova; aoSalvar(): void; aoFechar(): void }) {
	const [s, setS] = useState(inicial);
	const [opcoes, setOpcoes] = useState<OpcoesSenha>({ tamanho: 20, numeros: true, simbolos: true });
	const [erro, setErro] = useState('');
	const mudar = (m: Partial<SenhaNova>) => setS((x) => ({ ...x, ...m }));
	const gerar = async (o = opcoes) => {
		setOpcoes(o);
		mudar({ senha: await api.gerarSenha(o) });
	};
	const salvar = async (e: FormEvent) => {
		e.preventDefault();
		try {
			await api.salvarSenha(s);
			aoSalvar();
			aoFechar();
		} catch (x) {
			setErro((x as Error).message);
		}
	};
	return (
		<Janela titulo={inicial.id ? `Editar ${inicial.nome}` : 'Nova conta'} aoFechar={aoFechar}>
			<form className="dialogo-corpo" onSubmit={(e) => void salvar(e)}>
				<label className="entrada">
					<span>Nome</span>
					<input autoFocus value={s.nome} onChange={(e) => mudar({ nome: e.target.value })} />
				</label>
				<label className="entrada">
					<span>Usuário ou e-mail</span>
					<input value={s.usuario} spellCheck={false} onChange={(e) => mudar({ usuario: e.target.value })} />
				</label>
				<CampoSenha
					rotulo={inicial.id ? 'Senha (em branco mantém a atual)' : 'Senha'}
					valor={s.senha}
					aoMudar={(senha) => mudar({ senha })}
					nova
				/>
				<div className="gerador">
					<button type="button" className="botao" onClick={() => void gerar()}>
						<Dices size={16} />
						Gerar
					</button>
					<label>
						<input
							type="range"
							min={12}
							max={40}
							value={opcoes.tamanho}
							aria-label="Tamanho da senha"
							onChange={(e) => void gerar({ ...opcoes, tamanho: Number(e.target.value) })}
						/>
						{opcoes.tamanho} letras
					</label>
					<label>
						<input type="checkbox" checked={opcoes.numeros} onChange={(e) => void gerar({ ...opcoes, numeros: e.target.checked })} />
						Números
					</label>
					<label>
						<input type="checkbox" checked={opcoes.simbolos} onChange={(e) => void gerar({ ...opcoes, simbolos: e.target.checked })} />
						Símbolos
					</label>
				</div>
				<label className="entrada">
					<span>Site</span>
					<input value={s.site} spellCheck={false} onChange={(e) => mudar({ site: e.target.value })} />
				</label>
				<label className="entrada">
					<span>Notas</span>
					<textarea rows={2} value={s.notas} onChange={(e) => mudar({ notas: e.target.value })} />
				</label>
				{erro && (
					<p className="texto-perigo" role="alert">
						{erro}
					</p>
				)}
				<div className="acoes">
					<button type="button" className="botao" onClick={aoFechar}>
						Cancelar
					</button>
					<button className="botao principal">Salvar conta</button>
				</div>
			</form>
		</Janela>
	);
}

function Conta({ s, aoEditar, aoExcluir }: { s: Senha; aoEditar(): void; aoExcluir(): void }) {
	const { avisar } = useLoja();
	const [vista, setVista] = useState<string | null>(null);
	const [copiada, setCopiada] = useState(false);
	const tentar = (fazer: () => Promise<void>) => void fazer().catch((e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }));
	// Some sozinha, para não ficar à vista de quem passar.
	useEffect(() => {
		if (vista === null) return;
		const t = window.setTimeout(() => setVista(null), 20_000);
		return () => clearTimeout(t);
	}, [vista]);
	useEffect(() => {
		if (!copiada) return;
		const t = window.setTimeout(() => setCopiada(false), 30_000);
		return () => clearTimeout(t);
	}, [copiada]);
	return (
		<div className="linha">
			<div className="linha-texto">
				<strong>{s.nome}</strong>
				<p>{[s.usuario, s.site].filter(Boolean).join(', ')}</p>
				{s.notas && <p className="caminho">{s.notas}</p>}
			</div>
			{!!s.vazada && <Etiqueta tom="perigo">Vazada, troque</Etiqueta>}
			{s.repetida > 0 && <Etiqueta tom="atencao">Repetida</Etiqueta>}
			{s.fraca && <Etiqueta tom="atencao">Fraca</Etiqueta>}
			<span className="senha">{vista ?? '••••••••••'}</span>
			<button
				className="icone"
				title={vista === null ? 'Mostrar senha' : 'Esconder senha'}
				aria-label={vista === null ? `Mostrar senha de ${s.nome}` : 'Esconder senha'}
				onClick={() => (vista === null ? tentar(async () => setVista(await api.verSenha(s.id))) : setVista(null))}
			>
				{vista === null ? <Eye size={16} /> : <EyeOff size={16} />}
			</button>
			<button
				className="botao"
				onClick={() =>
					tentar(async () => {
						await api.copiarSenha(s.id);
						setCopiada(true);
					})
				}
			>
				{copiada ? <Check size={16} /> : <Copy size={16} />}
				{copiada ? 'Copiada por 30 s' : 'Copiar'}
			</button>
			<button className="icone" title="Editar" aria-label={`Editar ${s.nome}`} onClick={aoEditar}>
				<Pencil size={16} />
			</button>
			<button className="icone" title="Excluir" aria-label={`Excluir ${s.nome}`} onClick={aoExcluir}>
				<Trash2 size={16} />
			</button>
		</div>
	);
}

/** A cópia que se faz sozinha, em outro disco. */
function CopiaSozinha() {
	const { avisar } = useLoja();
	const [c, setC] = useState<CopiaAutomatica | null>(null);
	useEffect(() => {
		const ler = () => void api.copiaAutomatica().then(setC, () => {});
		ler();
		const t = window.setInterval(ler, 10_000);
		return () => clearInterval(t);
	}, []);
	const fazer = (acao: () => Promise<CopiaAutomatica>) =>
		void acao().then(setC, (e: Error) => avisar({ tipo: 'erro', titulo: 'A cópia automática não mudou', linhas: [e.message] }));
	if (!c) return null;
	return (
		<div className="campo">
			<span>
				<strong>Cópia automática</strong>
				<p>
					A cada mudança, guarda uma cópia criptografada na pasta que você escolher, de preferência em outro disco ou pendrive. Ficam as 10
					últimas. Ao trocar a senha mestra, as antigas são apagadas.
				</p>
				{c.pasta && <p className="caminho">{c.pasta}</p>}
				{c.pasta && c.ultima && !c.erro && (
					<p>Última: {new Date(c.ultima).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
				)}
				{c.erro && <p className="texto-perigo">{c.erro} O app tenta de novo sozinho.</p>}
				{c.mesmoDisco && <p className="texto-atencao">Está no mesmo disco das senhas. Se ele queimar, a cópia vai junto.</p>}
			</span>
			<span className="acoes">
				<button className="botao" onClick={() => fazer(api.ligarCopiaAutomatica)}>
					{c.pasta ? 'Mudar a pasta' : 'Escolher a pasta'}
				</button>
				{c.pasta && (
					<button className="botao" onClick={() => fazer(api.desligarCopiaAutomatica)}>
						Desligar
					</button>
				)}
			</span>
		</div>
	);
}

function Lista() {
	const { cofre, mudarCofre, avisar } = useLoja();
	const [senhas, setSenhas] = useState<Senha[]>([]);
	const [busca, setBusca] = useState('');
	const [editando, setEditando] = useState<SenhaNova | null>(null);
	const [excluindo, setExcluindo] = useState<Senha | null>(null);
	const [trocando, setTrocando] = useState(false);
	const ler = useCallback(() => void api.senhas().then(setSenhas, () => {}), []);
	useEffect(ler, [ler]);
	const [importando, setImportando] = useState(false);
	const [importado, setImportado] = useState<ResultadoImportacao | null>(null);
	const [conferindo, setConferindo] = useState(false);
	const o = useOrdem(
		senhas.filter((s) => `${s.nome} ${s.usuario} ${s.site}`.toLowerCase().includes(busca.toLowerCase())),
		{
			nome: (s) => s.nome,
			data: (s) => s.mudadaEm,
			cuidado: (s) => (s.vazada ? 0 : s.fraca ? 1 : s.repetida ? 2 : 3),
		},
		['nome', 1],
	);
	const visiveis = o.lista;
	const cuidar = senhas.filter((s) => s.fraca || s.repetida).length;
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	const importar = () =>
		void api.importarSenhas().then((r) => {
			setImportando(false);
			if (!r) return;
			setImportado(r);
			ler();
		}, falhou);
	const [pedindo, setPedindo] = useState<{ arquivo: string; erro: string } | null>(null);
	const [senhaCopia, setSenhaCopia] = useState('');
	const mostrarCopia = (r: ResultadoCopia | null) => {
		if (!r) return;
		if (r.situacao === 'adotada') return mudarCofre(r.estado);
		if (r.situacao === 'senha') return setPedindo({ arquivo: r.arquivo, erro: '' });
		setPedindo(null);
		avisar({
			tipo: 'certo',
			titulo: r.importadas ? plural(r.importadas, 'conta somada às suas', 'contas somadas às suas') : 'Nenhuma conta nova na cópia',
			linhas: [
				...(r.iguais ? [plural(r.iguais, 'já estava aqui igual e não foi repetida', 'já estavam aqui iguais e não foram repetidas')] : []),
				...(r.comOutraSenha
					? [`${plural(r.comOutraSenha, 'já existia', 'já existiam')} aqui com outra senha. As duas ficaram, para você ver qual vale.`]
					: []),
			],
		});
		ler();
	};
	const abrirCopia = async (e: FormEvent) => {
		e.preventDefault();
		try {
			mostrarCopia(await api.juntarCopiaCofre(senhaCopia));
		} catch (x) {
			setPedindo((p) => p && { ...p, erro: (x as Error).message });
		}
		setSenhaCopia('');
	};
	const conferir = async () => {
		setConferindo(true);
		try {
			const n = await api.conferirSenhas();
			avisar(
				n
					? {
							tipo: 'erro',
							titulo: `${plural(n, 'conta usa uma senha', 'contas usam senhas')} que já vazou`,
							linhas: ['Estão marcadas na lista. Troque uma por uma, com o gerador.'],
						}
					: { tipo: 'certo', titulo: 'Nenhuma das suas senhas aparece em vazamentos conhecidos', linhas: [] },
			);
			ler();
		} catch (e) {
			falhou(e as Error);
		}
		setConferindo(false);
	};

	return (
		<>
			<CofresAntigos aoRecuperar={ler} />
			{cofre?.gerada && (
				<div className="nota">
					<p>A sua senha mestra ainda é o código que o app sorteou. Ela é muito forte, mas você pode trocar por uma que consiga lembrar.</p>
					<button className="botao" onClick={() => setTrocando(true)}>
						Trocar senha mestra
					</button>
				</div>
			)}
			<div className="filtros">
				<Busca valor={busca} aoMudar={setBusca} rotulo="Procurar conta" />
				<button className="botao principal" onClick={() => setEditando(VAZIA)}>
					<Plus size={16} />
					Nova conta
				</button>
				<button className="botao" onClick={() => setImportando(true)}>
					<FileDown size={16} />
					Importar do navegador
				</button>
				{senhas.length > 0 && (
					<>
						<button className="botao" disabled={conferindo} onClick={() => void conferir()}>
							{conferindo ? 'Conferindo' : 'Conferir vazamentos'}
						</button>
						{o.seletor({ nome: 'Nome', data: 'Data da troca', cuidado: 'Precisa de cuidado' })}
					</>
				)}
				{cuidar > 0 && <span className="texto-atencao">{plural(cuidar, 'senha fraca ou repetida', 'senhas fracas ou repetidas')}</span>}
			</div>
			{!senhas.length && (
				<div className="vazio">
					<p>Nenhuma conta guardada. Comece pelo seu e-mail principal, que é por onde se recupera o resto.</p>
				</div>
			)}
			{senhas.length > 0 && !visiveis.length && <p className="fraco">Nenhuma conta com esse nome.</p>}
			{visiveis.map((s) => (
				<Conta key={s.id} s={s} aoEditar={() => setEditando({ ...s, senha: '' })} aoExcluir={() => setExcluindo(s)} />
			))}

			<section className="campos">
				<h2 className="solto">Segurança</h2>
				<div className="campo">
					<span>
						<strong>Senha mestra</strong>
						<p>Abre esta aba e libera os controles do hardware.</p>
					</span>
					<button className="botao" onClick={() => setTrocando(true)}>
						Trocar
					</button>
				</div>
				<div className="campo">
					<span>
						<strong>Cópia das senhas</strong>
						<p>
							O arquivo sai criptografado e só abre com a senha mestra de hoje. Guarde em um pendrive ou na nuvem: se o disco queimar, é o
							que sobra.
						</p>
					</span>
					<button
						className="botao"
						onClick={() =>
							void api.salvarCopiaCofre().then((onde) => onde && avisar({ tipo: 'certo', titulo: 'Cópia salva', linhas: [onde] }), falhou)
						}
					>
						Salvar cópia
					</button>
				</div>
				<CopiaSozinha />
				<div className="campo">
					<span>
						<strong>Juntar uma cópia</strong>
						<p>
							Soma as contas de uma cópia do PC Cleaner às daqui. Nenhuma senha sua é trocada, e contas idênticas não são repetidas. Para
							trazer do navegador, use Importar do navegador, no alto.
						</p>
					</span>
					<button className="botao" onClick={() => void api.usarCopiaCofre().then(mostrarCopia, falhou)}>
						Escolher arquivo
					</button>
				</div>
			</section>

			{pedindo && (
				<Janela titulo="Esta cópia tem outra senha mestra" aoFechar={() => setPedindo(null)}>
					<form className="dialogo-corpo" onSubmit={(e) => void abrirCopia(e)}>
						<p>Digite a senha mestra que valia quando a cópia foi feita. Ela só abre o arquivo: a sua senha daqui continua a mesma.</p>
						<p className="caminho">{pedindo.arquivo}</p>
						<CampoSenha rotulo="Senha mestra da cópia" valor={senhaCopia} aoMudar={setSenhaCopia} foco />
						{pedindo.erro && (
							<p className="texto-perigo" role="alert">
								{pedindo.erro}
							</p>
						)}
						<div className="acoes">
							<button type="button" className="botao" onClick={() => setPedindo(null)}>
								Cancelar
							</button>
							<button className="botao principal" disabled={!senhaCopia}>
								Abrir e juntar
							</button>
						</div>
					</form>
				</Janela>
			)}
			{importando && (
				<Dialogo
					titulo="Importar senhas do navegador"
					confirmar="Escolher o arquivo"
					fechaSozinho={false}
					aoFechar={() => setImportando(false)}
					aoConfirmar={importar}
				>
					<p>Primeiro, peça ao navegador para exportar as senhas em um arquivo CSV:</p>
					<ul>
						<li>Chrome, Brave e Opera: Configurações, Gerenciador de senhas, Configurações, Exportar senhas.</li>
						<li>Edge: Configurações, Senhas, três pontinhos, Exportar senhas.</li>
						<li>Firefox: Senhas, três pontinhos, Exportar senhas.</li>
					</ul>
					<p>As que já estão aqui com a mesma senha são só contadas. Pode importar quantas vezes quiser.</p>
					<p className="texto-atencao">Esse arquivo tem todas as suas senhas sem proteção. O app oferece apagar assim que terminar.</p>
				</Dialogo>
			)}
			{importado && (
				<Dialogo
					titulo={importado.importadas ? plural(importado.importadas, 'conta importada', 'contas importadas') : 'Nenhuma conta nova'}
					confirmar="Apagar o arquivo"
					perigoso
					cancelar="Deixar o arquivo"
					aoFechar={() => setImportado(null)}
					aoConfirmar={() =>
						void api.apagarImportado().then(() => avisar({ tipo: 'certo', titulo: 'Arquivo de senhas apagado', linhas: [] }), falhou)
					}
				>
					<dl className="numeros">
						<div>
							<dt>Importadas</dt>
							<dd>{importado.importadas}</dd>
						</div>
						<div>
							<dt>Já eram iguais</dt>
							<dd>{importado.iguais}</dd>
						</div>
						{importado.invalidas > 0 && (
							<div>
								<dt>Sem senha ou site</dt>
								<dd>{importado.invalidas}</dd>
							</div>
						)}
					</dl>
					{importado.comOutraSenha > 0 && (
						<p>
							{plural(importado.comOutraSenha, 'delas já existia', 'delas já existiam')} aqui com outra senha. As duas ficaram, para você
							testar qual vale e excluir a outra.
						</p>
					)}
					<p>Apague agora o arquivo, que tem as senhas sem proteção. Ele não vai para os backups nem para a Lixeira.</p>
					<p className="caminho">{importado.arquivo}</p>
				</Dialogo>
			)}
			{editando && <Formulario inicial={editando} aoSalvar={ler} aoFechar={() => setEditando(null)} />}
			{trocando && <TrocarSenhaMestra aoFechar={() => setTrocando(false)} />}
			{excluindo && (
				<Dialogo
					titulo={`Excluir ${excluindo.nome}?`}
					confirmar="Excluir conta"
					perigoso
					aoFechar={() => setExcluindo(null)}
					aoConfirmar={() => void api.excluirSenha(excluindo.id).then(ler, falhou)}
				>
					<p>A senha sai do app e não vai para os backups. A conta no site continua existindo.</p>
				</Dialogo>
			)}
		</>
	);
}

export function Senhas() {
	const { cofre, mudarCofre } = useLoja();
	const [vendo, setVendo] = useState<'contas' | 'codigos' | 'vazamentos'>('contas');
	return (
		<>
			<Cabecalho titulo="Senhas" texto="Guardadas só neste PC e criptografadas. Nenhuma senha sai daqui.">
				{cofre?.aberto && (
					<button className="botao" onClick={() => void api.trancarCofre().then(mudarCofre)}>
						<LockKeyhole size={16} />
						Trancar
					</button>
				)}
			</Cabecalho>
			<div className="filtros" role="group" aria-label="O que mostrar">
				<button className="botao" aria-pressed={vendo === 'contas'} onClick={() => setVendo('contas')}>
					Contas
				</button>
				<button className="botao" aria-pressed={vendo === 'codigos'} onClick={() => setVendo('codigos')}>
					Códigos de recuperação
				</button>
				<button className="botao" aria-pressed={vendo === 'vazamentos'} onClick={() => setVendo('vazamentos')}>
					Vazamentos
				</button>
			</div>
			{vendo === 'vazamentos' && <Vazamentos />}
			{vendo === 'codigos' && (
				<PortaSenha foco texto="Digite a senha mestra para ver os seus códigos.">
					<Codigos />
				</PortaSenha>
			)}
			{vendo === 'contas' && (
				<PortaSenha foco texto="Digite a senha mestra para ver as suas contas.">
					<Lista />
				</PortaSenha>
			)}
		</>
	);
}
