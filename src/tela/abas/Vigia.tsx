import { Pause, Play, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Config, EstadoVigia, Ritmo, TarefaVigia } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Campo } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const RITMOS: Record<Ritmo, [string, string]> = {
	economico: ['Econômico', 'Programas a cada hora, rede a cada 30 minutos, ataques a cada 15.'],
	normal: ['Normal', 'Programas a cada 20 minutos, rede a cada 10, ataques a cada 3.'],
	continuo: ['Contínuo', 'Programas a cada 5 minutos, rede a cada 2, ataques a cada 20 segundos. Gasta mais.'],
};

const TAREFAS: Record<TarefaVigia, [string, string]> = {
	arquivos: ['Programas baixados', 'Confere cada programa que chega em Downloads. Quase não gasta, porque o Windows avisa.'],
	programas: ['Programas e serviços novos', 'Avisa quando algo é instalado ou passa a abrir com o Windows.'],
	defesas: [
		'Mudanças nas defesas',
		'Firewall ou antivírus desligado, DNS fixo, arquivo hosts, proxy, administrador novo e programa que passa a aceitar conexões de fora.',
	],
	usb: [
		'Aparelhos novos no USB',
		'Avisa na hora quando entra um pendrive, teclado ou outro aparelho que você ainda não marcou como confiável.',
	],
	navegadores: ['Extensões do navegador', 'Avisa quando aparece uma extensão nova no Chrome, Edge, Opera, Brave, Vivaldi ou Firefox.'],
	rede: ['Estabilidade da internet', 'Avisa quando cai ou oscila, e de quem é o problema.'],
	trafego: ['Sinais de ataque', 'Olha o tráfego e as conexões procurando enxurradas.'],
	espioes: [
		'Espiões e controle remoto',
		'Programa que usa a câmera ou o microfone pela primeira vez, controle remoto, mineração e o que se prende ao teclado.',
	],
	integridade: [
		'Arquivos do sistema',
		'Uma vez por dia, compara com a última verificação da aba Integridade. Começa depois da sua primeira verificação lá.',
	],
	aparelhos: [
		'Aparelhos novos na rede',
		'Avisa quando aparece alguém que nunca tinha entrado. Começa depois da sua primeira procura, na aba Rede.',
	],
	vazamentos: [
		'Vazamentos de dados',
		'Uma vez por semana, confere os e-mails da aba Senhas. As senhas só são conferidas se estiverem abertas.',
	],
	discos: [
		'Saúde dos discos',
		'Uma vez por dia, avisa se um SSD ou HD disser que está gasto ou falhando. Como administrador, o app consegue ler mais.',
	],
	atualizacoes: [
		'Atualizações do Windows e dos programas',
		'Uma vez por dia, ou a cada 12 horas no ritmo contínuo. A versão do próprio PC Cleaner é em Configurações.',
	],
};

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export function Vigia() {
	const { estado, salvarConfig, analisar } = useLoja();
	const c = estado.config;
	const [v, setV] = useState<EstadoVigia | null>(null);
	const [verificando, setVerificando] = useState(false);
	const mudar = (m: Partial<Config>) => void salvarConfig(m);
	const ativos = [...(c.vigia ? ['vigia'] : []), ...(c.detectarJogos ? ['reconhecer jogos'] : [])];

	useEffect(() => {
		const ler = () => {
			void api.estadoVigia().then(setV);
			void analisar('eventos');
		};
		ler();
		const t = window.setInterval(ler, 15_000);
		return () => clearInterval(t);
	}, [analisar, c.vigia]);

	const agora = async () => {
		setVerificando(true);
		await api.verificarAgora().catch(() => {});
		setVerificando(false);
		void api.estadoVigia().then(setV);
		void analisar('eventos');
	};

	return (
		<>
			<Cabecalho titulo="Vigia" texto="Fica ao lado do relógio, verifica de tempos em tempos e avisa. Desligada, não gasta nada.">
				{c.vigia && (
					<>
						<button className="botao" onClick={() => void api.pausarVigia(v?.pausadaAte ? 0 : 60).then(setV)}>
							{v?.pausadaAte ? <Play size={16} /> : <Pause size={16} />}
							{v?.pausadaAte ? 'Retomar' : 'Pausar por 1 hora'}
						</button>
						<button className="botao" disabled={verificando} onClick={() => void agora()}>
							<RefreshCw size={16} className={verificando ? 'gira' : ''} />
							{verificando ? 'Verificando' : 'Verificar agora'}
						</button>
					</>
				)}
				<button className={c.vigia ? 'botao' : 'botao principal'} onClick={() => mudar({ vigia: !c.vigia })}>
					{c.vigia ? 'Desligar vigia' : 'Ligar vigia'}
				</button>
			</Cabecalho>
			<div className="nota">
				<p>
					{ativos.length
						? `Em segundo plano agora: ${ativos.join(', ')}.`
						: c.ficarNaBandeja
							? 'O app fica ao lado do relógio, mas sem fazer nada. Quase não gasta.'
							: 'Nada roda em segundo plano. Ao fechar a janela, o app fecha.'}
				</p>
				{(ativos.length > 0 || c.ficarNaBandeja) && (
					<button
						className="botao"
						onClick={() =>
							mudar({ vigia: false, detectarJogos: false, modoJogoSozinho: false, ficarNaBandeja: false, iniciarComWindows: false })
						}
					>
						Desligar tudo em segundo plano
					</button>
				)}
			</div>
			{c.vigia && (
				<p>
					{v?.pausadaAte ? `Pausada até ${quando(v.pausadaAte)}.` : 'Ligada.'} Ao fechar a janela, o app continua ao lado do relógio. Para
					sair de vez, clique com o botão direito no ícone.
				</p>
			)}
			<section className="campos">
				<h2 className="solto">O que vigiar</h2>
				{(Object.entries(TAREFAS) as [TarefaVigia, [string, string]][]).map(([id, [nome, texto]]) => (
					<Campo key={id} nome={nome} texto={`${texto}${v?.ultima[id] ? ` Última: ${quando(v.ultima[id])}.` : ''}`}>
						<input type="checkbox" checked={c.vigiar[id]} onChange={(e) => mudar({ vigiar: { ...c.vigiar, [id]: e.target.checked } })} />
					</Campo>
				))}
				<h2>Como vigiar</h2>
				<Campo nome="Ritmo" texto={RITMOS[c.ritmo][1]}>
					<select value={c.ritmo} onChange={(e) => mudar({ ritmo: e.target.value as Ritmo })}>
						{Object.entries(RITMOS).map(([r, [nome]]) => (
							<option key={r} value={r}>
								{nome}
							</option>
						))}
					</select>
				</Campo>
				<Campo nome="Mostrar notificações" texto="Desligado, os avisos ficam só no sino, no alto da janela.">
					<input type="checkbox" checked={c.notificar} onChange={(e) => mudar({ notificar: e.target.checked })} />
				</Campo>
				<Campo
					nome="Bloquear ataques sozinho"
					texto="Barra por 1 hora os endereços de um ataque. Só funciona com o app aberto como administrador, e pode barrar alguém inocente. Quem for barrado aparece na aba Firewall, e dá para liberar."
				>
					<input type="checkbox" checked={c.bloquearAtaques} onChange={(e) => mudar({ bloquearAtaques: e.target.checked })} />
				</Campo>
			</section>

			<p className="fraco solto-acima">Tudo o que a vigia encontra fica em Notificações, no alto da janela.</p>
		</>
	);
}
