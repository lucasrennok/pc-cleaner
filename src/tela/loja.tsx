import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
	AnaliseAmeacas,
	AnaliseAparelhos,
	AnaliseIntegridade,
	AnaliseNavegadores,
	AnaliseUsb,
	AnalisePrivacidade,
	AnaliseAtualizacoes,
	AnaliseDisco,
	AnaliseDrivers,
	AnaliseFirewall,
	AnaliseOtimizacao,
	AnaliseRede,
	Backup,
	Bloqueado,
	Config,
	Disco,
	EscolhaDePlaca,
	Estado,
	EstadoCofre,
	Evento,
	Excecao,
	Extensao,
	FichaHardware,
	Guia,
	IdentidadeOrigem,
	ItemInicializacao,
	ItemLimpeza,
	ItemRegistro,
	ItemSeguranca,
	Problema,
	Programa,
	Resultado,
} from '../compartilhado/tipos.ts';
import { aoMudarConfig, aoProgredir, api } from './api.ts';

// Guarda o que cada aba analisou, para trocar de aba não perder nada.

export interface Dados {
	discos: Disco[];
	limpeza: ItemLimpeza[];
	guias: Guia[];
	extensoes: Extensao[];
	programas: Programa[];
	inicializacao: ItemInicializacao[];
	registro: ItemRegistro[];
	seguranca: ItemSeguranca[];
	arquivos: AnaliseDisco[];
	ameacas: AnaliseAmeacas;
	firewall: AnaliseFirewall;
	rede: AnaliseRede;
	atualizacoes: AnaliseAtualizacoes;
	otimizacao: AnaliseOtimizacao;
	drivers: AnaliseDrivers;
	hardware: FichaHardware;
	eventos: Evento[];
	privacidade: AnalisePrivacidade;
	excecoes: Excecao[];
	bloqueados: Bloqueado[];
	aparelhos: AnaliseAparelhos;
	integridade: AnaliseIntegridade;
	placas: EscolhaDePlaca;
	origens: IdentidadeOrigem[];
	problemas: Problema[];
	backups: Backup[];
	navegadores: AnaliseNavegadores;
	usb: AnaliseUsb;
}
export type Chave = keyof Dados;

const BUSCAR: { [K in Chave]: () => Promise<Dados[K]> } = {
	discos: () => api.discos(),
	limpeza: () => api.analisarLimpeza(),
	guias: () => api.analisarGuias(),
	extensoes: () => api.analisarExtensoes(),
	programas: () => api.analisarProgramas(),
	inicializacao: () => api.analisarInicializacao(),
	registro: () => api.analisarRegistro(),
	seguranca: () => api.analisarSeguranca(),
	arquivos: () => api.analisarDiscos(),
	ameacas: () => api.analisarAmeacas(),
	firewall: () => api.analisarFirewall(),
	rede: () => api.analisarRede(),
	atualizacoes: () => api.analisarAtualizacoes(),
	otimizacao: () => api.analisarOtimizacao(),
	drivers: () => api.analisarDrivers(),
	hardware: () => api.analisarHardware(),
	eventos: () => api.eventos(),
	privacidade: () => api.analisarPrivacidade(),
	excecoes: () => api.excecoes(),
	bloqueados: () => api.bloqueados(),
	origens: () => api.identificarOrigens(),
	aparelhos: () => api.analisarAparelhos(),
	integridade: () => api.analisarIntegridade(),
	placas: () => api.analisarPlacas(),
	problemas: () => api.analisarProblemas(),
	backups: () => api.backups(),
	navegadores: () => api.analisarNavegadores(),
	usb: () => api.analisarUsb(),
};

export interface Aviso {
	tipo: 'certo' | 'erro';
	titulo: string;
	linhas: string[];
}

interface LojaGeral {
	estado: Estado;
	dados: Partial<Dados>;
	lendo: ReadonlySet<Chave>;
	progresso: string;
	/** Mudanças em andamento, pela aba onde começaram. Uma aba não trava as outras. */
	emCurso: ReadonlyMap<string, string>;
	/** Aumenta a cada mudança feita, para as listas se desmarcarem. */
	mudancas: number;
	aviso: Aviso | null;
	fecharAviso(): void;
	avisar(a: Aviso): void;
	analisar(...chaves: Chave[]): Promise<void>;
	/** Faz uma mudança no PC, mostra o resultado e atualiza as listas afetadas. */
	mudarEm(aba: string, ...args: Parameters<Loja['mudar']>): Promise<void>;
	trocar<K extends Chave>(chave: K, valor: Dados[K] | ((antes: Dados[K]) => Dados[K])): void;
	salvarConfig(c: Partial<Config>): Promise<void>;
	restaurarConfig(): Promise<void>;
	/** Situação da senha mestra, usada pelas abas Senhas e Temperaturas. */
	cofre: EstadoCofre | null;
	mudarCofre(e: EstadoCofre): void;
}

interface Loja extends LojaGeral {
	/** Nome da mudança em andamento nesta aba, ou null. */
	mudando: string | null;
	mudar(titulo: string, fazer: () => Promise<Resultado>, descrever: (r: Resultado) => string, ...atualizar: Chave[]): Promise<void>;
}

