import { LogOut, Download, ChevronDown, Brush, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Destino, VersaoNova } from '../compartilhado/tipos.ts';
import { aoIr, api } from './api.ts';
import { Ameacas } from './abas/Ameacas.tsx';
import { Atualizacoes } from './abas/Atualizacoes.tsx';
import { Backups } from './abas/Backups.tsx';
import { Configuracoes } from './abas/Configuracoes.tsx';
import { Discos } from './abas/Discos.tsx';
import { Firewall } from './abas/Firewall.tsx';
import { Extensoes } from './abas/Extensoes.tsx';
import { Integridade } from './abas/Integridade.tsx';
import { Hardware } from './abas/Hardware.tsx';
import { Limpeza } from './abas/Limpeza.tsx';
import { Inicializacao, Registro } from './abas/Listas.tsx';
import { Erros } from './abas/Erros.tsx';
import { Seguranca } from './abas/Seguranca.tsx';
import { Notificacoes } from './Notificacoes.tsx';
import { Navegadores } from './abas/Navegadores.tsx';
import { Otimizacao } from './abas/Otimizacao.tsx';
import { Painel } from './abas/Painel.tsx';
import { Programas } from './abas/Programas.tsx';
import { Rede } from './abas/Rede.tsx';
import { Senhas } from './abas/Senhas.tsx';
import { Temperaturas } from './abas/Temperaturas.tsx';
import { Usb as TelaUsb } from './abas/Usb.tsx';
import { Vigia } from './abas/Vigia.tsx';
import { BoasVindas } from './BoasVindas.tsx';
import { BuscaGeral } from './BuscaGeral.tsx';
import { Contencao, FaixaAviso } from './componentes.tsx';
import { ABAS, PRIMEIRA, type Aba } from './abas.ts';
import { AbaAtual, useLoja, type Chave } from './loja.tsx';
import { CriarSenhaMestra } from './SenhaMestra.tsx';

const SECOES: [string | null, Aba[]][] = [
	[null, ['painel']],
	['Limpar', ['limpeza', 'programas', 'inicializacao', 'extensoes', 'arquivos', 'registro']],
	['Desempenho', ['otimizacao', 'temperaturas', 'hardware']],
	['Proteger', ['senhas', 'seguranca', 'ameacas', 'navegadores', 'usb', 'integridade', 'firewall', 'rede', 'atualizacoes', 'vigia']],
	[null, ['backups', 'configuracoes', 'erros']],
];

/** No modo simples, só o do dia a dia. As outras continuam na busca e nos avisos. */
const NO_SIMPLES: ReadonlySet<Aba> = new Set([
	'painel',
	'limpeza',
	'programas',
	'senhas',
	'seguranca',
	'ameacas',
	'backups',
	'configuracoes',
]);

const TELAS: Record<Exclude<Aba, 'painel'>, () => React.JSX.Element> = {
	limpeza: Limpeza,
	programas: Programas,
	inicializacao: Inicializacao,
	extensoes: Extensoes,
	arquivos: Discos,
	registro: Registro,
	seguranca: Seguranca,
	ameacas: Ameacas,
	navegadores: Navegadores,
	usb: TelaUsb,
	integridade: Integridade,
	firewall: Firewall,
	rede: Rede,
	atualizacoes: Atualizacoes,
	vigia: Vigia,
	otimizacao: Otimizacao,
	temperaturas: Temperaturas,
	hardware: Hardware,
	senhas: Senhas,
	backups: Backups,
	configuracoes: Configuracoes,
	erros: Erros,
};

/** O que analisar quando uma notificação leva a uma aba que ainda está vazia. */
const PRECISA: Partial<Record<Aba, Chave[]>> = {
	programas: ['programas'],
	inicializacao: ['inicializacao'],
	extensoes: ['extensoes'],
	otimizacao: ['otimizacao'],
	seguranca: ['privacidade', 'seguranca'],
	ameacas: ['ameacas', 'excecoes'],
	integridade: ['integridade'],
	navegadores: ['navegadores'],
	usb: ['usb'],
	firewall: ['firewall', 'bloqueados'],
	rede: ['rede', 'aparelhos'],
	atualizacoes: ['atualizacoes'],
	backups: ['backups'],
	hardware: ['hardware'],
};

