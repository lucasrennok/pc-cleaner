import { Check, Copy, Eye, EyeOff, Pencil, Plus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { CodigoRecuperacao, Senha } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Etiqueta, Janela } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

function Editar({
	contas,
	inicial,
	aoFechar,
}: {
	contas: Senha[];
	inicial: { id: string; texto: string };
	aoFechar(mudou: boolean): void;
}) {
	const [id, setId] = useState(inicial.id);
	const [texto, setTexto] = useState(inicial.texto);
	const [erro, setErro] = useState('');
	const salvar = (e: FormEvent) => {
		e.preventDefault();
		void api.salvarCodigos(id, texto).then(
			() => aoFechar(true),
			(x: Error) => setErro(x.message),
		);
	};
	return (
		<Janela titulo="Códigos de recuperação" aoFechar={() => aoFechar(false)}>
			<form className="dialogo-corpo" onSubmit={salvar}>
				<label className="entrada">
					<span>De qual conta</span>
					<select value={id} disabled={!!inicial.id} onChange={(e) => setId(e.target.value)}>
						<option value="">Escolha</option>
						{contas.map((s) => (
							<option key={s.id} value={s.id}>
								{[s.nome, s.usuario].filter(Boolean).join(', ')}
							</option>
						))}
					</select>
				</label>
				<label className="entrada">
					<span>Cole os códigos, um por linha</span>
					<textarea rows={8} spellCheck={false} autoFocus={!!inicial.id} value={texto} onChange={(e) => setTexto(e.target.value)} />
				</label>
				<p className="fraco">Os que já estavam riscados continuam riscados. Para apagar todos, deixe em branco.</p>
				{erro && (
					<p className="texto-perigo" role="alert">
						{erro}
					</p>
				)}
				<div className="acoes">
					<button type="button" className="botao" onClick={() => aoFechar(false)}>
						Cancelar
					</button>
					<button className="botao principal" disabled={!id}>
						Salvar códigos
					</button>
				</div>
			</form>
		</Janela>
	);
}

function DaConta({ s, aoMudar, aoEditar }: { s: Senha; aoMudar(): void; aoEditar(texto: string): void }) {
	const { avisar } = useLoja();
	const [codigos, setCodigos] = useState<CodigoRecuperacao[] | null>(null);
	const [copiado, setCopiado] = useState<number | null>(null);
	const falhou = (e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] });
	// Somem sozinhos, como as senhas.
	useEffect(() => {
		if (!codigos) return;
		const t = window.setTimeout(() => setCodigos(null), 120_000);
		return () => clearTimeout(t);
	}, [codigos]);
	return (
		<section className="grupo">
			<div className="linha">
				<div className="linha-texto">
					<strong>{s.nome}</strong>{' '}
					<Etiqueta tom={s.codigos.livres > 2 ? 'certo' : 'atencao'}>
						{s.codigos.livres ? plural(s.codigos.livres, 'livre', 'livres') : 'Acabaram, gere outros no site'}
					</Etiqueta>
					<p>{[s.usuario, s.site].filter(Boolean).join(', ')}</p>
				</div>
				<button className="botao" onClick={() => (codigos ? setCodigos(null) : void api.verCodigos(s.id).then(setCodigos, falhou))}>
					{codigos ? <EyeOff size={16} /> : <Eye size={16} />}
					{codigos ? 'Esconder' : 'Mostrar códigos'}
				</button>
				<button
					className="icone"
					title="Editar"
					aria-label={`Editar códigos de ${s.nome}`}
					onClick={() => void api.verCodigos(s.id).then((c) => aoEditar(c.map((x) => x.codigo).join('\n')), falhou)}
				>
					<Pencil size={16} />
				</button>
			</div>
			{codigos && (
				<ul className="codigos">
					{codigos.map((c, i) => (
						<li key={c.codigo} className={c.usado ? 'riscado' : ''}>
							<label>
								<input
									type="checkbox"
									checked={c.usado}
									aria-label={`Já usei o código ${i + 1}`}
									onChange={(e) => void api.riscarCodigo(s.id, i, e.target.checked).then((r) => (setCodigos(r), aoMudar()), falhou)}
								/>
								<code>{c.codigo}</code>
							</label>
							{!c.usado && (
								<button
									className="icone"
									title="Copiar por 30 segundos"
									aria-label={`Copiar o código ${i + 1}`}
									onClick={() => void api.copiarCodigo(s.id, i).then(() => setCopiado(i), falhou)}
								>
									{copiado === i ? <Check size={16} /> : <Copy size={16} />}
								</button>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

/** Os códigos que cada site dá para entrar sem o celular. Ficam no mesmo cofre das senhas. */
export function Codigos() {
	const [contas, setContas] = useState<Senha[] | null>(null);
	const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null);
	const ler = useCallback(() => void api.senhas().then(setContas, () => {}), []);
	useEffect(ler, [ler]);
	if (!contas) return null;
	const com = contas.filter((s) => s.codigos.total);
	return (
		<>
			<p className="introducao">
				Ao ligar a verificação em duas etapas, o site dá uma lista de códigos para entrar se você perder o celular. Cada um costuma valer
				uma vez. Guarde aqui e risque os que usar.
			</p>
			<div className="filtros">
				<button className="botao principal" disabled={!contas.length} onClick={() => setEditando({ id: '', texto: '' })}>
					<Plus size={16} />
					Guardar códigos
				</button>
				{!contas.length && <span className="fraco">Antes, guarde a conta em Contas.</span>}
			</div>
			{com.map((s) => (
				<DaConta key={s.id} s={s} aoMudar={ler} aoEditar={(texto) => setEditando({ id: s.id, texto })} />
			))}
			<section className="campos">
				<h2 className="solto">E os números que mudam a cada 30 segundos?</h2>
				<p>
					Esses ficam melhor no celular, separados das senhas. Assim, quem abrir este cofre ainda não entra nas suas contas. Opções
					conhecidas: Google Authenticator, Microsoft Authenticator, 2FAS, Ente Auth e Aegis, que é só para Android.
				</p>
				<p className="fraco">
					Os códigos daqui ficam criptografados junto com as senhas. A senha mestra abre os dois, então guarde uma cópia em papel dos
					códigos do seu e-mail principal.
				</p>
			</section>
			{editando && (
				<Editar
					contas={contas}
					inicial={editando}
					aoFechar={(mudou) => {
						setEditando(null);
						if (mudou) ler();
					}}
				/>
			)}
		</>
	);
}
