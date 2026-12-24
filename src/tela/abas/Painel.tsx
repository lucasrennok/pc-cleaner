import { FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { plural, tamanho } from '../../compartilhado/formato.ts';
import type { Disco } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho } from '../componentes.tsx';
import { useLoja, type Chave } from '../loja.tsx';
import { PRIMEIRA, type Aba } from '../abas.ts';
import { proximasAcoes, type ProximaAcao } from '../../compartilhado/proximas.ts';

const TUDO: Chave[] = [
	'limpeza',
	'programas',
	'inicializacao',
	'extensoes',
	'registro',
	'privacidade',
	'seguranca',
	'ameacas',
	'excecoes',
	'firewall',
	'bloqueados',
	'rede',
	'atualizacoes',
	'navegadores',
	'usb',
	'arquivos',
];

function ReguaDisco({ disco, limpavel, guardado }: { disco: Disco; limpavel: number; guardado: number }) {
	const usado = disco.total - disco.livre;
	const pct = (v: number) => `${(Math.min(v, usado) / disco.total) * 100}%`;
	const apertado = disco.livre / disco.total < 0.1;
	return (
		<section className="regua">
			<div className="regua-topo">
				<h2>
					{disco.letra} <span className="fraco">{disco.nome}</span>
				</h2>
				<p className={apertado ? 'texto-atencao' : ''}>
					{tamanho(disco.livre)} livres de {tamanho(disco.total)}
				</p>
			</div>
			<div
				className="regua-barra"
				role="img"
				aria-label={`${tamanho(usado)} usados, ${tamanho(limpavel)} podem ser limpos, ${tamanho(guardado)} em backups`}
			>
				<span className="usado" style={{ width: `calc(${pct(usado - limpavel - guardado)})` }} />
				<span className="guardado" style={{ width: pct(guardado) }} />
				<span className="limpavel" style={{ width: pct(limpavel) }} />
			</div>
		</section>
	);
}