/** Acha o item na aba, rola até ele e destaca por alguns segundos. Espera a análise terminar. */
function apontar(main: HTMLElement, alvo: string): () => void {
	const nome = alvo.toLowerCase();
	const limite = Date.now() + 90_000;
	const t = window.setInterval(() => {
		const achado = [...main.querySelectorAll('strong')].find((e) => e.textContent.toLowerCase().includes(nome));
		if (!achado && Date.now() < limite) return;
		clearInterval(t);
		const linha = achado?.closest('tr, .linha, section');
		if (!linha) return;
		// Uma lista recolhida abre para mostrar o item.
		const secao = achado?.closest('details');
		if (secao) secao.open = true;
		if (achado?.closest('[hidden]')) achado.closest('.grupo')?.querySelector<HTMLButtonElement>('.recolher-grupo')?.click();
		linha.scrollIntoView({ block: 'center' });
		linha.classList.add('apontado');
		window.setTimeout(() => linha.classList.remove('apontado'), 5000);
	}, 300);
	return () => clearInterval(t);
}

/** Quais partes do menu a pessoa deixou recolhidas. Vale também na próxima vez que o app abrir. */
function lerRecolhidas(): string[] {
	try {
		const v: unknown = JSON.parse(localStorage.getItem('menu-recolhido') ?? '[]');
		return Array.isArray(v) ? v.filter((t): t is string => SECOES.some(([titulo]) => titulo === t)) : [];
	} catch {
		return [];
	}
}

