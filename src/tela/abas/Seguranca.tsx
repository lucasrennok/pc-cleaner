import { Camera, Mic } from 'lucide-react';
import type { Espiao, UsoDeSensor } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Conteudo, Etiqueta, TabelaVerificacoes, useOrdem } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

const TIPO: Record<Espiao['tipo'], string> = {
	controle: 'Controle remoto',
	vigilancia: 'Vigilância',
	mineracao: 'Mineração',
	teclado: 'Vê o teclado',
	senha: 'Vê a senha do Windows',
};
const quando = (u: UsoDeSensor) => (u.ultimo ? new Date(u.ultimo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

function Sensores({ usos }: { usos: UsoDeSensor[] }) {
	const o = useOrdem(
		usos,
		{ programa: (u) => u.programa, sensor: (u) => u.sensor, ultimo: (u) => (u.emUso ? Number.MAX_SAFE_INTEGER : u.ultimo) },
		['ultimo', -1],
	);
	if (!usos.length) return <p className="fraco">Nenhum programa usou a câmera ou o microfone.</p>;
	return (
		<table>
			<thead>
				<tr>
					{o.th('programa', 'Programa')}
					{o.th('sensor', 'O que usou')}
					{o.th('ultimo', 'Último uso')}
				</tr>
			</thead>
			<tbody>
				{o.lista.map((u) => (
					<tr key={u.sensor + u.programa + u.caminho}>
						<td>
							<strong>{u.programa}</strong>
							<p className="caminho">{u.caminho || 'App da loja'}</p>
						</td>
						<td className="com-icone">
							{u.sensor === 'camera' ? <Camera size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
							{u.sensor === 'camera' ? 'Câmera' : 'Microfone'}
						</td>
						<td>{u.emUso ? <Etiqueta tom="perigo">Usando agora</Etiqueta> : quando(u)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

export function Seguranca() {
	const { dados } = useLoja();
	const p = dados.privacidade;
	return (
		<>
			<Cabecalho
				titulo="Segurança"
				texto="Quem pode estar vendo, ouvindo ou controlando o PC, e se as defesas do Windows estão ligadas. A análise só lê."
				chaves={['privacidade', 'seguranca']}
			/>
			<Conteudo chave="privacidade" dados={p && [p]} vazio="">
				<h2>Espiões, controle remoto e mineração</h2>
				{p?.itens.length === 0 && (
					<p>
						Nenhum programa conhecido de vigilância, controle remoto ou mineração, e nada estranho preso ao teclado ou à senha do Windows.
					</p>
				)}
				{p?.itens.map((i) => (
					<div key={i.id} className="linha">
						<div className="linha-texto">
							<strong>{i.nome}</strong> <Etiqueta tom={i.nivel}>{TIPO[i.tipo]}</Etiqueta>
							<p>{i.texto}</p>
							{i.caminho && <p className="caminho">{i.caminho}</p>}
						</div>
						<span className={i.aberto ? '' : 'fraco'}>{i.aberto ? 'Ativo agora' : 'Instalado'}</span>
					</div>
				))}
				<p className="fraco solto-acima">
					Para tirar um programa, use a aba Programas. Contra keylogger, copie as senhas da aba Senhas em vez de digitar: quem registra
					teclas não vê o que foi colado. Um espião novo e bem feito pode não aparecer aqui, então mantenha o antivírus ligado.
				</p>

				<div className="filtros solto">
					<h2>Câmera e microfone</h2>
					<button className="botao" onClick={() => void api.abrirPrivacidade('camera')}>
						Permissões da câmera
					</button>
					<button className="botao" onClick={() => void api.abrirPrivacidade('microfone')}>
						Permissões do microfone
					</button>
				</div>
				<Sensores usos={p?.usos ?? []} />
			</Conteudo>
			{p && (
				<>
					<h2 className="solto">Defesas do Windows</h2>
					<Conteudo chave="seguranca" dados={dados.seguranca} vazio="Nada para mostrar.">
						<TabelaVerificacoes itens={dados.seguranca ?? []} />
					</Conteudo>
				</>
			)}
		</>
	);
}
