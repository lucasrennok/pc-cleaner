import type { Aba } from './abas.ts';

// O que cada aba é, em português comum. Serve para o "O que é isso?" e para a busca do Ctrl K.

export interface Ajuda {
	para: string;
	quando: string;
	risco: string;
	/** O que a pessoa digitaria se não soubesse o nome da aba. */
	palavras: string;
}

export const AJUDA: Record<Aba, Ajuda> = {
	painel: {
		para: 'Resume o PC e mostra o que vale a pena fazer agora.',
		quando: 'Sempre que abrir o app. Dá para usar só ele.',
		risco: 'Nenhum. Só mostra e leva você para a aba certa.',
		palavras: 'inicio resumo comecar o que fazer',
	},
	limpeza: {
		para: 'Libera espaço apagando sobras que os programas criam de novo quando precisam.',
		quando: 'Uma vez por mês, ou quando o disco estiver enchendo.',
		risco: 'Baixo. O que sai vai para um backup, a não ser que você escolha o contrário.',
		palavras: 'cache temporarios lixo espaco disco cheio limpar pc lento liberar',
	},
	programas: {
		para: 'Mostra o que está instalado, quanto ocupa e o que você não usa há muito tempo.',
		quando: 'Quando faltar espaço ou para tirar algo que você não reconhece.',
		risco: 'Médio. Desinstalar não vai para o backup. Os do sistema ficam travados.',
		palavras: 'desinstalar remover aplicativo jogo programa instalado',
	},
	inicializacao: {
		para: 'Escolhe o que abre junto com o Windows.',
		quando: 'Se o PC demora para ligar.',
		risco: 'Baixo. Desativar é igual ao Gerenciador de Tarefas e dá para voltar.',
		palavras: 'ligar devagar demora boot abre sozinho startup iniciar',
	},
	extensoes: {
		para: 'Confere as extensões do VS Code, o editor de código. Se você não programa, pode ignorar.',
		quando: 'De vez em quando, para tirar as abandonadas ou perigosas.',
		risco: 'Baixo. Restaurar baixa a mesma versão de novo.',
		palavras: 'vscode vs code visual studio programar',
	},
	arquivos: {
		para: 'Mostra os arquivos que mais ocupam cada disco.',
		quando: 'Quando a limpeza não bastou.',
		risco: 'Médio. São arquivos seus: confira antes de apagar.',
		palavras: 'arquivo grande disco cheio hd ssd espaco video download',
	},
	registro: {
		para: 'Tira do registro do Windows entradas que apontam para algo que não existe mais.',
		quando: 'Quase nunca. Não deixa o PC mais rápido, só arruma.',
		risco: 'Médio. Há backup e ponto de restauração antes de mexer.',
		palavras: 'regedit chave entrada quebrada',
	},
	otimizacao: {
		para: 'Prepara o PC para jogar e depois devolve tudo como estava.',
		quando: 'Antes de jogar, ou se o FPS estiver baixo.',
		risco: 'Baixo. Tudo o que muda, volta.',
		palavras: 'fps jogo game travando lag modo jogo driver placa de video desempenho',
	},
	temperaturas: {
		para: 'Mostra o calor do processador e da placa de vídeo, e cuida da ventoinha.',
		quando: 'Se o PC esquenta, faz barulho ou desliga sozinho.',
		risco: 'Alto em alguns controles. Por isso pedem administrador e senha mestra.',
		palavras: 'esquentando quente cooler ventoinha barulho termica estresse',
	},
	hardware: {
		para: 'Lista as peças do PC e os defeitos conhecidos delas.',
		quando: 'Para saber o que você tem, ou antes de comprar uma peça.',
		risco: 'Nenhum. Só mostra.',
		palavras: 'peca memoria ram processador placa mae bateria configuracao do pc',
	},
	senhas: {
		para: 'Guarda as suas senhas e os códigos de recuperação, criptografados neste PC.',
		quando: 'Sempre que criar uma conta. Comece pelo e-mail principal.',
		risco: 'Sem a senha mestra, ninguém recupera. Anote em um papel.',
		palavras: 'conta login gerador vazamento codigo recuperacao backup codes duas etapas 2fa authenticator',
	},
	seguranca: {
		para: 'Diz se as defesas do Windows estão ligadas e quem pode ver, ouvir ou controlar o PC.',
		quando: 'Uma vez por mês, ou se algo parecer estranho.',
		risco: 'Nenhum. Só mostra e diz onde mudar.',
		palavras: 'antivirus camera microfone espiao keylogger teclado acesso remoto anydesk suporte windows 10 esu bitlocker criptografar',
	},
	ameacas: {
		para: 'Procura programas com cara de vírus. Não substitui o antivírus.',
		quando: 'Depois de baixar algo duvidoso, ou se o PC agir estranho.',
		risco: 'Médio ao isolar: um programa bom pode parar. Dá para voltar pelos Backups.',
		palavras: 'virus malware trojan rootkit suspeito falso positivo invadido hacker',
	},
	navegadores: {
		para: 'Mostra as extensões dos seus navegadores e o que cada uma consegue ver.',
		quando: 'Uma vez por mês, ou se aparecer propaganda estranha.',
		risco: 'Nenhum. O app só mostra. Quem tira é você, no navegador.',
		palavras: 'chrome opera gx edge firefox brave extensao propaganda anuncio bloqueador site',
	},
	usb: {
		para: 'Lembra o que já foi ligado no USB e avisa quando chega algo novo.',
		quando: 'Quando ligar um pendrive que não é seu, ou para dar nome aos seus.',
		risco: 'Baixo. Um pendrive novo pode ficar travado até você permitir.',
		palavras: 'pendrive pen drive teclado mouse hd externo celular entrada dispositivo desbloquear destravar',
	},
	integridade: {
		para: 'Confere se arquivos importantes do Windows foram trocados.',
		quando: 'Se desconfiar de um vírus que se esconde.',
		risco: 'Nenhum. Só compara.',
		palavras: 'arquivo sistema adulterado assinatura sfc rootkit',
	},
	firewall: {
		para: 'Mostra quem pode se conectar ao PC e quem já foi barrado.',
		quando: 'Se um programa não conecta, ou para tirar uma permissão antiga.',
		risco: 'Médio. Mudar uma regra pode parar um jogo ou programa. Há backup.',
		palavras: 'porta conexao bloquear ip tentativa barrada regra',
	},
	rede: {
		para: 'Mede a internet e mostra quem está no seu Wi-Fi.',
		quando: 'Se a internet cai ou fica lenta.',
		risco: 'Baixo. Cortar a internet de um programa dá para desfazer.',
		palavras: 'internet lenta wifi wi-fi ping lag roteador aparelho vizinho ddos ataque',
	},
	atualizacoes: {
		para: 'Procura versões novas do Windows e dos programas.',
		quando: 'Uma vez por semana. As importantes fecham falhas de segurança.',
		risco: 'Baixo. Salve o que estiver fazendo, porque um programa pode reiniciar.',
		palavras: 'atualizar versao nova winget update windows',
	},
	vigia: {
		para: 'Fica ao lado do relógio, confere o PC de tempos em tempos e avisa.',
		quando: 'Deixe ligada se quiser ser avisado. Desligada, não gasta nada.',
		risco: 'Nenhum. Só olha e avisa.',
		palavras: 'segundo plano notificacao aviso monitorar automatico',
	},
	backups: {
		para: 'Guarda o que o app tirou, para você poder voltar atrás.',
		quando: 'Se algo parou de funcionar depois de uma limpeza.',
		risco: 'Excluir um backup é para sempre.',
		palavras: 'desfazer restaurar voltar recuperar apaguei sem querer',
	},
	configuracoes: {
		para: 'Muda a aparência, os prazos e o que o app pode fazer.',
		quando: 'Quando quiser ajustar algo.',
		risco: 'Nenhum. Dá para voltar ao padrão.',
		palavras: 'tema claro escuro contraste cor letra maior tamanho modo simples completo',
	},
	erros: {
		para: 'Guarda o que deu errado no app, para descobrir o motivo.',
		quando: 'Se algo falhou, ou se alguém pedir o registro.',
		risco: 'Nenhum.',
		palavras: 'log falha problema bug',
	},
};

