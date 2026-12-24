import {
	Bluetooth,
	Camera,
	HardDrive,
	Headphones,
	Keyboard,
	Mouse,
	Pencil,
	Smartphone,
	Usb as IconeUsb,
	type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { tamanho } from '../../compartilhado/formato.ts';
import type { AnaliseUsb, AparelhoUsb, TipoUsb } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Campo, Conteudo, Dialogo, Etiqueta, Janela, PedirAdmin, Secao } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const TIPO: Record<TipoUsb, [string, LucideIcon]> = {
	armazenamento: ['Pendrive ou disco', HardDrive],
	teclado: ['Teclado', Keyboard],
	mouse: ['Mouse', Mouse],
	celular: ['Celular', Smartphone],
	camera: ['Câmera', Camera],
	audio: ['Som', Headphones],
	rede: ['Rede ou Bluetooth', Bluetooth],
	outro: ['Outro aparelho', IconeUsb],
};
const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function Usb() {
	const { dados, analisar, trocar, avisar, estado, salvarConfig } = useLoja();
	const [nomeando, setNomeando] = useState<{ a: AparelhoUsb; nome: string } | null>(null);
	const [permitindo, setPermitindo] = useState<AparelhoUsb | null>(null);
	const d = dados.usb;
	const c = estado.config;
	const vigiando = c.vigia && c.vigiar.usb;
	// Com a aba aberta, o que entra ou sai aparece sozinho.
	useEffect(() => {
		if (!d) return;
		const t = window.setInterval(() => document.hidden || void analisar('usb'), 5000);
		return () => clearInterval(t);
	}, [d === undefined, analisar]);
	const fazer = (acao: () => Promise<AnaliseUsb>) =>
		void acao().then(
			(r) => trocar('usb', r),
			(e: Error) => avisar({ tipo: 'erro', titulo: e.message, linhas: [] }),
		);
	const itens = d?.itens ?? [];
	const ligados = itens.filter((i) => i.ligado);
	const outros = itens.filter((i) => !i.ligado);
	const travadoSemAdmin = itens.some((i) => i.travado) && !d?.podeTravar;

	const linha = (a: AparelhoUsb) => {
		const [tipo, Icone] = TIPO[a.tipo];
		const desconhecido = a.situacao === 'recusado';
		return (
			<div key={a.id} className={`linha ${desconhecido && a.ligado ? 'estranho' : ''}`}>
				<Icone size={20} aria-hidden />
				<div className="linha-texto">
					<strong>{a.apelido || a.nome}</strong> {a.travado && <Etiqueta tom="atencao">Travado</Etiqueta>}{' '}
					{a.motivos.length > 0 && a.situacao !== 'confiavel' && <Etiqueta tom="perigo">Suspeito</Etiqueta>}{' '}
					{a.situacao === 'novo' && !a.motivos.length && <Etiqueta tom="calmo">Novo</Etiqueta>}{' '}
					{a.situacao === 'confiavel' && <Etiqueta tom="certo">Confiável</Etiqueta>}{' '}
					{desconhecido && <Etiqueta tom="perigo">Você não reconhece</Etiqueta>}
					<p>{[tipo, a.apelido && a.nome, a.fabricante, a.letras.join(' '), a.bytes ? tamanho(a.bytes) : ''].filter(Boolean).join(', ')}</p>
					{a.motivos.map((m) => (
						<p key={m} className="texto-perigo">
							{m}.
						</p>
					))}
					{!a.ligado && <p>Visto pela última vez em {quando(a.ultima)}</p>}
				</div>
				{a.situacao !== 'confiavel' && (
					<button className={a.travado ? 'botao principal' : 'botao'} onClick={() => setPermitindo(a)}>
						{a.travado ? 'Desbloquear' : 'Confiar'}
					</button>
				)}
				{!desconhecido && (
					<button className="botao" onClick={() => fazer(() => api.recusarUsb(a.id))}>
						Não reconheço
					</button>
				)}
				<button
					className="icone"
					title="Dar um nome"
					aria-label={`Dar um nome a ${a.apelido || a.nome}`}
					onClick={() => setNomeando({ a, nome: a.apelido })}
				>
					<Pencil size={16} />
				</button>
				{!a.ligado && !a.travado && (
					<button className="botao" onClick={() => fazer(() => api.esquecerUsb(a.id))}>
						Esquecer
					</button>
				)}
			</div>
		);
	};
	return (
		<>
			<Cabecalho
				titulo="USB e pendrives"
				texto="O que está ligado nas entradas do PC, o que já passou por elas e o que é novo."
				chaves={['usb']}
			/>
			{!vigiando && (
				<div className="nota">
					<p>Para ser avisado quando algo novo for ligado, a Vigia precisa estar ligada.</p>
					<button className="botao" onClick={() => void salvarConfig({ vigia: true, vigiar: { ...c.vigiar, usb: true } })}>
						Ligar a Vigia
					</button>
				</div>
			)}
			<PedirAdmin quando={travadoSemAdmin} texto="Há um pendrive travado. Para desbloquear, abra o app como administrador." />
			<Conteudo chave="usb" dados={d && [d]} vazio="">
				<Secao primeira titulo="Ligados agora" conta={ligados.length}>
					{!ligados.length && <p>Nada nas entradas USB. O teclado e a câmera do próprio notebook não contam.</p>}
					{ligados.map(linha)}
				</Secao>
				{outros.length > 0 && (
					<Secao titulo="Já passaram por aqui" conta={outros.length}>
						{outros.map(linha)}
					</Secao>
				)}
				{(d?.historico.length ?? 0) > 0 && (
					<Secao titulo="Histórico" conta={d!.historico.length}>
						<ul className="lista-confirmacao">
							{d!.historico.map((h, i) => (
								<li key={i}>
									<span>{h.nome}</span>
									<span className="fraco">{quando(h.quando)}</span>
								</li>
							))}
						</ul>
					</Secao>
				)}
			</Conteudo>
			<section className="campos">
				<Campo
					nome="Travar pendrive novo até eu permitir"
					texto={`Ele entra, mas os arquivos só aparecem depois que você desbloquear. ${d && !d.podeTravar ? 'Só funciona com o app aberto como administrador. Sem isso, o app só avisa.' : 'Ao fechar o app, tudo volta ao normal.'}`}
				>
					<input type="checkbox" checked={c.travarPendrive} onChange={(e) => void salvarConfig({ travarPendrive: e.target.checked })} />
				</Campo>
				<p className="fraco">
					Teclado e mouse nunca são travados, para você não ficar sem eles. Um teclado falso digita em segundos, então o melhor cuidado é
					não ligar o que você achou ou ganhou de quem não conhece.
				</p>
			</section>
			{permitindo && (
				<Dialogo
					titulo={`Confiar em ${permitindo.apelido || permitindo.nome}?`}
					confirmar={permitindo.travado ? 'Desbloquear e confiar' : 'Confiar'}
					perigoso={permitindo.motivos.length > 0}
					aoFechar={() => setPermitindo(null)}
					aoConfirmar={() => fazer(() => api.permitirUsb(permitindo.id))}
				>
					<p>Foi você que ligou, e você sabe de quem é?</p>
					{permitindo.motivos.map((m) => (
						<p key={m} className="texto-perigo">
							{m}.
						</p>
					))}
					{permitindo.tipo === 'armazenamento' && (
						<p>Confiar no pendrive não garante os arquivos. Um .exe ou atalho dentro dele ainda pode ser vírus.</p>
					)}
					{!permitindo.temSerie && (
						<p className="fraco">Ele não tem número próprio, então outro do mesmo modelo vai passar como se fosse ele.</p>
					)}
				</Dialogo>
			)}
			{nomeando && (
				<Janela titulo="Dar um nome" aoFechar={() => setNomeando(null)}>
					<form
						className="dialogo-corpo"
						onSubmit={(e: FormEvent) => {
							e.preventDefault();
							fazer(() => api.apelidarUsb(nomeando.a.id, nomeando.nome));
							setNomeando(null);
						}}
					>
						<label className="entrada">
							<span>Como você chama este aparelho</span>
							<input
								autoFocus
								maxLength={60}
								value={nomeando.nome}
								placeholder="Pendrive da faculdade"
								onChange={(e) => setNomeando({ ...nomeando, nome: e.target.value })}
							/>
						</label>
						<div className="acoes">
							<button type="button" className="botao" onClick={() => setNomeando(null)}>
								Cancelar
							</button>
							<button className="botao principal">Salvar</button>
						</div>
					</form>
				</Janela>
			)}
		</>
	);
}
