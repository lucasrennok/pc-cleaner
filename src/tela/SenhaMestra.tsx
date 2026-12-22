import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from './api.ts';
import { Janela } from './componentes.tsx';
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
export function CriarSenhaMestra({ aoFechar }: { aoFechar(): void }) {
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
		</form>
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