const semAcento = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();

/** Abas que combinam com o que a pessoa digitou, da melhor para a pior. */
export function procurarAba(busca: string, nomes: Record<Aba, string>): Aba[] {
	const palavras = semAcento(busca)
		.split(/\s+/)
		.filter((p) => p.length > 1 || busca.trim().length === 1);
	const abas = Object.keys(AJUDA) as Aba[];
	if (!palavras.length) return abas;
	return abas
		.map((aba) => {
			const nome = semAcento(nomes[aba]);
			const chaves = AJUDA[aba].palavras;
			const resto = semAcento(`${AJUDA[aba].para} ${AJUDA[aba].quando}`);
			const pontos = palavras.map((p) =>
				nome.startsWith(p)
					? 5
					: nome.includes(p)
						? 4
						: ` ${chaves}`.includes(` ${p}`)
							? 3
							: chaves.includes(p)
								? 2
								: resto.includes(p)
									? 1
									: 0,
			);
			// Uma palavra que não combina com nada, como "meu", não esconde o resultado, mas pesa.
			return { aba, pontos: pontos.reduce<number>((s, n) => s + n, 0) - pontos.filter((n) => !n).length };
		})
		.filter((x) => x.pontos > 0)
		.sort((a, b) => b.pontos - a.pontos)
		.map((x) => x.aba);
}
