import { Check, Copy, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import type { Problema } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Conteudo, Etiqueta } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const TIPO: Record<Problema['tipo'], string> = { seguranca: 'Segurança', fisico: 'Físico', fabrica: 'De fábrica', logico: 'De programa' };
const SITUACAO: Record<Problema['situacao'], ['certo' | 'atencao' | 'perigo', string]> = {
	resolver: ['perigo', 'Vale resolver'],
	conferir: ['atencao', 'Vale conferir'],
	ok: ['certo', 'Nada a fazer'],
};

function Problemas({ itens }: { itens: Problema[] }) {
	return (
		<>
			<p className="fraco">
				Falhas publicadas das peças que este PC tem. A lista vem com o app e cresce a cada versão, então não aparecer aqui não quer dizer
				que não existe.
			</p>
			{itens.map((p) => (
				<section key={p.id} className="problema">
					<h2>{p.nome}</h2>
					<p className="etiquetas">
						<Etiqueta tom={SITUACAO[p.situacao][0]}>{SITUACAO[p.situacao][1]}</Etiqueta> <Etiqueta tom="calmo">{TIPO[p.tipo]}</Etiqueta>{' '}
						<span className="fraco">{p.peca}</span>
					</p>
					<p>{p.resumo}</p>
					<h3>O que afeta</h3>
					<p>{p.afeta}</p>
					{p.solucao.length > 0 && (
						<>
							<h3>O que fazer</h3>
							<ul>
								{p.solucao.map((s) => (
									<li key={s}>{s}</li>
								))}
							</ul>
						</>
					)}
					{p.fontes.length > 0 && (
						<p>
							{p.fontes.map(([nome, url]) => (
								<button key={url} className="botao" title={url} onClick={() => void api.abrirFonte(url)}>
									<ExternalLink size={16} />
									{nome}
								</button>
							))}
						</p>
					)}
				</section>
			))}
		</>
	);
}

export function Hardware() {
	const { dados } = useLoja();
	const [vendo, setVendo] = useState<'pecas' | 'problemas'>('pecas');
	const abertos = dados.problemas?.filter((p) => p.situacao !== 'ok').length ?? 0;
	const [copiado, setCopiado] = useState(false);
	const grupos = dados.hardware?.grupos;
	const copiar = () =>
		navigator.clipboard
			.writeText((grupos ?? []).map((g) => `${g.nome}\n${g.itens.map(([k, v]) => `  ${k}: ${v}`).join('\n')}`).join('\n\n'))
			.then(() => setCopiado(true));
	return (
		<>
			<Cabecalho
				titulo="Dados do PC"
				texto="Peças, fabricantes e versões. Os números de série ficam de fora, para você poder compartilhar."
				chaves={['hardware', 'problemas']}
			>
				{grupos && (
					<button className="botao" onClick={() => void copiar()}>
						{copiado ? <Check size={16} /> : <Copy size={16} />}
						{copiado ? 'Copiado' : 'Copiar tudo'}
					</button>
				)}
			</Cabecalho>
			<Conteudo chave="hardware" dados={grupos} vazio="O Windows não informou as peças.">
				<div className="filtros" role="group" aria-label="O que mostrar">
					<button className="botao" aria-pressed={vendo === 'pecas'} onClick={() => setVendo('pecas')}>
						Peças
					</button>
					<button className="botao" aria-pressed={vendo === 'problemas'} onClick={() => setVendo('problemas')}>
						Problemas conhecidos{abertos ? ` (${abertos})` : ''}
					</button>
				</div>
				{vendo === 'problemas' && (
					<Conteudo chave="problemas" dados={dados.problemas} vazio="Nenhum problema conhecido para as peças deste PC.">
						<Problemas itens={dados.problemas ?? []} />
					</Conteudo>
				)}
				<div className="fichas" hidden={vendo !== 'pecas'}>
					{grupos?.map((g) => (
						<section key={g.nome}>
							<h2>{g.nome}</h2>
							<dl>
								{g.itens.map(([k, v]) => (
									<div key={k}>
										<dt>{k}</dt>
										<dd>{v}</dd>
									</div>
								))}
							</dl>
						</section>
					))}
				</div>
			</Conteudo>
		</>
	);
}
