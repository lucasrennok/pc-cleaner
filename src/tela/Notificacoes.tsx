import { Bell, Check, Mail, MailOpen, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Destino, Evento } from '../compartilhado/tipos.ts';
import { api } from './api.ts';
import { useLoja } from './loja.tsx';

const FILTROS = { todas: 'Todas', novas: 'Não lidas', lidas: 'Lidas' } as const;
const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** O sino no alto da janela. Nada some sozinho: cada notificação fica até a pessoa apagar. */
export function Notificacoes({ irPara }: { irPara(d: Destino): void }) {
	const { dados, analisar, trocar } = useLoja();
	const [aberto, setAberto] = useState(false);
	const [filtro, setFiltro] = useState<keyof typeof FILTROS>('todas');
	const caixa = useRef<HTMLDivElement>(null);
	const eventos = dados.eventos ?? [];
	const novas = eventos.filter((e) => !e.lida);

	useEffect(() => {
		const ler = () => void (document.hidden || analisar('eventos'));
		ler();
		const t = window.setInterval(ler, 10_000);
		document.addEventListener('visibilitychange', ler);
		return () => {
			clearInterval(t);
			document.removeEventListener('visibilitychange', ler);
		};
	}, [analisar]);
	useEffect(() => {
		if (!aberto) return;
		const fora = (e: MouseEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
		const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
		document.addEventListener('mousedown', fora);
		document.addEventListener('keydown', esc);
		return () => {
			document.removeEventListener('mousedown', fora);
			document.removeEventListener('keydown', esc);
		};
	}, [aberto]);

	const marcar = (ids: string[], lida: boolean) => void api.marcarEventos(ids, lida).then((e) => trocar('eventos', e));
	const apagar = (ids: string[]) => void api.apagarEventos(ids).then((e) => trocar('eventos', e));
	const abrir = (e: Evento) => {
		if (!e.lida) marcar([e.id], true);
		if (e.alvo === 'versao-nova') void api.abrirVersaoNova();
		if (!e.aba) return;
		setAberto(false);
		irPara({ aba: e.aba, alvo: e.alvo });
	};
	const lista = eventos.filter((e) => filtro === 'todas' || e.lida === (filtro === 'lidas'));

	return (
		<div className="topo" ref={caixa}>
			<button className="botao sino" aria-expanded={aberto} aria-haspopup="dialog" onClick={() => setAberto(!aberto)}>
				<Bell size={17} aria-hidden />
				Notificações
				{novas.length > 0 && (
					<span className="conta" aria-label={`${novas.length} não lidas`}>
						{novas.length > 99 ? '99+' : novas.length}
					</span>
				)}
			</button>
			{aberto && (
				<div className="painel-avisos" role="dialog" aria-label="Notificações">
					<div className="filtros">
						{(Object.entries(FILTROS) as [keyof typeof FILTROS, string][]).map(([k, nome]) => (
							<button key={k} className="botao" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
								{nome}
							</button>
						))}
						{novas.length > 0 && (
							<button
								className="icone"
								title="Marcar todas como lidas"
								aria-label="Marcar todas como lidas"
								onClick={() =>
									marcar(
										novas.map((e) => e.id),
										true,
									)
								}
							>
								<Check size={17} />
							</button>
						)}
						{filtro === 'lidas' && lista.length > 0 && (
							<button
								className="icone"
								title="Apagar todas as lidas"
								aria-label="Apagar todas as lidas"
								onClick={() => apagar(lista.map((e) => e.id))}
							>
								<Trash2 size={16} />
							</button>
						)}
					</div>
					{!lista.length && (
						<p className="fraco">{filtro === 'novas' ? 'Você já viu todas.' : 'Nenhuma notificação. A vigia e o app avisam por aqui.'}</p>
					)}
					<ul>
						{lista.slice(0, 200).map((e) => (
							<li key={e.id} className={e.lida ? 'lida' : ''}>
								<button className="corpo" onClick={() => abrir(e)}>
									<i className={`marca-aviso ${e.gravidade}`} aria-hidden />
									<span>
										<strong>{e.titulo}</strong>
										{e.detalhe && <small>{e.detalhe}</small>}
										<small className="fraco">{quando(e.quando)}</small>
									</span>
								</button>
								<button
									className="icone"
									title={e.lida ? 'Marcar como não lida' : 'Marcar como lida'}
									aria-label={`${e.lida ? 'Marcar como não lida' : 'Marcar como lida'}: ${e.titulo}`}
									onClick={() => marcar([e.id], !e.lida)}
								>
									{e.lida ? <Mail size={16} /> : <MailOpen size={16} />}
								</button>
								<button
									className="icone"
									title="Apagar notificação"
									aria-label={`Apagar notificação: ${e.titulo}`}
									onClick={() => apagar([e.id])}
								>
									<Trash2 size={16} />
								</button>
							</li>
						))}
					</ul>
				</div>
			)}
		</div>
	);
}
