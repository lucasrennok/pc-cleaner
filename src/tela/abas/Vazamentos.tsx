import { Search, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { EmailVigiado } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { dataCurta, Etiqueta } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';
import { CampoSenha } from '../SenhaMestra.tsx';

/** Confere e-mails e senhas em listas públicas de vazamentos. */
export function Vazamentos() {
	const { avisar, estado } = useLoja();
	const [emails, setEmails] = useState<EmailVigiado[]>([]);
	const [email, setEmail] = useState('');
	const [senha, setSenha] = useState('');
	const [vezes, setVezes] = useState<number | null>(null);
	const [ocupado, setOcupado] = useState(false);
	const ler = () => void api.emailsVigiados().then(setEmails, () => {});
	useEffect(ler, []);
	const tentar = async (fazer: () => Promise<unknown>) => {
		setOcupado(true);
		try {
			await fazer();
		} catch (e) {
			avisar({ tipo: 'erro', titulo: 'Não deu para conferir', linhas: [(e as Error).message] });
		}
		setOcupado(false);
	};
	const conferir = (e: string) =>
		tentar(async () => {
			await api.conferirEmail(e);
			setEmail('');
			ler();
		});

	return (
		<>
			<h2>E-mails</h2>
			<p className="fraco">
				Pergunta ao XposedOrNot, um serviço gratuito, em quais vazamentos o e-mail aparece. O endereço vai para eles, então confira só os
				seus.{' '}
				{estado.config.vigia && estado.config.vigiar.vazamentos
					? 'A vigia confere de novo toda semana.'
					: 'Com a vigia ligada, o app confere de novo toda semana.'}
			</p>
			<form
				className="filtros solto-acima"
				onSubmit={(e: FormEvent) => {
					e.preventDefault();
					void conferir(email);
				}}
			>
				<label className="entrada curta">
					<span className="so-leitor">Seu e-mail</span>
					<input
						type="email"
						required
						placeholder="Seu e-mail"
						value={email}
						spellCheck={false}
						onChange={(e) => setEmail(e.target.value)}
					/>
				</label>
				<button className="botao principal" disabled={ocupado || !email}>
					<Search size={16} />
					Conferir e-mail
				</button>
			</form>
			{emails.map((e) => (
				<section key={e.email} className="grupo">
					<header>
						<h2>{e.email}</h2>
						<Etiqueta tom={e.vazamentos.length ? 'atencao' : 'certo'}>
							{e.vazamentos.length ? plural(e.vazamentos.length, 'vazamento', 'vazamentos') : 'Nenhum vazamento conhecido'}
						</Etiqueta>
						<p>Conferido em {dataCurta(e.quando)}</p>
						<button className="botao" disabled={ocupado} onClick={() => void conferir(e.email)}>
							Conferir de novo
						</button>
						<button
							className="icone"
							title="Tirar da lista"
							aria-label={`Tirar ${e.email} da lista`}
							onClick={() => void api.esquecerEmail(e.email).then(ler)}
						>
							<Trash2 size={16} />
						</button>
					</header>
					{e.vazamentos.map((v) => (
						<div key={v.onde} className="linha">
							<div className="linha-texto">
								<strong>{v.onde}</strong>
								<p>{[v.site, v.quando].filter(Boolean).join(', ')}</p>
								{v.dados.length > 0 && <p>Vazou: {v.dados.join(', ')}</p>}
							</div>
							{v.senha && <Etiqueta tom="perigo">Troque a senha desse site</Etiqueta>}
						</div>
					))}
				</section>
			))}

			<h2 className="solto">Senhas</h2>
			<p className="fraco">
				Confere no Have I Been Pwned sem mostrar a senha para ninguém: só os 5 primeiros caracteres de um código dela saem do PC. Para
				conferir todas as guardadas de uma vez, use o botão em Contas.
			</p>
			<form
				className="porta solto-acima"
				onSubmit={(e: FormEvent) => {
					e.preventDefault();
					void tentar(async () => setVezes(await api.conferirSenhaSolta(senha)));
				}}
			>
				<CampoSenha
					rotulo="Senha para conferir"
					valor={senha}
					aoMudar={(s) => {
						setSenha(s);
						setVezes(null);
					}}
				/>
				<button className="botao" disabled={ocupado || !senha}>
					Conferir senha
				</button>
				{vezes !== null && (
					<p className={vezes ? 'texto-perigo' : ''} role="status">
						{vezes
							? `Já apareceu ${plural(vezes, 'vez', 'vezes')} em vazamentos. Não use em lugar nenhum.`
							: 'Não aparece em nenhum vazamento conhecido.'}
					</p>
				)}
			</form>
			<p className="fraco solto-acima">
				CPF, cartão e telefone não têm consulta pública confiável. Para ver contas e empréstimos abertos no seu CPF, use o Registrato, do
				Banco Central. Desconfie de sites que pedem esses dados para "conferir".
			</p>
		</>
	);
}
