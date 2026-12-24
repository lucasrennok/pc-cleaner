import { useEffect, useState } from 'react';
import { CONFIG_PADRAO, DESTAQUES, TAMANHOS, type Config } from '../../compartilhado/tipos.ts';
import { api } from '../api.ts';
import { Cabecalho, Campo } from '../componentes.tsx';
import { useLoja } from '../loja.tsx';

export function Numero({
	valor,
	unidade,
	minimo,
	maximo,
	aoSalvar,
}: {
	valor: number;
	unidade: string;
	minimo: number;
	maximo: number;
	aoSalvar(n: number): void;
}) {
	const [texto, setTexto] = useState(String(valor));
	useEffect(() => setTexto(String(valor)), [valor]);
	const salvar = () => {
		const n = Number(texto);
		if (texto.trim() && Number.isFinite(n)) aoSalvar(Math.min(maximo, Math.max(minimo, Math.round(n))));
		setTexto(String(valor));
	};
	return (
		<span className="campo-numero">
			<input
				type="number"
				min={minimo}
				max={maximo}
				value={texto}
				onChange={(e) => setTexto(e.target.value)}
				onBlur={salvar}
				onKeyDown={(e) => e.key === 'Enter' && salvar()}
			/>
			{unidade}
		</span>
	);
}

