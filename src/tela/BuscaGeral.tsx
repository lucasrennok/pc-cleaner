import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ABAS, type Aba } from './abas.ts';
import { AJUDA, procurarAba } from './ajuda.ts';

const NOMES = Object.fromEntries(Object.entries(ABAS).map(([k, [nome]]) => [k, nome])) as Record<Aba, string>;

/** Ctrl K: a pessoa diz o problema e vai direto para a aba. */
export function BuscaGeral({ irPara, aoFechar }: { irPara(aba: Aba): void; aoFechar(): void }) {
	const ref = useRef<HTMLDialogElement>(null);
	const [busca, setBusca] = useState('');
	const [escolhida, setEscolhida] = useState(0);
	useEffect(() => void ref.current?.showModal(), []);
	const achadas = procurarAba(busca, NOMES).slice(0, 8);
	const ir = (aba: Aba | undefined) => {
		if (!aba) return;
		irPara(aba);
		ref.current?.close();
	};
	return (
		<dialog
			ref={ref}
			className="busca-geral"
			aria-label="Buscar no app"
			onClose={aoFechar}
			onClick={(e) => e.target === ref.current && ref.current.close()}
		>
			<label className="busca">
				<Search size={18} aria-hidden />
				<input
					autoFocus
					type="text"
					role="combobox"
					aria-expanded
					aria-controls="achados"
					aria-activedescendant={achadas.length ? `achado-${escolhida}` : undefined}
					aria-label="O que você quer fazer?"
					placeholder="O que você quer fazer? Ex.: PC lento, pendrive, senha"
					value={busca}
					onChange={(e) => (setBusca(e.target.value), setEscolhida(0))}
					onKeyDown={(e) => {
						if (e.key === 'ArrowDown') setEscolhida((n) => Math.min(achadas.length - 1, n + 1));
						else if (e.key === 'ArrowUp') setEscolhida((n) => Math.max(0, n - 1));
						else if (e.key === 'Enter') ir(achadas[escolhida]);
						else return;
						e.preventDefault();
					}}
				/>
			</label>
			<ul id="achados" role="listbox" aria-label="Resultados">
				{achadas.map((aba, i) => {
					const [nome, Icone] = ABAS[aba];
					return (
						<li
							key={aba}
							id={`achado-${i}`}
							role="option"
							aria-selected={i === escolhida}
							onMouseEnter={() => setEscolhida(i)}
							onClick={() => ir(aba)}
						>
							<Icone size={18} aria-hidden />
							<span>
								<strong>{nome}</strong>
								<span className="fraco">{AJUDA[aba].para}</span>
							</span>
						</li>
					);
				})}
			</ul>
			{!achadas.length && <p className="fraco">Não achei nada com isso. Tente uma palavra só, como "vírus" ou "internet".</p>}
		</dialog>
	);
}
