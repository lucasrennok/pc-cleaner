import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api.ts';
import { plural } from '../compartilhado/formato.ts';
import { Dialogo, Janela } from './componentes.tsx';
import { useLoja } from './loja.tsx';

/** Campo de senha com o botão de mostrar. */
export function CampoSenha({
	rotulo,
	valor,
	aoMudar,
	foco = false,
	nova = false,
}: {
	rotulo: string;
	valor: string;
	aoMudar(v: string): void;
	foco?: boolean;
	nova?: boolean;
}) {
	const [visivel, setVisivel] = useState(false);
	return (
		<label className="entrada">
			<span>{rotulo}</span>
			<span className="entrada-senha">
				<input
					type={visivel ? 'text' : 'password'}
					value={valor}
					autoFocus={foco}
					autoComplete={nova ? 'new-password' : 'off'}
					spellCheck={false}
					onChange={(e) => aoMudar(e.target.value)}
				/>
				<button type="button" className="icone" aria-label={visivel ? 'Esconder' : 'Mostrar'} onClick={() => setVisivel(!visivel)}>
					{visivel ? <EyeOff size={16} /> : <Eye size={16} />}
				</button>
			</span>
		</label>
	);
}

/** Primeira abertura: mostra o código gerado e só guarda depois de a pessoa provar que anotou. */
export function CriarSenhaMestra({ aoFechar, passo }: { aoFechar(): void; passo?: string }) {
	const { mudarCofre } = useLoja();
	const [codigo, setCodigo] = useState('');
	const [conferindo, setConferindo] = useState(false);
	const [final, setFinal] = useState('');
	const [erro, setErro] = useState('');
	useEffect(() => {
		void api.criarSenhaMestra().then(setCodigo, (e: Error) => setErro(e.message));
		// Ao sair daqui, por qualquer caminho, a janela volta a aparecer nas capturas.
		return () => void api.senhasNaTela('codigo', false);
	}, []);

	const confirmar = async (e: FormEvent) => {
		e.preventDefault();
		try {
			mudarCofre(await api.confirmarSenhaMestra(final));
			aoFechar();
		} catch (x) {
			setErro((x as Error).message);
		}
	};
	return (
		<Janela titulo={conferindo ? 'Confira o papel' : 'Anote a sua senha mestra'} aoFechar={aoFechar}>
			{!conferindo ? (
				<div className="dialogo-corpo">
					{passo && <p className="fraco">{passo}</p>}
					<p>Ela abre o gerenciador de senhas e libera os controles do hardware. Foi sorteada agora, só para você.</p>
					<p className="codigo">{codigo || '...'}</p>
					<p>
						Escreva em um papel e guarde em um lugar seguro. <strong>O app não guarda uma cópia, e ninguém consegue recuperar.</strong>{' '}
						Depois de entrar, você pode trocar por outra.
					</p>
					{erro && <p className="texto-perigo">{erro}</p>}
					<div className="acoes">
						<button className="botao" onClick={aoFechar}>
							Fazer depois
						</button>
						<button className="botao principal" autoFocus aria-disabled={!codigo} onClick={() => codigo && setConferindo(true)}>
							Já anotei
						</button>
					</div>
				</div>
			) : (
				<form className="dialogo-corpo" onSubmit={(e) => void confirmar(e)}>
					<label className="entrada">
						<span>Digite o último bloco, com 5 letras e números</span>
						<input
							className="codigo-final"
							autoFocus
							value={final}
							maxLength={6}
							spellCheck={false}
							onChange={(e) => setFinal(e.target.value)}
						/>
					</label>
					{erro && (
						<p className="texto-perigo" role="alert">
							{erro}
						</p>
					)}
					<div className="acoes">
						<button type="button" className="botao" onClick={() => (setConferindo(false), setErro(''))}>
							Ver o código de novo
						</button>
						<button className="botao principal" disabled={final.trim().length < 5}>
							Criar senha mestra
						</button>
					</div>
				</form>
			)}
		</Janela>
	);
}

