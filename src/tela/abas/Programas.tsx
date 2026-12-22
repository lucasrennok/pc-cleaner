import { PackageX } from 'lucide-react';
import { useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import { api } from '../api.ts';
import {
	BarraSelecao,
	Busca,
	Cabecalho,
	Conteudo,
	dataCurta,
	Dialogo,
	Etiqueta,
	ListaConfirmacao,
	Marcador,
	useOrdem,
	useSelecao,
} from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

export function Programas() {
	const { dados, mudar, estado } = useLoja();
	const [busca, setBusca] = useState('');
	const [confirmando, setConfirmando] = useState<string[] | null>(null);
	const { mostrarProtegidos } = estado.config;
	const todos = dados.programas ?? [];
	const o = useOrdem(
		todos.filter(
			(p) => (mostrarProtegidos || p.risco !== 'protegido') && `${p.nome} ${p.empresa}`.toLowerCase().includes(busca.toLowerCase()),
		),
		{ nome: (p) => p.nome, tamanho: (p) => p.bytes || null, uso: (p) => p.ultimoUso, instalado: (p) => p.instaladoEm },
		['tamanho', -1],
	);
	const sel = useSelecao(todos.filter((p) => mostrarProtegidos || p.risco !== 'protegido').map((p) => p.id));
	const alvo = todos.filter((p) => confirmando?.includes(p.id));
	const escondidos = todos.length - todos.filter((p) => p.risco !== 'protegido').length;

	return (
		<>
			<Cabecalho titulo="Programas" texto="Abre o desinstalador de cada programa, um por vez." chaves={['programas']} />
			<Conteudo chave="programas" dados={dados.programas} vazio="Nenhum programa encontrado.">
				<div className="filtros">
					<Busca valor={busca} aoMudar={setBusca} rotulo="Buscar programa" />
					{!mostrarProtegidos && escondidos > 0 && (
						<span className="fraco">{plural(escondidos, 'item do sistema escondido', 'itens do sistema escondidos')}</span>
					)}
				</div>
				<table>
					<thead>
						<tr>
							<th className="col-marca">
								<span className="so-leitor">Marcar</span>
							</th>
							{o.th('nome', 'Programa')}
							{o.th('tamanho', 'Tamanho', true)}
							{o.th('uso', 'Último uso')}
							{o.th('instalado', 'Instalado em')}
							<th />
						</tr>
					</thead>
					<tbody>
						{o.lista.map((p) => (
							<tr key={p.id}>
								<td>
									<Marcador rotulo={p.nome} marcado={sel.tem(p.id)} aoMudar={() => sel.alternar(p.id)} />
								</td>
								<td>
									<strong>{p.nome}</strong> <span className="fraco">{p.versao}</span>
									<p>{p.empresa || (p.tipo === 'loja' ? 'Microsoft Store' : '')}</p>
									{p.motivo && (
										<Etiqueta tom={p.risco === 'protegido' ? 'perigo' : p.risco === 'atencao' ? 'atencao' : 'calmo'}>{p.motivo}</Etiqueta>
									)}
								</td>
								<td className="numero">{p.bytes ? tamanho(p.bytes) : <span className="fraco">Não informado</span>}</td>
								<td>{dataCurta(p.ultimoUso) || <span className="fraco">Sem registro</span>}</td>
								<td>{p.instaladoEm?.split('-').reverse().join('/') ?? <span className="fraco">Sem registro</span>}</td>
								<td className="direita">
									<button className="botao" onClick={() => setConfirmando([p.id])}>
										Desinstalar
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</Conteudo>
			<BarraSelecao
				texto={sel.ids.length ? plural(sel.ids.length, 'programa marcado', 'programas marcados') : null}
				acao="Desinstalar"
				icone={<PackageX size={16} />}
				aoLimpar={sel.limpar}
				aoAgir={() => setConfirmando(sel.ids)}
			/>
			{confirmando && (
				<Dialogo
					titulo={`Desinstalar ${plural(alvo.length, 'programa', 'programas')}?`}
					confirmar="Desinstalar"
					perigoso
					aoFechar={() => setConfirmando(null)}
					aoConfirmar={() =>
						void mudar(
							'Desinstalando. Siga a janela do programa.',
							() => api.desinstalar(confirmando),
							(r) => plural(r.feitos, 'programa desinstalado', 'programas desinstalados'),
							'programas',
							'discos',
							'backups',
						)
					}
				>
					<ListaConfirmacao itens={alvo.map((p) => ({ nome: p.nome, detalhe: p.versao }))} />
					<p>
						Um programa desinstalado não volta pelo backup: é preciso instalar de novo. O app guarda o nome e a versão de cada um para você
						lembrar.
					</p>
					{alvo.some((p) => p.risco === 'protegido') && (
						<p className="texto-perigo">
							Há itens do sistema na lista. Sem eles, outros programas ou peças do PC podem parar de funcionar.
						</p>
					)}
				</Dialogo>
			)}
		</>
	);
}