const Contexto = createContext<LojaGeral | null>(null);
export const AbaAtual = createContext('');
export function useLoja(): Loja {
	const geral = useContext(Contexto)!;
	const aba = useContext(AbaAtual);
	return useMemo(
		() => ({ ...geral, mudando: geral.emCurso.get(aba) ?? null, mudar: (...args) => geral.mudarEm(aba, ...args) }),
		[geral, aba],
	);
}

const texto = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

export function ProvedorLoja({ inicial, children }: { inicial: Estado; children: ReactNode }) {
	const [estado, setEstado] = useState(inicial);
	const [dados, setDados] = useState<Partial<Dados>>({});
	const [lendo, setLendo] = useState<ReadonlySet<Chave>>(new Set());
	const [progresso, setProgresso] = useState('');
	const [emCurso, setEmCurso] = useState<ReadonlyMap<string, string>>(new Map());
	const [mudancas, setMudancas] = useState(0);
	const [aviso, setAviso] = useState<Aviso | null>(null);
	const [cofre, setCofre] = useState<EstadoCofre | null>(null);
	const emLeitura = useRef(new Set<Chave>());
	const reler = useRef(new Set<Chave>());

	useEffect(() => aoProgredir((p) => setProgresso(p.texto)), []);
	useEffect(() => aoMudarConfig(() => void api.estado().then(setEstado)), []);
	// Um botão que falha sem ninguém tratar pareceria quebrado: a pessoa clica e nada acontece.
	useEffect(() => {
		const falhou = (e: PromiseRejectionEvent) => {
			e.preventDefault();
			setAviso({ tipo: 'erro', titulo: 'Não deu certo', linhas: [texto(e.reason)] });
		};
		window.addEventListener('unhandledrejection', falhou);
		return () => window.removeEventListener('unhandledrejection', falhou);
	}, []);
	// O cofre tranca sozinho no processo principal; aqui a tela acompanha.
	useEffect(() => {
		const ler = () => void api.estadoCofre().then(setCofre, () => {});
		ler();
		const t = window.setInterval(ler, 5000);
		return () => clearInterval(t);
	}, []);

	const analisar = useCallback(async (...chaves: Chave[]) => {
		// Uma leitura por vez: todas usam o mesmo disco.
		for (const chave of chaves) {
			if (emLeitura.current.has(chave)) continue;
			emLeitura.current.add(chave);
			setLendo(new Set(emLeitura.current));
			try {
				do {
					reler.current.delete(chave);
					const valor = await BUSCAR[chave]();
					setDados((d) => ({ ...d, [chave]: valor }));
				} while (reler.current.has(chave));
			} catch (erro) {
				setAviso({
					tipo: 'erro',
					titulo: 'A análise não terminou',
					linhas: [texto(erro), 'Os detalhes estão na aba Erros.'],
				});
			} finally {
				emLeitura.current.delete(chave);
				setLendo(new Set(emLeitura.current));
				setProgresso('');
			}
		}
	}, []);

	const mudarEm = useCallback<LojaGeral['mudarEm']>(
		async (aba, titulo, fazer, descrever, ...atualizar) => {
			setEmCurso((m) => new Map(m).set(aba, titulo));
			setAviso(null);
			try {
				const r = await fazer();
				setMudancas((n) => n + 1);
				setAviso({ tipo: r.feitos ? 'certo' : 'erro', titulo: r.feitos ? descrever(r) : 'Nada foi mudado', linhas: r.avisos });
			} catch (erro) {
				setAviso({ tipo: 'erro', titulo: 'Nada foi mudado', linhas: [texto(erro)] });
			} finally {
				setEmCurso((m) => {
					const n = new Map(m);
					n.delete(aba);
					return n;
				});
				setProgresso('');
			}
			// Uma leitura que começou antes da mudança mostraria a lista antiga, então ela é refeita.
			for (const c of atualizar) if (emLeitura.current.has(c)) reler.current.add(c);
			await analisar(...atualizar);
		},
		[analisar],
	);

	const guardarConfig = useCallback(async (salvar: () => Promise<Config>) => {
		try {
			const config = await salvar();
			setEstado((e) => ({ ...e, config }));
		} catch (erro) {
			setAviso({ tipo: 'erro', titulo: 'A configuração não foi salva', linhas: [texto(erro)] });
		}
	}, []);

	const trocar = useCallback(<K extends Chave>(chave: K, v: Dados[K] | ((antes: Dados[K]) => Dados[K])) => {
		setDados((d) => {
			if (typeof v !== 'function') return { ...d, [chave]: v };
			const antes = d[chave];
			return antes === undefined ? d : { ...d, [chave]: v(antes) };
		});
	}, []);

	const valor = useMemo<LojaGeral>(
		() => ({
			estado,
			dados,
			lendo,
			progresso,
			emCurso,
			mudancas,
			aviso,
			analisar,
			mudarEm,
			trocar,
			fecharAviso: () => setAviso(null),
			avisar: setAviso,
			salvarConfig: (c) => guardarConfig(() => api.salvarConfig(c)),
			restaurarConfig: () => guardarConfig(() => api.restaurarConfig()),
			cofre,
			mudarCofre: setCofre,
		}),
		[estado, dados, lendo, progresso, emCurso, mudancas, aviso, analisar, mudarEm, trocar, guardarConfig, cofre],
	);

	return <Contexto value={valor}>{children}</Contexto>;
}