/** Mostra o conteúdo só com a senha mestra digitada. */
export function PortaSenha({ texto, foco = false, children }: { texto: string; foco?: boolean; children: ReactNode }) {
	const { cofre, mudarCofre } = useLoja();
	const [senha, setSenha] = useState('');
	const [erro, setErro] = useState('');
	const [abrindo, setAbrindo] = useState(false);
	const [criando, setCriando] = useState(false);
	const [esqueceu, setEsqueceu] = useState(false);
	if (!cofre) return null;
	if (cofre.aberto) return <>{children}</>;
	if (cofre.novo)
		return (
			<div className="porta">
				<LockKeyhole size={22} />
				<p>{texto} Antes, crie a sua senha mestra.</p>
				<button className="botao principal" onClick={() => setCriando(true)}>
					Criar senha mestra
				</button>
				<button
					className="botao"
					onClick={() =>
						void api.usarCopiaCofre().then(
							(r) => r?.situacao === 'adotada' && mudarCofre(r.estado),
							(e: Error) => setErro(e.message),
						)
					}
				>
					Já tenho uma cópia
				</button>
				{erro && <p className="texto-perigo">{erro}</p>}
				{criando && <CriarSenhaMestra aoFechar={() => setCriando(false)} />}
			</div>
		);
	const abrir = async (e: FormEvent) => {
		e.preventDefault();
		setAbrindo(true);
		setErro('');
		try {
			mudarCofre(await api.abrirCofre(senha));
		} catch (x) {
			setErro((x as Error).message);
		}
		setSenha('');
		setAbrindo(false);
	};
	return (
		<form className="porta" onSubmit={(e) => void abrir(e)}>
			<LockKeyhole size={22} />
			<p>{texto}</p>
			<CampoSenha rotulo="Senha mestra" valor={senha} aoMudar={setSenha} foco={foco} />
			{erro && (
				<p className="texto-perigo" role="alert">
					{erro}
				</p>
			)}
			<button className="botao principal" disabled={!senha || abrindo}>
				<LockKeyholeOpen size={16} />
				{abrindo ? 'Conferindo' : 'Abrir'}
			</button>
			<button type="button" className="ligacao" onClick={() => setEsqueceu(true)}>
				Esqueci a senha mestra
			</button>
			{esqueceu && (
				<EsqueciSenhaMestra
					aoFechar={() => setEsqueceu(false)}
					aoZerar={() => {
						// Já mostra o código novo, sem a pessoa procurar o botão.
						setCriando(true);
						setErro('');
					}}
				/>
			)}
		</form>
	);
}

/** Não há como recuperar a senha. O caminho é começar outro cofre, vazio, e só um administrador pode. */
function EsqueciSenhaMestra({ aoFechar, aoZerar }: { aoFechar(): void; aoZerar(): void }) {
	const { estado, mudarCofre } = useLoja();
	const [confirmacao, setConfirmacao] = useState('');
	const [apagarJa, setApagarJa] = useState(false);
	const [erro, setErro] = useState('');
	const admin = estado.administrador || estado.demonstracao;
	const zerar = async () => {
		try {
			const e = await api.esqueciSenhaMestra(confirmacao, !apagarJa);
			aoFechar();
			aoZerar();
			mudarCofre(e);
		} catch (x) {
			setErro((x as Error).message);
		}
	};
	return (
		<Janela titulo="Esqueceu a senha mestra?" aoFechar={aoFechar}>
			<div className="dialogo-corpo">
				<p>
					Procure antes no papel onde você anotou. <strong>Ninguém consegue descobrir essa senha, nem o app.</strong> Se você tem uma cópia
					das senhas, ela também abre só com a senha da época.
				</p>
				{!admin ? (
					<>
						<p>Para gerar uma senha nova, abra o app como administrador. Assim ninguém zera as suas senhas só por estar no seu PC.</p>
						<div className="acoes">
							<button type="button" className="botao" onClick={aoFechar}>
								Vou tentar lembrar
							</button>
							<button
								type="button"
								className="botao principal"
								onClick={() => void api.reabrirComoAdministrador().catch((x: Error) => setErro(x.message))}
							>
								Reabrir como administrador
							</button>
						</div>
					</>
				) : (
					<>
						<p className="texto-perigo">Gerar uma senha nova começa um gerenciador vazio. Todas as contas salvas antes saem dele.</p>
						<label className="opcao-curta">
							<input type="checkbox" checked={apagarJa} onChange={(x) => setApagarJa(x.target.checked)} />
							Apagar as antigas de vez, agora
						</label>
						<p>
							{apagarJa
								? 'Não haverá volta, nem se você lembrar a senha amanhã.'
								: 'As antigas ficam guardadas por 30 dias, ainda trancadas com a senha esquecida. Se você lembrar dela, dá para trazer tudo de volta.'}
						</p>
						<label className="entrada">
							<span>Deseja mesmo continuar? Digite APAGAR</span>
							<input
								value={confirmacao}
								autoFocus
								spellCheck={false}
								onChange={(x) => setConfirmacao(x.target.value)}
								// Fica dentro do formulário de entrar, e Enter tentaria abrir o cofre.
								onKeyDown={(x) => x.key === 'Enter' && x.preventDefault()}
							/>
						</label>
						<div className="acoes">
							<button type="button" className="botao" onClick={aoFechar}>
								Vou tentar lembrar
							</button>
							<button
								type="button"
								className="botao perigo"
								disabled={confirmacao.trim().toUpperCase() !== 'APAGAR'}
								onClick={() => void zerar()}
							>
								Gerar senha nova
							</button>
						</div>
					</>
				)}
				{erro && (
					<p className="texto-perigo" role="alert">
						{erro}
					</p>
				)}
			</div>
		</Janela>
	);
}