export function Configuracoes() {
	const { estado, salvarConfig, restaurarConfig, dados, analisar } = useLoja();
	const c = estado.config;
	useEffect(() => void (dados.discos ?? analisar('discos')), []);
	const mudar = (m: Partial<Config>) => void salvarConfig(m);
	// O modo e as boas-vindas são escolhas da pessoa, e não ajustes.
	const padrao = JSON.stringify(c) === JSON.stringify({ ...CONFIG_PADRAO, modo: c.modo, comecou: c.comecou });
	const letras = dados.discos?.map((d) => d.letra) ?? [];
	const alternarDisco = (letra: string) => {
		const atuais = c.discos.length ? c.discos : letras;
		const novos = atuais.includes(letra) ? atuais.filter((d) => d !== letra) : [...atuais, letra];
		// Todos ou nenhum marcado é a mesma coisa que "todos", e inclui discos que você ligar depois.
		mudar({ discos: novos.length === letras.length ? [] : novos });
	};

	return (
		<>
			<Cabecalho titulo="Configurações" texto="As mudanças são salvas na hora.">
				<button className="botao" disabled={padrao} onClick={() => void restaurarConfig()}>
					Voltar ao padrão
				</button>
			</Cabecalho>
			<section className="campos">
				<h2>Aparência</h2>
				<Campo nome="Modo" texto="O simples mostra só as abas do dia a dia. As outras continuam na busca, com Ctrl K.">
					<select value={c.modo} onChange={(e) => mudar({ modo: e.target.value as Config['modo'] })}>
						<option value="simples">Simples</option>
						<option value="completo">Completo</option>
					</select>
				</Campo>

				<Campo nome="Tema" texto="Cores do app.">
					<select value={c.tema} onChange={(e) => mudar({ tema: e.target.value as Config['tema'] })}>
						<option value="escuro">Escuro</option>
						<option value="claro">Claro</option>
						<option value="sistema">Igual ao Windows</option>
						<option value="contraste">Alto contraste</option>
					</select>
				</Campo>

				<fieldset className="campo">
					<legend className="so-leitor">Cor de destaque</legend>
					<span>
						<strong>Cor de destaque</strong>
						<p>Botões, ícones e o que está escolhido.</p>
					</span>
					<span className="cores">
						{DESTAQUES.map((d) => (
							<label key={d} data-destaque={d} title={d}>
								<input type="radio" name="destaque" aria-label={d} checked={c.destaque === d} onChange={() => mudar({ destaque: d })} />
							</label>
						))}
					</span>
				</fieldset>

				<Campo nome="Tamanho do texto" texto="Aumenta tudo no app. Também dá com Ctrl e as teclas + e -, e Ctrl 0 volta ao normal.">
					<select value={c.tamanho} onChange={(e) => mudar({ tamanho: Number(e.target.value) })}>
						{TAMANHOS.map((t) => (
							<option key={t} value={t}>
								{t}%
							</option>
						))}
					</select>
				</Campo>

				<h2>Análise</h2>
				<fieldset className="campo">
					<legend className="so-leitor">Discos analisados</legend>
					<span>
						<strong>Discos</strong>
						<p>Usados na aba Discos e arquivos grandes. O padrão é todos.</p>
					</span>
					<span className="caixas">
						{letras.map((l) => (
							<label key={l}>
								<input type="checkbox" checked={!c.discos.length || c.discos.includes(l)} onChange={() => alternarDisco(l)} />
								{l}
							</label>
						))}
					</span>
				</fieldset>
				<Campo nome="Arquivo grande" texto="A partir de que tamanho um arquivo aparece na lista.">
					<Numero valor={c.minimoArquivoMB} unidade="MB" minimo={50} maximo={102400} aoSalvar={(n) => mudar({ minimoArquivoMB: n })} />
				</Campo>
				<Campo nome="Temporário antigo" texto="Arquivos temporários mais novos que isso ficam no lugar.">
					<Numero valor={c.diasTemporarios} unidade="dias" minimo={1} maximo={365} aoSalvar={(n) => mudar({ diasTemporarios: n })} />
				</Campo>
				<Campo nome="Programa sem uso" texto="Depois de quanto tempo sem abrir um programa é destacado.">
					<Numero valor={c.diasSemUso} unidade="dias" minimo={30} maximo={1825} aoSalvar={(n) => mudar({ diasSemUso: n })} />
				</Campo>

				<h2>Versões do app</h2>
				<Campo
					nome="Procurar versão nova do PC Cleaner"
					texto="Pergunta ao GitHub a cada 12 horas. O app só avisa: quem baixa e instala é você."
				>
					<input type="checkbox" checked={c.procurarVersoes} onChange={(e) => mudar({ procurarVersoes: e.target.checked })} />
				</Campo>

				<h2>Links</h2>
				<Campo nome="Abrir páginas em" texto="Se o seu navegador abre cada página duas vezes, mude para o Edge só aqui no app.">
					<select value={c.navegador} onChange={(e) => mudar({ navegador: e.target.value as Config['navegador'] })}>
						<option value="padrao">Navegador padrão</option>
						<option value="edge">Microsoft Edge</option>
					</select>
				</Campo>

				<h2>Janela</h2>
				<Campo
					nome="Fechar deixa o app ao lado do relógio"
					texto="Desligado, fechar a janela sai do app, a não ser que a vigia ou o reconhecimento de jogos estejam ligados."
				>
					<input type="checkbox" checked={c.ficarNaBandeja} onChange={(e) => mudar({ ficarNaBandeja: e.target.checked })} />
				</Campo>
				<Campo nome="Abrir com o Windows" texto="Já começa escondido ao lado do relógio.">
					<input type="checkbox" checked={c.iniciarComWindows} onChange={(e) => mudar({ iniciarComWindows: e.target.checked })} />
				</Campo>
				<div className="campo">
					<span>
						<strong>Fechar de verdade</strong>
						<p>
							Sai do app agora e devolve ao Windows tudo o que ele mudou enquanto estava aberto. Também dá pelo ícone ao lado do relógio.
						</p>
					</span>
					<button className="botao" onClick={() => void api.sair()}>
						Sair do app
					</button>
				</div>

				<h2>Senhas</h2>
				<Campo nome="Trancar sozinho" texto="Tempo sem usar até pedir a senha mestra de novo. Fechar a janela também tranca.">
					<Numero valor={c.minutosTrancar} unidade="minutos" minimo={1} maximo={120} aoSalvar={(n) => mudar({ minutosTrancar: n })} />
				</Campo>

				<h2>Backups</h2>
				<Campo nome="Validade" texto="Vale para os próximos backups.">
					<Numero valor={c.diasBackup} unidade="dias" minimo={1} maximo={365} aoSalvar={(n) => mudar({ diasBackup: n })} />
				</Campo>
				<Campo nome="Excluir backups vencidos sozinho" texto="Desligado, o app avisa quando um vence e você decide na aba Backups.">
					<input type="checkbox" checked={c.apagarVencidos} onChange={(e) => mudar({ apagarVencidos: e.target.checked })} />
				</Campo>

				<Campo
					nome="Criar ponto de restauração do Windows"
					texto="Antes de mexer no registro ou em um ajuste do sistema, além do backup do app. Leva até 1 minuto, só uma vez por dia, e precisa do app aberto como administrador."
				>
					<input type="checkbox" checked={c.pontoRestauracao} onChange={(e) => mudar({ pontoRestauracao: e.target.checked })} />
				</Campo>

				<h2>Proteção</h2>
				<Campo
					nome="Liberar itens do sistema"
					texto="Mostra drivers, componentes do Windows e antivírus em Programas. Remover um deles pode causar problemas."
				>
					<input type="checkbox" checked={c.mostrarProtegidos} onChange={(e) => mudar({ mostrarProtegidos: e.target.checked })} />
				</Campo>

				<h2>Arquivos do app</h2>
				<div className="acoes">
					<button className="botao" onClick={() => void api.abrirPasta('logs')}>
						Abrir logs.txt
					</button>
					<button className="botao" onClick={() => void api.abrirPasta('relatorios')}>
						Abrir relatórios
					</button>
					<button className="botao" onClick={() => void api.abrirPasta('licencas')}>
						Ver licenças
					</button>
				</div>
				<p className="fraco">
					PC Cleaner {estado.versao}
					{estado.administrador ? ', aberto como administrador' : ''}
				</p>
				<p className="fraco">Software livre, sob a licença GPL-3.0. Vem sem nenhuma garantia.</p>
			</section>
		</>
	);
}