export function Painel({ irPara }: { irPara(aba: Aba): void }) {
	const { estado, dados, analisar, avisar, lendo, progresso, cofre, salvarConfig } = useLoja();
	useEffect(() => void analisar('discos', 'backups'), [analisar]);

	const seguros = dados.limpeza?.filter((i) => i.risco === 'seguro') ?? [];
	const limpavelEm = (letra: string) =>
		seguros.filter((i) => i.caminhos[0]?.toUpperCase().startsWith(letra)).reduce((s, i) => s + i.bytes, 0);
	const guardadoEm = (letra: string) => dados.backups?.reduce((s, b) => s + (b.porDisco[letra] ?? 0), 0) ?? 0;
	const semUso = dados.programas?.filter((p) => p.motivo.startsWith('Sem uso')).length;
	const alertas = (dados.seguranca?.filter((s) => s.situacao === 'atencao').length ?? 0) + (dados.privacidade?.itens.length ?? 0);

	const linhas: { aba: Aba; chave: Chave; nome: string; resumo: string | undefined }[] = [
		{
			aba: 'limpeza',
			chave: 'limpeza',
			nome: 'Limpeza',
			resumo: dados.limpeza && `${tamanho(seguros.reduce((s, i) => s + i.bytes, 0))} em caches e temporários`,
		},
		{
			aba: 'programas',
			chave: 'programas',
			nome: 'Programas',
			resumo: dados.programas && `${plural(dados.programas.length, 'instalado', 'instalados')}, ${semUso} sem uso há muito tempo`,
		},
		{
			aba: 'inicializacao',
			chave: 'inicializacao',
			nome: 'Inicialização',
			resumo: dados.inicializacao && `${plural(dados.inicializacao.length, 'programa abre', 'programas abrem')} com o Windows`,
		},
		{
			aba: 'extensoes',
			chave: 'extensoes',
			nome: 'Extensões do VS Code',
			resumo:
				dados.extensoes &&
				`${plural(dados.extensoes.length, 'instalada', 'instaladas')}, ${dados.extensoes.filter((e) => e.sugestao === 'remover').length} para remover`,
		},
		{
			aba: 'registro',
			chave: 'registro',
			nome: 'Registro',
			resumo: dados.registro && plural(dados.registro.length, 'entrada quebrada', 'entradas quebradas'),
		},
		{
			aba: 'seguranca',
			chave: 'seguranca',
			nome: 'Segurança',
			resumo: dados.seguranca && (alertas ? plural(alertas, 'ponto de atenção', 'pontos de atenção') : 'Tudo certo no que foi verificado'),
		},
		{
			aba: 'arquivos',
			chave: 'arquivos',
			nome: 'Discos e arquivos grandes',
			resumo:
				dados.arquivos &&
				plural(
					dados.arquivos.reduce((s, d) => s + d.arquivos.length, 0),
					'arquivo grande',
					'arquivos grandes',
				),
		},
	];

	const vigia = estado.config.vigia;
	const importantes = dados.atualizacoes?.itens.filter((i) => i.importante).length;
	const observadas = dados.firewall?.regras.filter((r) => r.motivos.length).length;
	linhas.push(
		{
			aba: 'ameacas',
			chave: 'ameacas',
			nome: 'Ameaças',
			resumo:
				dados.ameacas &&
				(dados.ameacas.itens.length
					? plural(dados.ameacas.itens.length, 'arquivo para conferir', 'arquivos para conferir')
					: 'Nenhum sinal suspeito'),
		},
		{
			aba: 'firewall',
			chave: 'firewall',
			nome: 'Firewall',
			resumo: dados.firewall && (observadas ? plural(observadas, 'regra para conferir', 'regras para conferir') : 'Nada para conferir'),
		},
		{
			aba: 'rede',
			chave: 'rede',
			nome: 'Rede',
			resumo: dados.rede && (dados.rede.ataque ? `Possível ataque: ${dados.rede.ataque.motivo}` : dados.rede.medidas.at(-1)?.texto),
		},
		{
			aba: 'atualizacoes',
			chave: 'atualizacoes',
			nome: 'Atualizações',
			resumo: dados.atualizacoes && (importantes ? plural(importantes, 'importante', 'importantes') : 'Nenhuma importante'),
		},
		{
			aba: 'navegadores',
			chave: 'navegadores',
			nome: 'Extensões dos navegadores',
			resumo: dados.navegadores && plural(dados.navegadores.itens.length, 'extensão', 'extensões'),
		},
		{
			aba: 'usb',
			chave: 'usb',
			nome: 'USB e pendrives',
			resumo: dados.usb && plural(dados.usb.itens.filter((i) => i.ligado).length, 'aparelho ligado', 'aparelhos ligados'),
		},
		{ aba: 'vigia', chave: 'eventos', nome: 'Vigia', resumo: vigia ? 'Ligada, ao lado do relógio' : 'Desligada' },
	);

	const [todasAsAcoes, setTodasAsAcoes] = useState(false);
	const ocupado = PRIMEIRA.some((c) => c !== 'discos' && c !== 'backups' && lendo.has(c));
	const acoes = proximasAcoes({ ...dados, cofre, vigia });
	const agir = (a: ProximaAcao) => {
		if (a.faz === 'analisar') void analisar(...PRIMEIRA);
		else if (a.faz === 'vigia') void salvarConfig({ vigia: true });
		else irPara(a.faz.aba as Aba);
	};

	const gerar = async () => {
		try {
			const arquivo = await api.gerarRelatorio();
			avisar({ tipo: 'certo', titulo: 'Relatório salvo', linhas: [arquivo] });
			await api.abrirPasta('relatorios');
		} catch (e) {
			avisar({ tipo: 'erro', titulo: (e as Error).message, linhas: [] });
		}
	};

	return (
		<>
			<Cabecalho titulo="Painel" texto="Veja o que ocupa espaço e escolha o que sai. A análise só lê." chaves={TUDO} rotulo="Analisar tudo">
				<button className="botao" onClick={() => void gerar()}>
					<FileText size={16} />
					Gerar relatório
				</button>
			</Cabecalho>
			<section className="proximas" aria-labelledby="agora">
				<h2 id="agora">O que faço agora?</h2>
				{ocupado && <p className="fraco">Analisando. {progresso}</p>}
				{!acoes.length && <p>Nada pendente no que foi analisado. Pode fechar o app tranquilo.</p>}
				<ol>
					{acoes.slice(0, todasAsAcoes ? 99 : 3).map((a) => (
						<li key={a.id} className={a.urgente ? 'urgente' : ''}>
							<span>
								<strong>{a.titulo}</strong>
								<p>{a.porque}</p>
							</span>
							<button
								className={a === acoes[0] ? 'botao principal' : 'botao'}
								disabled={a.faz === 'analisar' && ocupado}
								onClick={() => agir(a)}
							>
								{a.botao}
							</button>
						</li>
					))}
				</ol>
				{acoes.length > 3 && (
					<button className="ligacao" onClick={() => setTodasAsAcoes(!todasAsAcoes)}>
						{todasAsAcoes ? 'Mostrar só as 3 primeiras' : `Mais ${acoes.length - 3}`}
					</button>
				)}
			</section>
			{dados.discos?.map((d) => (
				<ReguaDisco key={d.letra} disco={d} limpavel={limpavelEm(d.letra)} guardado={guardadoEm(d.letra)} />
			))}
			<p className="legenda">
				<i className="usado" />
				Usado
				<i className="limpavel" />
				Pode ser limpo
				<i className="guardado" />
				Guardado em backups
			</p>
			{estado.config.modo === 'completo' && (
				<table className="resumo">
					<tbody>
						{linhas.map((l) => (
							<tr key={l.aba}>
								<th scope="row">
									<button className="ligacao" onClick={() => irPara(l.aba)}>
										{l.nome}
									</button>
								</th>
								<td className={l.resumo ? '' : 'fraco'}>
									{lendo.has(l.chave) ? <span className="caminho">Analisando {progresso}</span> : (l.resumo ?? 'Ainda não analisado')}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</>
	);
}
