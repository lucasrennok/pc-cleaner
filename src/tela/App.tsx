import {
	AppWindow,
	Archive,
	TriangleAlert,
	LogOut,
	Bug,
	Download,
	Cpu,
	Gamepad2,
	KeyRound,
	Thermometer,
	ChevronDown,
	CircleArrowUp,
	Brush,
	Eye,
	FileCheck,
	Gauge,
	HardDrive,
	ListX,
	Power,
	Puzzle,
	Settings,
	ShieldCheck,
	BrickWallShield,
	Wifi,
	type LucideIcon,
} from 'lucide-react';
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
import { Otimizacao } from './abas/Otimizacao.tsx';
import { Painel } from './abas/Painel.tsx';
import { Programas } from './abas/Programas.tsx';
import { Rede } from './abas/Rede.tsx';
import { Senhas } from './abas/Senhas.tsx';
import { Temperaturas } from './abas/Temperaturas.tsx';
import { Vigia } from './abas/Vigia.tsx';
import { Contencao, FaixaAviso } from './componentes.tsx';
import { AbaAtual, useLoja, type Chave } from './loja.tsx';
import { CriarSenhaMestra } from './SenhaMestra.tsx';

const ABAS = {
	painel: ['Painel', Gauge],
	limpeza: ['Limpeza', Brush],
	programas: ['Programas', AppWindow],
	inicializacao: ['Inicialização', Power],
	extensoes: ['Extensões', Puzzle],
	arquivos: ['Discos', HardDrive],
	registro: ['Registro', ListX],
	otimizacao: ['Otimização', Gamepad2],
	temperaturas: ['Temperaturas', Thermometer],
	hardware: ['Dados do PC', Cpu],
	seguranca: ['Segurança', ShieldCheck],
	ameacas: ['Ameaças', Bug],
	integridade: ['Integridade', FileCheck],
	firewall: ['Firewall', BrickWallShield],
	rede: ['Rede', Wifi],
	atualizacoes: ['Atualizações', CircleArrowUp],
	vigia: ['Vigia', Eye],
	senhas: ['Senhas', KeyRound],
	backups: ['Backups', Archive],
	configuracoes: ['Configurações', Settings],
	erros: ['Erros', TriangleAlert],
} as const satisfies Record<string, readonly [string, LucideIcon]>;
export type Aba = keyof typeof ABAS;

const SECOES: [string | null, Aba[]][] = [
	[null, ['painel']],
	['Limpar', ['limpeza', 'programas', 'inicializacao', 'extensoes', 'arquivos', 'registro']],
	['Desempenho', ['otimizacao', 'temperaturas', 'hardware']],
	['Proteger', ['senhas', 'seguranca', 'ameacas', 'integridade', 'firewall', 'rede', 'atualizacoes', 'vigia']],
	[null, ['backups', 'configuracoes', 'erros']],
];

const TELAS: Record<Exclude<Aba, 'painel'>, () => React.JSX.Element> = {
	limpeza: Limpeza,
	programas: Programas,
	inicializacao: Inicializacao,
	extensoes: Extensoes,
	arquivos: Discos,
	registro: Registro,
	seguranca: Seguranca,
	ameacas: Ameacas,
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
	const { estado, fecharAviso, cofre, dados, analisar } = useLoja();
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
		document.documentElement.dataset.tema = estado.config.tema;
	}, [estado.config.tema]);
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
				{SECOES.map(([titulo, abas], i) => {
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
			{cofre?.novo && !deixouParaDepois && <CriarSenhaMestra aoFechar={() => setDeixouParaDepois(true)} />}
		</div>
	);
}