/** Os cofres que ficaram trancados com uma senha esquecida, à espera de ela ser lembrada. */
export function CofresAntigos({ aoRecuperar }: { aoRecuperar(): void }) {
	const { cofre, mudarCofre, avisar } = useLoja();
	const [abrindo, setAbrindo] = useState('');
	const [senha, setSenha] = useState('');
	const [erro, setErro] = useState('');
	const [apagando, setApagando] = useState('');
	if (!cofre?.antigos.length) return null;
	const dia = (ms: number) => new Date(ms).toLocaleDateString('pt-BR');
	const recuperar = async (e: FormEvent) => {
		e.preventDefault();
		try {
			const novas = await api.recuperarCofreAntigo(abrindo, senha);
			mudarCofre(await api.estadoCofre());
			avisar({
				tipo: 'certo',
				titulo: `${plural(novas, 'conta recuperada', 'contas recuperadas')} do cofre antigo`,
				linhas: ['As que já estavam aqui não foram repetidas.'],
			});
			setAbrindo('');
			setErro('');
			aoRecuperar();
		} catch (x) {
			setErro((x as Error).message);
		}
		setSenha('');
	};
	return (
		<>
			{cofre.antigos.map((a) => (
				<div key={a.id} className="nota">
					<LockKeyhole size={18} />
					<p>
						Cofre antigo, trancado desde {dia(a.guardadoEm)}. Será apagado em {dia(a.venceEm)}. Lembrou da senha dele?
					</p>
					<button className="botao" onClick={() => setAbrindo(a.id)}>
						Recuperar contas
					</button>
					<button className="botao" onClick={() => setApagando(a.id)}>
						Apagar agora
					</button>
				</div>
			))}
			{apagando && (
				<Dialogo
					titulo="Apagar o cofre antigo?"
					confirmar="Apagar de vez"
					perigoso
					aoFechar={() => setApagando('')}
					aoConfirmar={() => void api.apagarCofreAntigo(apagando).then(mudarCofre)}
				>
					<p>As contas que estão nele somem para sempre, mesmo se você lembrar a senha depois. As de agora não mudam.</p>
				</Dialogo>
			)}
			{abrindo && (
				<Janela titulo="Recuperar o cofre antigo" aoFechar={() => (setAbrindo(''), setErro(''))}>
					<form className="dialogo-corpo" onSubmit={(e) => void recuperar(e)}>
						<p>Digite a senha mestra antiga. As contas entram junto com as de agora, sem repetir.</p>
						<CampoSenha rotulo="Senha mestra antiga" valor={senha} aoMudar={setSenha} foco />
						{erro && (
							<p className="texto-perigo" role="alert">
								{erro}
							</p>
						)}
						<div className="acoes">
							<button type="button" className="botao" onClick={() => (setAbrindo(''), setErro(''))}>
								Cancelar
							</button>
							<button className="botao principal" disabled={!senha}>
								Recuperar
							</button>
						</div>
					</form>
				</Janela>
			)}
		</>
	);
}

export function TrocarSenhaMestra({ aoFechar }: { aoFechar(): void }) {
	const { mudarCofre, avisar } = useLoja();
	const [nova, setNova] = useState('');
	const [repetida, setRepetida] = useState('');
	const [erro, setErro] = useState('');
	const [trocando, setTrocando] = useState(false);
	const trocar = async (e: FormEvent) => {
		e.preventDefault();
		setTrocando(true);
		try {
			mudarCofre(await api.trocarSenhaMestra(nova, repetida));
			avisar({
				tipo: 'certo',
				titulo: 'Senha mestra trocada',
				linhas: ['A antiga não abre mais este app. Cópias salvas antes ainda abrem com a antiga.'],
			});
			aoFechar();
		} catch (x) {
			setErro((x as Error).message);
			setTrocando(false);
		}
	};
	return (
		<Janela titulo="Trocar a senha mestra" aoFechar={aoFechar}>
			<form className="dialogo-corpo" onSubmit={(e) => void trocar(e)}>
				<p>Use pelo menos 12 letras. Uma frase com quatro palavras soltas é fácil de lembrar e difícil de adivinhar.</p>
				<CampoSenha rotulo="Nova senha" valor={nova} aoMudar={setNova} foco nova />
				<CampoSenha rotulo="Repita a nova senha" valor={repetida} aoMudar={setRepetida} nova />
				{erro && (
					<p className="texto-perigo" role="alert">
						{erro}
					</p>
				)}
				<div className="acoes">
					<button type="button" className="botao" onClick={aoFechar}>
						Cancelar
					</button>
					<button className="botao principal" disabled={!nova || !repetida || trocando}>
						Trocar senha
					</button>
				</div>
			</form>
		</Janela>
	);
}
