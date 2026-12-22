import { Check, ChevronDown, Copy } from 'lucide-react';
import { useState } from 'react';
import { tamanho } from '../../compartilhado/formato.ts';
import type { Guia } from '../../compartilhado/tipos.ts';
import { useLoja } from '../loja.tsx';

function Item({ g }: { g: Guia }) {
	const [aberto, setAberto] = useState(false);
	const [copiado, setCopiado] = useState(false);
	return (
		<>
			<div className="linha">
				<div className="linha-texto">
					<strong>{g.nome}</strong>
					<p>{g.explicacao}</p>
					<p className="caminho" title={g.caminho}>
						{g.caminho}
					</p>
				</div>
				<span className="numero">{tamanho(g.bytes)}</span>
				<button className="botao" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
					Como apagar
					<ChevronDown size={16} />
				</button>
			</div>
			{aberto && (
				<div className="passos">
					<ol>
						{g.passos.map((p) => (
							<li key={p}>{p}</li>
						))}
					</ol>
					{g.comando && (
						<p className="comando">
							<code>{g.comando}</code>
							<button className="botao" onClick={() => void navigator.clipboard.writeText(g.comando!).then(() => setCopiado(true))}>
								{copiado ? <Check size={16} /> : <Copy size={16} />}
								{copiado ? 'Copiado' : 'Copiar'}
							</button>
						</p>
					)}
				</div>
			)}
		</>
	);
}

/** O que o app só mostra, porque apagar os arquivos por fora estragaria o programa. */
export function Guias() {
	const { dados } = useLoja();
	if (!dados.guias?.length) return null;
	return (
		<section className="grupo">
			<header>
				<h2>Só dá para apagar no próprio programa</h2>
				<p>O app mostra o tamanho e o caminho</p>
				<span className="numero">{tamanho(dados.guias.reduce((s, g) => s + g.bytes, 0))}</span>
			</header>
			{dados.guias.map((g) => (
				<Item key={g.id} g={g} />
			))}
		</section>
	);
}