export function App() {
	const { estado, fecharAviso, cofre, dados, analisar, salvarConfig } = useLoja();
	const { modo, comecou, tema, destaque } = estado.config;
	const [buscando, setBuscando] = useState(false);
	useEffect(() => {
		const tecla = (e: KeyboardEvent) => {
			if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k' || document.querySelector('dialog[open]')) return;
			e.preventDefault();
			setBuscando(true);
		};
		window.addEventListener('keydown', tecla);
		return () => window.removeEventListener('keydown', tecla);
	}, []);
	const pararDeApontar = useRef(() => {});
	const [deixouParaDepois, setDeixouParaDepois] = useState(false);
	const [nova, setNova] = useState<VersaoNova | null>(null);
	useEffect(() => {
		// O processo principal decide quando perguntar ao GitHub; aqui só se lê o resultado.
		const ler = () => void api.versaoNova().then(setNova, () => {});
		ler();
		const t = window.setInterval(ler, 60_000);
		return () => clearInterval(t);
	}, []);
	const [aba, setAbaAtual] = useState<Aba>('painel');
	const setAba = (nova: Aba) => {
		setAbaAtual(nova);
		fecharAviso();
	};
	const [recolhidas, setRecolhidas] = useState(lerRecolhidas);
	const alternar = (titulo: string) => {
		const novas = recolhidas.includes(titulo) ? recolhidas.filter((t) => t !== titulo) : [...recolhidas, titulo];
		setRecolhidas(novas);
		try {
			localStorage.setItem('menu-recolhido', JSON.stringify(novas));
		} catch {
			// Sem onde guardar, vale até fechar o app.
		}
	};
	const principal = useRef<HTMLElement>(null);
	const irPara = ({ aba: destino, alvo }: Destino) => {
		setAba(destino);
		const falta = PRECISA[destino]?.filter((c) => !dados[c]) ?? [];
		if (falta.length) void analisar(...falta);
		pararDeApontar.current();
		if (alvo && principal.current) pararDeApontar.current = apontar(principal.current, alvo);
	};
	const irParaAtual = useRef(irPara);
	useEffect(() => {
		irParaAtual.current = irPara;
	});
	useEffect(() => {
		// A pessoa clicou em uma notificação do Windows, com a janela aberta ou fechada.
		const ir = () => void api.destino().then((d) => d && irParaAtual.current(d));
		ir();
		return aoIr(ir);
	}, []);
	useEffect(() => {
		document.documentElement.dataset.tema = tema;
		document.documentElement.dataset.destaque = destaque;
	}, [tema, destaque]);
	useEffect(() => void principal.current?.scrollTo(0, 0), [aba]);
	useEffect(() => void api.senhasNaTela('aba', aba === 'senhas'), [aba]);
	const Tela = aba === 'painel' ? null : TELAS[aba];
	return (
		<div className="janela">
			<nav className="lateral" aria-label="Abas">
				<p className="marca">
					<Brush size={20} aria-hidden />
					PC Cleaner
				</p>
				{nova && (
					<button className="versao-nova" onClick={() => void api.abrirVersaoNova()}>
						<Download size={18} aria-hidden />
						<span>
							Versão {nova.versao}
							<small>{nova.temInstalador ? 'Baixar o instalador' : 'Ver o que mudou'}</small>
						</span>
					</button>
				)}
				<button className="buscar" onClick={() => setBuscando(true)}>
					<Search size={17} aria-hidden />
					Buscar
					<kbd>Ctrl K</kbd>
				</button>
				{SECOES.map(([titulo, todas], i) => {
					// A aba aberta aparece sempre, para a pessoa não se perder.
					const abas = todas.filter((id) => modo === 'completo' || NO_SIMPLES.has(id) || id === aba);
					if (!abas.length) return null;
					const fechada = titulo !== null && recolhidas.includes(titulo);
					return (
						<div key={i} role="group" aria-label={titulo ?? undefined}>
							{titulo && (
								<button className="secao" aria-expanded={!fechada} onClick={() => alternar(titulo)}>
									{titulo}
									<ChevronDown size={15} aria-hidden />
								</button>
							)}
							{/* Recolhida, a seção ainda mostra a aba aberta, para a pessoa não se perder. */}
							{abas
								.filter((id) => !fechada || id === aba)
								.map((id) => {
									const [nome, Icone] = ABAS[id];
									return (
										<button key={id} aria-current={aba === id ? 'page' : undefined} onClick={() => setAba(id)}>
											<Icone size={18} aria-hidden />
											{nome}
										</button>
									);
								})}
						</div>
					);
				})}
				<button className="modo" onClick={() => void salvarConfig({ modo: modo === 'simples' ? 'completo' : 'simples' })}>
					<SlidersHorizontal size={18} aria-hidden />
					{modo === 'simples' ? 'Mostrar tudo' : 'Modo simples'}
				</button>
				<button className="sair" onClick={() => void api.sair()}>
					<LogOut size={18} aria-hidden />
					Sair do app
				</button>
				{estado.demonstracao && <p className="fraco demo">Demonstração, com dados inventados</p>}
			</nav>
			<div className="conteudo">
				<Notificacoes irPara={irPara} />
				<main ref={principal}>
					<FaixaAviso />
					<AbaAtual value={aba}>
						<Contencao key={aba}>{Tela ? <Tela /> : <Painel irPara={setAba} />}</Contencao>
					</AbaAtual>
				</main>
			</div>
			{buscando && <BuscaGeral irPara={(aba) => irPara({ aba: aba as Destino['aba'], alvo: '' })} aoFechar={() => setBuscando(false)} />}
			{cofre && !comecou && <BoasVindas aoTerminar={(sim) => (setDeixouParaDepois(true), sim && void analisar(...PRIMEIRA))} />}
			{comecou && cofre?.novo && !deixouParaDepois && <CriarSenhaMestra aoFechar={() => setDeixouParaDepois(true)} />}
		</div>
	);
}
