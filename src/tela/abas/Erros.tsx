import { Check, ChevronDown, Copy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { plural } from '../../compartilhado/formato.ts';
import type { ErroRegistrado } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Busca, Cabecalho, useOrdem } from '../componentes.tsx';

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });

export function Erros() {
	const [erros, setErros] = useState<ErroRegistrado[] | null>(null);
	const [bruto, setBruto] = useState<string | null>(null);
	const [aberto, setAberto] = useState<number | null>(null);
	const [busca, setBusca] = useState('');
	const [copiado, setCopiado] = useState(false);
	const ler = useCallback(() => void api.erros().then(setErros, () => setErros([])), []);
	useEffect(ler, [ler]);
	const o = useOrdem(
		(erros ?? []).filter((e) => `${e.titulo} ${e.onde} ${e.detalhe}`.toLowerCase().includes(busca.toLowerCase())),
		{ quando: (e) => e.quando, titulo: (e) => e.titulo, onde: (e) => e.onde, vezes: (e) => e.vezes },
		['quando', -1],
	);
	const copiar = (t: string) =>
		void navigator.clipboard.writeText(t).then(() => {
			setCopiado(true);
			window.setTimeout(() => setCopiado(false), 2000);
		});

	return (
		<>
			<Cabecalho
				titulo="Erros"
				texto="Tudo o que deu errado, com a explicação e o texto técnico. Antes de compartilhar, confira se não há nomes seus."
			>
				<button
					className="botao"
					aria-pressed={bruto !== null}
					onClick={() => (bruto === null ? void api.logBruto().then(setBruto) : setBruto(null))}
				>
					{bruto === null ? 'Ver log bruto' : 'Ver lista'}
				</button>
				<button className="botao" onClick={() => void api.abrirPasta('logs')}>
					Abrir pasta
				</button>
				{!!erros?.length && (
					<button className="botao" onClick={() => void api.limparErros().then(ler)}>
						Limpar lista
					</button>
				)}
			</Cabecalho>
			{bruto !== null && (
				<>
					<div className="filtros">
						<button className="botao" onClick={() => copiar(bruto)}>
							{copiado ? <Check size={16} /> : <Copy size={16} />}
							{copiado ? 'Copiado' : 'Copiar tudo'}
						</button>
						<span className="fraco">Fim do logs.txt. Limpar a lista não apaga este arquivo.</span>
					</div>
					<pre className="log">{bruto || 'Vazio.'}</pre>
				</>
			)}
			{bruto === null && erros?.length === 0 && (
				<div className="vazio">
					<p>Nenhum erro registrado.</p>
				</div>
			)}
			{bruto === null && !!erros?.length && (
				<>
					<div className="filtros">
						<Busca valor={busca} aoMudar={setBusca} rotulo="Buscar erro" />
					</div>
					<table>
						<thead>
							<tr>
								<th className="col-marca" />
								{o.th('titulo', 'O que aconteceu')}
								{o.th('onde', 'Onde')}
								{o.th('vezes', 'Vezes', true)}
								{o.th('quando', 'Última vez')}
							</tr>
						</thead>
						<tbody>
							{o.lista.map((e) => {
								const ver = aberto === e.quando;
								return (
									<tr key={`${e.quando}${e.onde}`}>
										<td>
											<button
												className="icone"
												aria-expanded={ver}
												aria-label={`Ver detalhes de ${e.titulo}`}
												onClick={() => setAberto(ver ? null : e.quando)}
											>
												<ChevronDown size={18} />
											</button>
										</td>
										<td>
											<button className="ligacao" onClick={() => setAberto(ver ? null : e.quando)}>
												<strong>{e.titulo}</strong>
											</button>
											{e.dica && <p>{e.dica}.</p>}
											{e.codigo && <p className="fraco">Código {e.codigo}</p>}
											{ver && (
												<>
													<pre className="log curto">{e.detalhe}</pre>
													<button className="botao" onClick={() => copiar(`${e.onde}\n${e.detalhe}`)}>
														{copiado ? 'Copiado' : 'Copiar'}
													</button>
												</>
											)}
										</td>
										<td>{e.onde}</td>
										<td className="numero">{plural(e.vezes, 'vez', 'vezes')}</td>
										<td>{quando(e.quando)}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</>
			)}
		</>
	);
}
