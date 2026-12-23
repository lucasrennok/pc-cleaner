import { useState } from 'react';
import type { Config } from '../compartilhado/tipos.ts';
import { Janela } from './componentes.tsx';
import { useLoja } from './loja.tsx';
import { CriarSenhaMestra } from './SenhaMestra.tsx';

const MODOS: Record<Config['modo'], [string, string]> = {
	simples: ['Simples', 'Só o do dia a dia: limpar, proteger, senhas e backups. É o melhor para começar.'],
	completo: ['Completo', 'Todas as abas, com firewall, registro, temperaturas e o resto.'],
};

/** Primeira abertura, em três passos: o que mostrar, a senha mestra e a primeira análise. */
export function BoasVindas({ aoTerminar }: { aoTerminar(analisar: boolean): void }) {
	const { estado, salvarConfig, cofre } = useLoja();
	const [passo, setPasso] = useState<1 | 2 | 3>(1);
	const [modo, setModo] = useState(estado.config.modo);
	const [vigia, setVigia] = useState(false);
	const terminar = async (analisar: boolean) => {
		await salvarConfig({ modo, comecou: true, ...(vigia ? { vigia } : {}) });
		aoTerminar(analisar);
	};
	if (passo === 2 && cofre?.novo) return <CriarSenhaMestra passo="Passo 2 de 3" aoFechar={() => setPasso(3)} />;
	if (passo === 1)
		return (
			<Janela titulo="Boas-vindas ao PC Cleaner" aoFechar={() => void terminar(false)}>
				<div className="dialogo-corpo">
					<p className="fraco">Passo 1 de 3</p>
					<p>O app limpa, protege e explica o seu PC. Nada é apagado sem você confirmar, e quase tudo dá para desfazer.</p>
					<fieldset className="opcoes">
						<legend>Quanto você quer ver?</legend>
						{(Object.keys(MODOS) as Config['modo'][]).map((m) => (
							<label key={m} className="opcao">
								<input type="radio" name="modo" checked={modo === m} onChange={() => setModo(m)} />
								<span>
									<strong>{MODOS[m][0]}</strong>
									<br />
									{MODOS[m][1]}
								</span>
							</label>
						))}
					</fieldset>
					<p className="fraco">Dá para trocar quando quiser, no fim do menu.</p>
					<div className="acoes">
						<button className="botao principal" autoFocus onClick={() => setPasso(cofre?.novo ? 2 : 3)}>
							Continuar
						</button>
					</div>
				</div>
			</Janela>
		);
	return (
		<Janela titulo="Pronto para a primeira análise" aoFechar={() => void terminar(false)}>
			<div className="dialogo-corpo">
				<p className="fraco">Passo 3 de 3</p>
				<p>O app olha as sobras que dá para limpar e se as defesas do Windows estão ligadas. Só lê: nada é mudado.</p>
				<label className="opcao">
					<input type="checkbox" checked={vigia} onChange={(e) => setVigia(e.target.checked)} />
					<span>Ligar a Vigia, que fica ao lado do relógio e avisa se algo estranho aparecer.</span>
				</label>
				<div className="acoes">
					<button className="botao" onClick={() => void terminar(false)}>
						Agora não
					</button>
					<button className="botao principal" autoFocus onClick={() => void terminar(true)}>
						Analisar agora
					</button>
				</div>
			</div>
		</Janela>
	);
}
