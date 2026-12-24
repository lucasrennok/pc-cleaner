// Tipos usados pelo processo principal e pela tela.

export type Risco = 'seguro' | 'atencao' | 'protegido';
export type GrupoLimpeza = 'sistema' | 'navegadores' | 'programacao' | 'aplicativos' | 'restos' | 'vazias';

export interface ItemLimpeza {
	id: string;
	grupo: GrupoLimpeza;
	nome: string;
	explicacao: string;
	caminhos: string[];
	bytes: number;
	arquivos: number;
	ultimaMudanca: number | null;
	risco: Risco;
	/** O programa cria de novo sozinho, então pode ser apagado sem backup. */
	recriavel: boolean;
	/** Motivo para não poder limpar agora (navegador aberto, falta de permissão...). */
	bloqueio: string | null;
}

/** Ocupa espaço, mas só o próprio programa sabe apagar sem estragar. O app mostra o caminho. */
export interface Guia {
	id: string;
	nome: string;
	bytes: number;
	caminho: string;
	explicacao: string;
	passos: string[];
	/** Comando para copiar. */
	comando: string | null;
}

export interface Extensao {
	id: string;
	nome: string;
	descricao: string;
	versao: string;
	bytes: number;
	atualizadaEm: number | null;
	sugestao: 'manter' | 'opcional' | 'remover' | 'avaliar';
	motivo: string;
	/** 'semdados' quando não deu para conferir na loja. */
	seguranca: { nivel: 'ok' | 'avaliar' | 'perigo' | 'semdados'; motivos: string[] };
	/** Versão mais nova na loja, ou null se está em dia. */
	nova: string | null;
}

export interface Programa {
	id: string;
	tipo: 'programa' | 'loja';
	nome: string;
	versao: string;
	empresa: string;
	instaladoEm: string | null;
	bytes: number;
	ultimoUso: number | null;
	risco: Risco;
	motivo: string;
}

export interface ItemInicializacao {
	id: string;
	nome: string;
	caminho: string;
	origem: string;
	existe: boolean;
	precisaAdmin: boolean;
	risco: Risco;
	/** Ligado no Gerenciador de Tarefas. */
	ativo: boolean;
	/** Só uma lembrança de um programa que já saiu: não abre nada. */
	resto: boolean;
}

export type TipoRegistro = 'desinstalador' | 'inicializacao' | 'apppath' | 'path' | 'firewall';

export interface ItemRegistro {
	id: string;
	tipo: TipoRegistro;
	nome: string;
	alvo: string;
	local: string;
	precisaAdmin: boolean;
}

export interface ItemSeguranca {
	nome: string;
	situacao: 'ok' | 'atencao' | 'info';
	valor: string;
	explicacao: string;
	/** Página das Configurações do Windows onde se resolve. */
	abrir?: PaginaDoWindows;
}
export type PaginaDoWindows = 'atualizacao' | 'autoplay' | 'criptografia';

export interface ExtensaoNavegador {
	id: string;
	/** O código dela na loja. */
	codigo: string;
	navegador: string;
	perfil: string;
	nome: string;
	descricao: string;
	versao: string;
	ligada: boolean;
	/** Pasta: carregada do PC, sem loja. Imposta: posta por uma regra, e o navegador não deixa tirar. */
	origem: 'loja' | 'outra' | 'pasta' | 'imposta';
	/** Onde tirar, dentro do navegador. */
	endereco: string;
	caminho: string;
	/** Poder: faz muita coisa, mas veio da loja. */
	nivel: 'ok' | 'poder' | 'atencao' | 'perigo';
	pode: string[];
	motivos: string[];
}
export interface AnaliseNavegadores {
	navegadores: string[];
	itens: ExtensaoNavegador[];
}

export type TipoUsb = 'armazenamento' | 'teclado' | 'mouse' | 'celular' | 'camera' | 'audio' | 'rede' | 'outro';
export interface AparelhoUsb {
	id: string;
	apelido: string;
	nome: string;
	fabricante: string;
	tipo: TipoUsb;
	/** Sem número próprio, outro igual passaria por ele. */
	temSerie: boolean;
	situacao: 'novo' | 'confiavel' | 'recusado';
	primeira: number;
	ultima: number;
	/** Por que o app desconfia dele. */
	motivos: string[];
	ligado: boolean;
	travado: boolean;
	letras: string[];
	bytes: number;
}
export interface AnaliseUsb {
	itens: AparelhoUsb[];
	historico: { quando: number; id: string; nome: string }[];
	/** Travar pendrive precisa de administrador. */
	podeTravar: boolean;
}

export interface CodigoRecuperacao {
	codigo: string;
	usado: boolean;
}

export interface Disco {
	letra: string;
	nome: string;
	total: number;
	livre: number;
}

export interface Pasta {
	caminho: string;
	bytes: number;
}

export interface ArquivoGrande {
	id: string;
	caminho: string;
	bytes: number;
	mudadoEm: number;
	/** Motivo para não poder apagar por aqui. */
	bloqueio: string | null;
}

export interface AnaliseDisco {
	disco: string;
	pastas: Pasta[];
	arquivos: ArquivoGrande[];
	semAcesso: { caminho: string; motivo: string }[];
}

// ---------- Proteção ----------

export interface Antivirus {
	nome: string;
	ligado: boolean;
	atualizado: boolean;
}

export interface Ameaca {
	id: string;
	nome: string;
	caminho: string;
	nivel: 'alto' | 'medio';
	motivos: string[];
	onde: string[];
	bytes: number;
	aberto: boolean;
	/** Motivo para não poder isolar por aqui. */
	bloqueio: string | null;
}

export interface AnaliseAmeacas {
	antivirus: Antivirus[];
	itens: Ameaca[];
	sistema: ItemSeguranca[];
	verificados: number;
}

/** Falso positivo confirmado pela pessoa. Vale para o conteúdo exato do arquivo e para os sinais que ela viu. */
export interface Excecao {
	caminho: string;
	codigo: string;
	motivos: string[];
	quando: number;
	/** Por que a pessoa confia. */
	nota: string;
	/** Antiga: de antes de o app proteger a lista. Intrusa: apareceu sem passar pelo app. Nenhuma das duas vale. */
	situacao?: 'antiga' | 'intrusa';
	/** Só nas intrusas: há um programa com o mesmo nome em execução. */
	aberto?: boolean;
}

/** Programa que usou a câmera ou o microfone. */
export interface UsoDeSensor {
	sensor: 'camera' | 'microfone';
	programa: string;
	caminho: string;
	emUso: boolean;
	ultimo: number | null;
}

export interface Espiao {
	id: string;
	tipo: 'controle' | 'vigilancia' | 'mineracao' | 'teclado' | 'senha';
	nivel: 'atencao' | 'perigo';
	/** 'conhecido' tem uso legítimo; 'suspeita' vale pesquisar; 'forte' é típico de invasor. */
	certeza: 'conhecido' | 'suspeita' | 'forte';
	/** Dono da assinatura digital, se ela vale. */
	assinante: string;
	nome: string;
	caminho: string;
	aberto: boolean;
	texto: string;
}

/** Item que a pessoa disse conhecer, com a anotação dela. */
export interface EspiaoAceito extends Pick<Espiao, 'id' | 'nome' | 'caminho' | 'assinante' | 'certeza'> {
	codigo: string;
	nota: string;
	quando: number;
	situacao?: 'antiga' | 'intrusa';
}

/** Resultado do teste em que a pessoa digita uma palavra sorteada e o app procura quem gravou. */
export interface ResultadoIsca {
	achados: string[];
	lidos: number;
	/** Falso quando o tempo acabou antes de olhar tudo. */
	terminou: boolean;
}

export interface AnalisePrivacidade {
	/** Olhou também dentro dos programas abertos. */
	completo: boolean;
	usos: UsoDeSensor[];
	itens: Espiao[];
	aceitos: EspiaoAceito[];
}

/** Um endereço que o app barrou, agora ou nos últimos 30 dias. */
export interface Bloqueado {
	ip: string;
	motivo: string;
	/** Foi a vigia que barrou, sem a pessoa pedir. */
	sozinho: boolean;
	desde: number;
	/** Null: até a pessoa liberar. */
	ate: number | null;
	liberadoEm: number | null;
	vezes: number;
	/** A vigia não barra mais este. */
	confiavel: boolean;
}

export interface Problema {
	id: string;
	nome: string;
	tipo: 'seguranca' | 'fisico' | 'fabrica' | 'logico';
	situacao: 'resolver' | 'conferir' | 'ok';
	peca: string;
	resumo: string;
	afeta: string;
	solucao: string[];
	fontes: [nome: string, url: string][];
}

export interface Vazamento {
	onde: string;
	site: string;
	quando: string;
	/** O que foi exposto, como "e-mail" e "telefone". */
	dados: string[];
	/** A senha desse site pode estar legível. */
	senha: boolean;
}

export interface EmailVigiado {
	email: string;
	quando: number | null;
	vazamentos: Vazamento[];
}

export interface ErroRegistrado {
	quando: number;
	onde: string;
	titulo: string;
	dica: string;
	codigo: string;
	/** Texto técnico completo. */
	detalhe: string;
	vezes: number;
}

export interface RegraFirewall {
	id: string;
	nome: string;
	programa: string;
	entrada: boolean;
	permite: boolean;
	ativa: boolean;
	portas: string;
	protocolo: string;
	/** Vale também em redes públicas. */
	publica: boolean;
	doApp: boolean;
	motivos: string[];
}

export type AcaoRegra = 'ligar' | 'desligar' | 'apagar' | 'privada' | 'todas';

/** Programa sem internet por causa de uma regra do app. */
export interface ProgramaCortado {
	id: string;
	programa: string;
	caminho: string;
}

export interface OrigemBloqueada {
	ip: string;
	tentativas: number;
	/** Quantas portas diferentes tentou de verdade. Respostas atrasadas e avisos da rede não contam. */
	portas: number;
	primeira: number | null;
	ultima: number | null;
	/** Veio da rede de casa, e não da internet. */
	local: boolean;
	/** O endereço certo, quando ele chegou escrito ao contrário. */
	invertido: string | null;
	parece: string;
	nivel: 'normal' | 'atencao' | 'perigo';
	tipos: { texto: string; vezes: number }[];
	alvos: { protocolo: string; porta: number | null; vezes: number }[];
}

/** O que dá para descobrir de quem foi barrado. Texto vazio quando não deu. */
export interface IdentidadeOrigem {
	ip: string;
	papel: 'roteador' | 'este' | 'aparelho' | 'internet';
	nomes: string[];
	mac: string;
	macInventado: boolean;
	fabricante: string;
	modelo: string;
	responde: boolean;
	/** Empresa dona do endereço, para os da internet. */
	dono: string;
	pais: string;
}

export interface AnaliseFirewall {
	perfis: { nome: string; ligado: boolean; registra: boolean }[];
	/** Outro firewall no comando, como o do antivírus. */
	outros: string[];
	regras: RegraFirewall[];
	/** Regras do próprio Windows, que ficam fora da lista. */
	doWindows: number;
	/** Quem o firewall barrou, segundo o log dele. Null quando o log não pode ser lido. */
	bloqueios: OrigemBloqueada[] | null;
}

/** Um aparelho da rede de casa. Texto vazio quando não deu para descobrir. */
export interface Aparelho {
	id: string;
	ip: string;
	mac: string;
	macInventado: boolean;
	fabricante: string;
	nome: string;
	modelo: string;
	papel: 'roteador' | 'este' | 'aparelho';
	/** Nome que a pessoa deu. */
	apelido: string;
	/** Palpite. */
	tipo: string;
	situacao: 'novo' | 'conhecido' | 'desconhecido';
	/** Está na rede agora. */
	agora: boolean;
	primeira: number;
	ultima: number;
	/** Null enquanto a pessoa não pediu para olhar. */
	portas: { porta: number; nome: string }[] | null;
	/** As portas vieram da verificação completa, e não só das mais comuns. */
	portasCompletas: boolean;
}

export interface AnaliseAparelhos {
	roteador: string;
	itens: Aparelho[];
}

/** Um arquivo que o app compara com a última vez. */
export interface ArquivoVigiado {
	id: string;
	nome: string;
	caminho: string;
	/** Do sistema, com assinatura digital, ou daqueles que quase nunca mudam. */
	grupo: 'sistema' | 'fixo';
	oQue: string;
	estado: 'igual' | 'atualizado' | 'mudou' | 'novo' | 'sumiu' | 'assinatura';
	nivel: 'ok' | 'info' | 'atencao' | 'perigo';
	/** Quem assina. Vazio sem assinatura válida. */
	assinante: string;
	texto: string;
	/** Desde quando o conteúdo é este. */
	desde: number;
	/** A pessoa pediu para vigiar. */
	extra: boolean;
}

export interface AnaliseIntegridade {
	/** Não havia com o que comparar: os arquivos foram anotados agora. */
	primeira: boolean;
	criada: number;
	anterior: number | null;
	completo: boolean;
	secureBoot: boolean | null;
	/** O Windows está aceitando drivers sem assinatura. */
	modoDeTeste: boolean;
	semAcesso: number;
	itens: ArquivoVigiado[];
	/** Como verificar com o Windows fechado, no antivírus deste PC. */
	antesDoWindows: {
		nome: string;
		/** O próprio antivírus agenda para a próxima vez que o PC ligar. */
		agenda: boolean;
		passos: string[];
		ajuda: 'defender' | 'kaspersky' | 'bitdefender' | 'eset' | null;
		botao: string;
	};
}

export interface Ping {
	/** Média em ms, ou null se nada respondeu. */
	ms: number | null;
	perda: number;
	oscilacao: number;
}

export type SituacaoRede = 'boa' | 'instavel' | 'roteador' | 'provedor' | 'dns';

export interface MedidaRede {
	quando: number;
	roteador: Ping | null;
	internet: Ping;
	dnsMs: number | null;
	situacao: SituacaoRede;
	texto: string;
}

export interface ProgramaNaRede {
	id: string;
	programa: string;
	caminho: string;
	conexoes: number;
	remotos: string[];
	/** Portas em que aceita conexões de fora. */
	escutando: number[];
	doWindows: boolean;
}

export interface Ataque {
	motivo: string;
	origens: { ip: string; conexoes: number }[];
}

export interface AnaliseRede {
	roteador: string;
	adaptador: string;
	dns: string[];
	programas: ProgramaNaRede[];
	cortados: ProgramaCortado[];
	trafego: { recebido: number; enviado: number; pacotes: number } | null;
	ataque: Ataque | null;
	/** Nenhuma conexão de fora entra, mesmo as liberadas por regras. */
	blindado: boolean;
	medidas: MedidaRede[];
}

export interface Atualizacao {
	id: string;
	origem: 'windows' | 'programa' | 'suporte';
	nome: string;
	atual: string;
	nova: string;
	importante: boolean;
	nota: string;
	/** Dá para atualizar pelo app (winget). */
	automatica: boolean;
	/** De onde vem a atualização. */
	fonte: string;
}

/** O que o catálogo diz sobre o arquivo que vai ser baixado. */
export interface OrigemAtualizacao {
	editor: string;
	site: string;
	arquivo: string;
	codigo: string;
	/** O arquivo vem do mesmo endereço do site do programa. */
	mesmoSite: boolean;
}

export interface ItemFila {
	id: string;
	nome: string;
	de: string;
	para: string;
	estado: 'esperando' | 'baixando' | 'instalando' | 'feito' | 'falhou' | 'parado';
	comecou: number | null;
	terminou: number | null;
	texto: string;
	log: string;
}

export interface AnaliseAtualizacoes {
	itens: Atualizacao[];
	/** Fontes que não responderam. */
	falhas: string[];
	quando: number;
}

/** Abas para onde uma notificação pode levar. */
export type AbaDestino =
	| 'usb'
	| 'navegadores'
	| 'hardware'
	| 'programas'
	| 'inicializacao'
	| 'extensoes'
	| 'otimizacao'
	| 'temperaturas'
	| 'senhas'
	| 'seguranca'
	| 'ameacas'
	| 'integridade'
	| 'firewall'
	| 'rede'
	| 'atualizacoes'
	| 'backups'
	| 'erros';

export interface Evento {
	id: string;
	quando: number;
	tipo:
		| 'usb'
		| 'navegador'
		| 'programa'
		| 'inicializacao'
		| 'arquivo'
		| 'rede'
		| 'ataque'
		| 'atualizacao'
		| 'app'
		| 'jogo'
		| 'temperatura'
		| 'defesa'
		| 'espiao'
		| 'vazamento'
		| 'backup'
		| 'integridade'
		| 'disco';
	gravidade: 'info' | 'atencao' | 'perigo';
	titulo: string;
	detalhe: string;
	lida: boolean;
	aba: AbaDestino | null;
	/** Nome do item para destacar na aba. */
	alvo: string;
}
export type NovoEvento = Pick<Evento, 'tipo' | 'gravidade' | 'titulo' | 'detalhe'> & Partial<Pick<Evento, 'lida' | 'aba' | 'alvo'>>;
export interface Destino {
	aba: AbaDestino;
	alvo: string;
}

export interface EstadoVigia {
	ligada: boolean;
	pausadaAte: number | null;
	ultima: Partial<Record<TarefaVigia, number>>;
}

export type TarefaVigia =
	| 'programas'
	| 'defesas'
	| 'espioes'
	| 'integridade'
	| 'arquivos'
	| 'rede'
	| 'aparelhos'
	| 'trafego'
	| 'atualizacoes'
	| 'vazamentos'
	| 'discos'
	| 'navegadores'
	| 'usb';
export type Ritmo = 'economico' | 'normal' | 'continuo';

// ---------- Senhas ----------

export interface EstadoCofre {
	/** Ainda não há senha mestra. */
	novo: boolean;
	aberto: boolean;
	/** A senha mestra ainda é o código que o app criou. */
	gerada: boolean;
	/** Segundos até poder tentar de novo, depois de muitos erros. */
	espera: number;
	/** Cofres de senhas mestras esquecidas, ainda trancados. */
	antigos: CofreAntigo[];
}

/** Cópia do arquivo de senhas em outro disco, feita sozinha. */
export interface CopiaAutomatica {
	/** Null quando está desligada. */
	pasta: string | null;
	ultima: number | null;
	erro: string;
	/** Se o disco queimar, a cópia vai junto. */
	mesmoDisco: boolean;
}

export interface CofreAntigo {
	id: string;
	guardadoEm: number;
	venceEm: number;
}

export interface Senha {
	id: string;
	nome: string;
	usuario: string;
	site: string;
	notas: string;
	mudadaEm: number;
	fraca: boolean;
	/** Quantas outras contas usam a mesma senha. */
	repetida: number;
	/** Quantas vezes apareceu em vazamentos. Null quando ainda não foi conferida. */
	vazada: number | null;
	/** Quantos códigos de recuperação há, e quantos ainda servem. */
	codigos: { total: number; livres: number };
}

export interface ResultadoImportacao {
	arquivo: string;
	/** Já estavam guardadas, com a mesma senha. */
	iguais: number;
	importadas: number;
	/** Das importadas, as que já existiam aqui com outra senha. */
	comOutraSenha: number;
	invalidas: number;
}

export type ResultadoCopia =
	/** Não havia senhas aqui, e a cópia virou o arquivo deste PC. */
	| { situacao: 'adotada'; estado: EstadoCofre }
	/** A cópia tem outra senha mestra. */
	| { situacao: 'senha'; arquivo: string }
	| { situacao: 'junta'; arquivo: string; iguais: number; importadas: number; comOutraSenha: number };

export interface SenhaNova {
	id?: string;
	nome: string;
	usuario: string;
	site: string;
	notas: string;
	/** Vazia ao editar mantém a senha atual. */
	senha: string;
}

export interface OpcoesSenha {
	tamanho: number;
	numeros: boolean;
	simbolos: boolean;
}

// ---------- Desempenho ----------

export interface Ajuste {
	id: string;
	nome: string;
	explicacao: string;
	/** Já está do jeito melhor para jogos. */
	pronto: boolean;
	/** O app mudou de vez e sabe voltar como era. */
	mudado: boolean;
	/** Muda só durante o modo jogo. */
	noJogo: boolean;
	/** Só faz sentido durante o jogo. */
	soNoJogo: boolean;
	podeNoJogo: boolean;
	precisaAdmin: boolean;
	reiniciar: boolean;
	ganhoPequeno: boolean;
	/** O que deixa de funcionar neste PC. */
	alerta: string;
}

/** Qual placa de vídeo cada jogo usa. */
export interface EscolhaDePlaca {
	/** Null quando o PC tem uma placa só. */
	duas: { forte: string; fraca: string } | null;
	jogos: (Jogo & { forte: boolean; peloApp: boolean })[];
}

export interface Medicao {
	id: string;
	jogo: string;
	quando: number;
	segundos: number;
	momento: 'antes' | 'depois';
	media: number;
	/** Média dos 1% piores quadros. */
	baixo: number;
	/** Travadinhas por minuto. */
	travadas: number;
	quadros: number;
	modoJogo: boolean;
}

export interface EstadoMedidor {
	medindo: { jogo: string; comeca: number; termina: number } | null;
	/** Por que a última medição não deu certo. */
	erro: string;
	medicoes: Medicao[];
}

export type AcaoPrograma = 'fechar' | 'prioridade';

export interface ProgramaPesado {
	id: string;
	nome: string;
	caminho: string;
	/** Uso do processador inteiro, de 0 a 100. */
	cpu: number;
	memoria: number;
	processos: number;
	dica: string;
	/** O que fazer com ele no modo jogo. */
	noJogo: AcaoPrograma | null;
	bloqueio: string | null;
	aberto: boolean;
}

export interface Dica {
	nome: string;
	texto: string;
	tom: 'atencao' | 'info';
}

export interface PlanoDeEnergia {
	atual: string;
	/** Posição do controle de energia do Windows, se não estiver no meio. */
	deslizante: string;
	naTomada: boolean;
	/** Null quando já está no melhor para jogos. */
	recomendado: string | null;
	texto: string;
	/** O app consegue trocar por aqui. */
	mudar: boolean;
}

export interface AnaliseOtimizacao {
	energia: PlanoDeEnergia | null;
	ajustes: Ajuste[];
	programas: ProgramaPesado[];
	dicas: Dica[];
	/** O que faz jogos travarem ou fecharem sozinhos. */
	estabilidade: Dica[];
}

export interface Jogo {
	caminho: string;
	nome: string;
}

export interface EstadoJogo {
	/** Modo jogo ligado agora. */
	ligado: boolean;
	ate: number | null;
	desde: number | null;
	jogo: Jogo | null;
	/** Último programa em tela cheia que o app não reconheceu como jogo. */
	duvida: Jogo | null;
	/** Jogos que a pessoa adicionou. */
	adicionados: Jogo[];
	feito: string[];
	avisos: string[];
}

export interface Driver {
	nome: string;
	tipo: string;
	fabricante: string;
	versao: string;
	data: string | null;
	/** Nome do site oficial, que o processo principal sabe abrir. */
	site: SiteOficial | null;
	nota: string;
}

export type MarcaPlaca = 'nvidia' | 'amd' | 'intel';

/** Só um lembrete: quem sabe a versão mais nova é o app do fabricante. */
export interface AvisoPlaca {
	marca: MarcaPlaca;
	placa: string;
	/** Programa do fabricante que atualiza o driver. */
	app: string;
	versao: string;
	meses: number;
}

export interface VersaoNova {
	versao: string;
	quando: string;
	notas: string;
	/** A página já tem o instalador para baixar. */
	temInstalador: boolean;
}

export type SiteOficial = 'nvidia' | 'intel' | 'amd' | 'realtek' | 'directx' | 'visualc' | 'afterburner' | 'gigabyte';

export interface Componente {
	id: string;
	nome: string;
	faltando: string[];
	explicacao: string;
}

export interface AnaliseDrivers {
	drivers: Driver[];
	problemas: { nome: string; codigo: number; texto: string }[];
	novos: string[];
	componentes: Componente[];
	avisoPlaca: AvisoPlaca | null;
	/** Programas que o Windows disse que não abriram por falta de DLL. */
	reclamacoes: { programa: string; dll: string; quando: number }[];
	falhas: string[];
}

export interface FichaHardware {
	grupos: { nome: string; itens: [string, string][] }[];
}

// ---------- Temperaturas ----------

export interface LeituraPlaca {
	nome: string;
	temp: number | null;
	/** Notebooks com duas placas desligam a dedicada quando ninguém usa. Aí não há temperatura para ler. */
	dormindo?: boolean;
	uso: number | null;
	clock: number | null;
	clockMaximo: number | null;
	watts: number | null;
	memoriaUsada: number | null;
	memoriaTotal: number | null;
	/** O driver está segurando a placa por causa do calor. */
	freadaPorCalor: boolean;
	limiteFabrica: number | null;
}

export type ControleVentoinha = 'clevo' | 'nvidia' | 'asus' | 'dell' | 'lenovo' | 'hp' | 'acer';

export interface FonteLeitura {
	nome: string;
	ok: boolean;
	texto: string;
}

export interface Leitura {
	quando: number;
	placa: LeituraPlaca | null;
	processador: { temp: number | null; fonte: string; uso: number };
	ventoinhas: { nome: string; porcento: number | null; rpm: number | null }[];
	/** Quem aceita comandos de ventoinha neste PC. */
	controle: ControleVentoinha | null;
	/** Alguns notebooks só deixam ligar tudo no máximo. */
	ajusteVentoinha: 'percentual' | 'maximo' | null;
	/** Por que não dá para controlar a ventoinha, e o que fazer. */
	semControle: { texto: string; suporteGigabyte: boolean } | null;
	/** De onde vêm as leituras, e por que uma fonte não respondeu. */
	fontes?: FonteLeitura[];
	erro: string | null;
}

export interface PontoTermico {
	quando: number;
	placa: number | null;
	processador: number | null;
}

export type PeriodoTermico = 'agora' | 'hora' | 'dia' | 'semana';
export type ModoVentoinha = 'automatico' | 'maximo' | 'fixa' | 'curva';

export interface AjusteTermico {
	ventoinha: { modo: ModoVentoinha; fixa: number; curva: [temperatura: number, porcento: number][] };
	limite: { ligado: boolean; temperatura: number; processador: boolean; placa: boolean; ventoinha: boolean };
}

export interface ResultadoEstresse {
	quando: number;
	alvo: AlvoEstresse;
	segundos: number;
	motivo: string;
	passou: boolean;
	placa: { inicio: number; maxima: number } | null;
	processador: { inicio: number; maxima: number } | null;
	/** Porcentagem ou RPM no começo e no máximo. */
	ventoinha: { inicio: number; maxima: number; unidade: string } | null;
	notas: string[];
}

export type AlvoEstresse = 'processador' | 'placa' | 'ambos';

export interface EstadoTermico {
	leitura: Leitura | null;
	ajuste: AjusteTermico;
	/** O ajuste está valendo agora. */
	valendo: boolean;
	limitando: boolean;
	estresse: { alvo: AlvoEstresse; restam: number; corte: number } | null;
	ultimoEstresse: ResultadoEstresse | null;
	/** Programas abertos que também mandam na ventoinha ou no clock. */
	disputam: string[];
	/** Por que a ventoinha não obedeceu, com o que fazer. */
	problemaVentoinha: string | null;
}

export const AJUSTE_TERMICO_PADRAO: AjusteTermico = {
	ventoinha: {
		modo: 'automatico',
		fixa: 60,
		curva: [
			[50, 30],
			[60, 45],
			[70, 65],
			[80, 85],
			[88, 100],
		],
	},
	limite: { ligado: false, temperatura: 87, processador: true, placa: true, ventoinha: true },
};

export type TipoBackup = 'arquivos' | 'registro' | 'extensoes' | 'programas';

export interface Backup {
	id: string;
	tipo: TipoBackup;
	titulo: string;
	criadoEm: number;
	venceEm: number;
	bytes: number;
	/** Espaço ocupado em cada disco, por letra ("C:"). */
	porDisco: Record<string, number>;
	itens: number;
	/** Itens que podem ter sido mudados por outro programa. Só conta com o app como administrador. */
	semProva: number;
	/** Programas desinstalados não voltam sozinhos: o backup guarda só a ficha. */
	restauravel: boolean;
}

export interface DetalheBackup {
	backup: Backup;
	linhas: { origem: string; bytes: number; observacao: string }[];
	total: number;
}

export interface Resultado {
	feitos: number;
	bytes: number;
	/** O que não deu para fazer, em texto pronto para mostrar. */
	avisos: string[];
	backupId: string | null;
}

export interface Config {
	/** Simples mostra só as abas do dia a dia. */
	modo: 'simples' | 'completo';
	/** A pessoa já passou pelas boas-vindas. */
	comecou: boolean;
	tema: 'escuro' | 'claro' | 'sistema' | 'contraste';
	destaque: Destaque;
	/** Tamanho de tudo na tela, em porcentagem. */
	tamanho: number;
	/** Vazio significa todos os discos. */
	discos: string[];
	diasBackup: number;
	apagarVencidos: boolean;
	diasTemporarios: number;
	diasSemUso: number;
	minimoArquivoMB: number;
	mostrarProtegidos: boolean;
	/** Cria um ponto de restauração do Windows antes de mexer no registro. */
	pontoRestauracao: boolean;
	/** Fechar a janela deixa o app ao lado do relógio. Desligado, fechar sai do app. */
	ficarNaBandeja: boolean;
	/** Pergunta ao GitHub se há versão nova do app. */
	procurarVersoes: boolean;
	/** Onde o app abre as páginas. */
	navegador: 'padrao' | 'edge';
	/** Mostra o medidor de FPS na aba Otimização. */
	medidorFps: boolean;
	/** Escolhe a placa de vídeo dedicada para todo jogo novo que abrir. */
	placaForteSempre: boolean;
	/** Fica ao lado do relógio e faz as verificações abaixo de tempos em tempos. */
	vigia: boolean;
	ritmo: Ritmo;
	vigiar: Record<TarefaVigia, boolean>;
	notificar: boolean;
	iniciarComWindows: boolean;
	/** Bloqueia sozinho por 1 hora quem dispara um ataque. Só funciona como administrador. */
	bloquearAtaques: boolean;
	/** Percebe sozinho quando um jogo abre. */
	detectarJogos: boolean;
	/** Liga o modo jogo sem perguntar quando um jogo abre. */
	modoJogoSozinho: boolean;
	/** Depois de quantos minutos o modo jogo desliga. Zero: só quando o jogo fecha. */
	minutosJogo: number;
	/** Minutos sem uso até as senhas trancarem. */
	minutosTrancar: number;
	/** Trava pendrive novo até a pessoa permitir. Só funciona como administrador, com a vigia ligada. */
	travarPendrive: boolean;
}

export const DESTAQUES = ['verde', 'azul', 'roxo', 'rosa', 'laranja'] as const;
export type Destaque = (typeof DESTAQUES)[number];

/** Os tamanhos de tela que o app oferece. */
export const TAMANHOS = [90, 100, 110, 125, 150] as const;

export const CONFIG_PADRAO: Config = {
	modo: 'simples',
	comecou: false,
	tema: 'escuro',
	destaque: 'verde',
	tamanho: 100,
	discos: [],
	diasBackup: 30,
	apagarVencidos: false,
	diasTemporarios: 7,
	diasSemUso: 180,
	minimoArquivoMB: 1024,
	mostrarProtegidos: false,
	pontoRestauracao: true,
	ficarNaBandeja: true,
	procurarVersoes: true,
	navegador: 'padrao',
	medidorFps: false,
	placaForteSempre: false,
	vigia: false,
	ritmo: 'normal',
	vigiar: {
		programas: true,
		defesas: true,
		espioes: true,
		integridade: true,
		aparelhos: true,
		arquivos: true,
		rede: true,
		trafego: true,
		atualizacoes: true,
		vazamentos: true,
		discos: true,
		navegadores: true,
		usb: true,
	},
	notificar: true,
	iniciarComWindows: false,
	bloquearAtaques: false,
	detectarJogos: false,
	modoJogoSozinho: false,
	minutosJogo: 0,
	minutosTrancar: 10,
	travarPendrive: true,
};

export interface Estado {
	versao: string;
	administrador: boolean;
	demonstracao: boolean;
	config: Config;
}

export interface Progresso {
	texto: string;
}

/** Tudo o que a tela pode pedir ao processo principal. */
export interface Api {
	estado(): Promise<Estado>;
	salvarConfig(config: Partial<Config>): Promise<Config>;
	restaurarConfig(): Promise<Config>;
	discos(): Promise<Disco[]>;
	analisarLimpeza(): Promise<ItemLimpeza[]>;
	analisarGuias(): Promise<Guia[]>;
	limpar(ids: string[], semBackup: boolean): Promise<Resultado>;
	analisarExtensoes(): Promise<Extensao[]>;
	removerExtensoes(ids: string[]): Promise<Resultado>;
	analisarProgramas(): Promise<Programa[]>;
	desinstalar(ids: string[]): Promise<Resultado>;
	analisarInicializacao(): Promise<ItemInicializacao[]>;
	/** Liga ou desliga sem tirar da lista, como o Gerenciador de Tarefas. */
	mudarInicializacao(ids: string[], ativar: boolean): Promise<Resultado>;
	/** Tira o registro da inicialização, com backup. */
	removerInicializacao(ids: string[]): Promise<Resultado>;
	analisarRegistro(): Promise<ItemRegistro[]>;
	limparRegistro(ids: string[]): Promise<Resultado>;
	analisarSeguranca(): Promise<ItemSeguranca[]>;
	analisarDiscos(): Promise<AnaliseDisco[]>;
	apagarArquivos(ids: string[]): Promise<Resultado>;
	analisarAmeacas(): Promise<AnaliseAmeacas>;
	isolar(ids: string[]): Promise<Resultado>;
	/** Pede ao antivírus instalado uma verificação da memória e da inicialização. */
	verificarComAntivirus(): Promise<string>;
	abrirFerramentaMicrosoft(): Promise<void>;
	/** Abre a página do VirusTotal com o código do arquivo. O arquivo não é enviado. */
	consultarArquivo(id: string): Promise<void>;
	/** Marca como falso positivo o conteúdo exato de cada arquivo. */
	confiarEmArquivos(ids: string[], nota: string): Promise<Resultado>;
	excecoes(): Promise<Excecao[]>;
	tirarExcecao(caminho: string): Promise<void>;
	/** A pessoa diz que um item antigo, ou que apareceu sozinho, é mesmo dela. */
	confirmarExcecao(caminho: string): Promise<void>;
	analisarNavegadores(): Promise<AnaliseNavegadores>;
	/** Abre a página da extensão na loja. */
	verExtensaoNaLoja(id: string): Promise<void>;
	analisarUsb(): Promise<AnaliseUsb>;
	/** Marca como confiável e destrava. */
	permitirUsb(id: string): Promise<AnaliseUsb>;
	recusarUsb(id: string): Promise<AnaliseUsb>;
	apelidarUsb(id: string, apelido: string): Promise<AnaliseUsb>;
	esquecerUsb(id: string): Promise<AnaliseUsb>;
	abrirNoWindows(pagina: PaginaDoWindows): Promise<void>;
	analisarPrivacidade(): Promise<AnalisePrivacidade>;
	aceitarEspiao(id: string, nota: string): Promise<void>;
	tirarEspiaoAceito(id: string): Promise<void>;
	/** Abre uma busca com o nome do item, ou a página do VirusTotal com o código do arquivo. */
	pesquisarEspiao(id: string, onde: 'busca' | 'virustotal'): Promise<void>;
	/** Sorteia a palavra que a pessoa vai digitar. */
	comecarIsca(): Promise<string>;
	conferirIsca(): Promise<ResultadoIsca>;
	abrirPrivacidade(sensor: 'camera' | 'microfone'): Promise<void>;
	analisarFirewall(): Promise<AnaliseFirewall>;
	mudarRegras(ids: string[], acao: AcaoRegra): Promise<Resultado>;
	/** Liga ou desliga o firewall do Windows em um tipo de rede. */
	mudarPerfil(perfil: string, ligar: boolean): Promise<Resultado>;
	abrirFirewallWindows(): Promise<void>;
	bloqueados(): Promise<Bloqueado[]>;
	/** Descobre nome, MAC, fabricante e dono de quem apareceu na última análise do firewall. */
	identificarOrigens(): Promise<IdentidadeOrigem[]>;
	liberarIp(ip: string, confiar: boolean): Promise<Resultado>;
	esquecerBloqueado(ip: string): Promise<void>;
	registrarBloqueios(ligar: boolean): Promise<Resultado>;
	analisarRede(): Promise<AnaliseRede>;
	medirRede(): Promise<MedidaRede>;
	/** Pergunta a cada endereço da rede de casa quem está lá. */
	analisarAparelhos(): Promise<AnaliseAparelhos>;
	apelidarAparelho(id: string, apelido: string): Promise<AnaliseAparelhos>;
	marcarAparelho(id: string, situacao: 'conhecido' | 'desconhecido'): Promise<AnaliseAparelhos>;
	esquecerAparelho(id: string): Promise<AnaliseAparelhos>;
	/** Tenta as portas mais comuns de um aparelho, ou todas as 65.535, só quando a pessoa pede. */
	verPortas(id: string, completa: boolean): Promise<AnaliseAparelhos>;
	pararPortas(): Promise<void>;
	abrirRoteador(): Promise<void>;
	/** Compara os arquivos do sistema com a última vez e confere as assinaturas. */
	analisarIntegridade(): Promise<AnaliseIntegridade>;
	/** O conteúdo de agora passa a ser o certo. */
	aceitarArquivos(ids: string[]): Promise<Resultado>;
	/** Abre a janela para escolher um arquivo. Null quando a pessoa cancela. */
	vigiarArquivo(): Promise<string | null>;
	deixarDeVigiar(id: string): Promise<void>;
	pesquisarVigiado(id: string, onde: 'busca' | 'virustotal'): Promise<void>;
	abrirAjudaAntivirus(qual: 'defender' | 'kaspersky' | 'bitdefender' | 'eset'): Promise<void>;
	cortarInternet(id: string): Promise<Resultado>;
	voltarInternet(id: string): Promise<Resultado>;
	/** Barra toda conexão vinda de fora, até a pessoa desligar. */
	blindar(ligar: boolean): Promise<Resultado>;
	bloquearIp(ip: string): Promise<Resultado>;
	consultarIp(ip: string): Promise<void>;
	analisarAtualizacoes(): Promise<AnaliseAtualizacoes>;
	/** Põe na fila e volta na hora. */
	atualizar(ids: string[]): Promise<ItemFila[]>;
	filaAtualizacao(): Promise<ItemFila[]>;
	pararAtualizacao(id: string, deixarParaOFim: boolean): Promise<ItemFila[]>;
	limparFila(): Promise<ItemFila[]>;
	origemAtualizacao(id: string): Promise<OrigemAtualizacao>;
	atualizarExtensao(ids: string[]): Promise<Resultado>;
	atualizarExtensoes(): Promise<Resultado>;
	abrirWindowsUpdate(): Promise<void>;
	eventos(): Promise<Evento[]>;
	marcarEventos(ids: string[], lida: boolean): Promise<Evento[]>;
	apagarEventos(ids: string[]): Promise<Evento[]>;
	/** Para onde a pessoa clicou em uma notificação do Windows, uma vez só. */
	destino(): Promise<Destino | null>;
	erros(): Promise<ErroRegistrado[]>;
	limparErros(): Promise<void>;
	logBruto(): Promise<string>;
	/** Fecha de verdade, sem ficar ao lado do relógio. */
	sair(): Promise<void>;
	estadoVigia(): Promise<EstadoVigia>;
	/** Null quando o app já está na última versão. */
	versaoNova(procurarAgora?: boolean): Promise<VersaoNova | null>;
	abrirVersaoNova(): Promise<void>;
	pausarVigia(minutos: number): Promise<EstadoVigia>;
	verificarAgora(): Promise<void>;
	estadoCofre(): Promise<EstadoCofre>;
	/** Cria o código da primeira vez. Ele só existe na memória até a pessoa confirmar que anotou. */
	criarSenhaMestra(): Promise<string>;
	confirmarSenhaMestra(final: string): Promise<EstadoCofre>;
	abrirCofre(senha: string): Promise<EstadoCofre>;
	trancarCofre(): Promise<EstadoCofre>;
	trocarSenhaMestra(nova: string, repetida: string): Promise<EstadoCofre>;
	/** Troca o cofre por um vazio. Só como administrador e com APAGAR digitado. */
	esqueciSenhaMestra(confirmacao: string, guardar: boolean): Promise<EstadoCofre>;
	/** Soma as contas de um cofre antigo às de agora e devolve quantas entraram. */
	recuperarCofreAntigo(id: string, senha: string): Promise<number>;
	apagarCofreAntigo(id: string): Promise<EstadoCofre>;
	senhas(): Promise<Senha[]>;
	verSenha(id: string): Promise<string>;
	/** Copia e limpa a área de transferência depois de 30 segundos. */
	copiarSenha(id: string): Promise<void>;
	salvarSenha(s: SenhaNova): Promise<void>;
	excluirSenha(id: string): Promise<void>;
	verCodigos(id: string): Promise<CodigoRecuperacao[]>;
	/** Um por linha. Os que já estavam riscados continuam riscados. */
	salvarCodigos(id: string, texto: string): Promise<void>;
	riscarCodigo(id: string, posicao: number, usado: boolean): Promise<CodigoRecuperacao[]>;
	copiarCodigo(id: string, posicao: number): Promise<void>;
	gerarSenha(o: OpcoesSenha): Promise<string>;
	/** Null quando a pessoa cancela. */
	importarSenhas(): Promise<ResultadoImportacao | null>;
	/** Apaga de vez o último arquivo importado, que tem as senhas sem proteção. */
	apagarImportado(): Promise<void>;
	/** Quantas senhas guardadas aparecem em vazamentos. */
	conferirSenhas(): Promise<number>;
	conferirSenhaSolta(senha: string): Promise<number>;
	emailsVigiados(): Promise<EmailVigiado[]>;
	conferirEmail(email: string): Promise<EmailVigiado>;
	esquecerEmail(email: string): Promise<void>;
	/** Devolve null quando a pessoa cancela. */
	salvarCopiaCofre(): Promise<string | null>;
	copiaAutomatica(): Promise<CopiaAutomatica>;
	/** Abre uma janela para a pessoa escolher a pasta. */
	ligarCopiaAutomatica(): Promise<CopiaAutomatica>;
	desligarCopiaAutomatica(): Promise<CopiaAutomatica>;
	usarCopiaCofre(): Promise<ResultadoCopia | null>;
	/** Quando a cópia escolhida tem outra senha mestra. */
	juntarCopiaCofre(senha: string): Promise<ResultadoCopia>;
	/** Esconde a janela das capturas só enquanto há senhas à vista. */
	senhasNaTela(oque: 'aba' | 'codigo', sim: boolean): Promise<void>;
	analisarOtimizacao(): Promise<AnaliseOtimizacao>;
	mudarAjuste(id: string, acao: 'aplicar' | 'voltar'): Promise<Resultado>;
	ajusteNoJogo(id: string, ligar: boolean): Promise<void>;
	programaNoJogo(id: string, acao: AcaoPrograma | null): Promise<void>;
	fecharProgramas(ids: string[]): Promise<Resultado>;
	estadoJogo(): Promise<EstadoJogo>;
	ligarModoJogo(minutos: number): Promise<EstadoJogo>;
	desligarModoJogo(): Promise<EstadoJogo>;
	/** Marca o último programa em tela cheia como jogo. */
	marcarComoJogo(): Promise<EstadoJogo>;
	esquecerJogo(nome: string): Promise<EstadoJogo>;
	analisarPlacas(): Promise<EscolhaDePlaca>;
	/** Vale na próxima vez que o jogo abrir. */
	mudarPlaca(caminho: string, forte: boolean): Promise<EscolhaDePlaca>;
	adicionarJogo(): Promise<EscolhaDePlaca | null>;
	estadoMedidor(): Promise<EstadoMedidor>;
	programasParaMedir(): Promise<Jogo[]>;
	medirFps(caminho: string, segundos: number, momento: 'antes' | 'depois'): Promise<EstadoMedidor>;
	apagarMedicao(id: string): Promise<EstadoMedidor>;
	analisarDrivers(): Promise<AnaliseDrivers>;
	instalarComponentes(ids: string[]): Promise<Resultado>;
	verificarWindows(): Promise<string>;
	abrirSiteOficial(site: SiteOficial): Promise<void>;
	/** Pausa o lembrete de driver novo por 60 dias, ou para sempre. */
	responderAvisoPlaca(resposta: 'atualizado' | 'nunca' | 'voltar'): Promise<void>;
	analisarHardware(): Promise<FichaHardware>;
	analisarProblemas(): Promise<Problema[]>;
	/** Só abre endereços que estão na lista de problemas do app. */
	abrirFonte(url: string): Promise<void>;
	estadoTermico(): Promise<EstadoTermico>;
	historicoTermico(periodo: PeriodoTermico): Promise<PontoTermico[]>;
	/** Exige administrador e as senhas abertas. */
	ajustarTermica(a: AjusteTermico): Promise<EstadoTermico>;
	pararTermica(): Promise<EstadoTermico>;
	testarVentoinha(): Promise<string>;
	iniciarEstresse(alvo: AlvoEstresse, minutos: number, corte: number): Promise<EstadoTermico>;
	pararEstresse(): Promise<EstadoTermico>;
	backups(): Promise<Backup[]>;
	detalharBackup(id: string): Promise<DetalheBackup>;
	/** `confiar`: a pessoa viu a lista e aceita os itens sem prova. */
	restaurarBackup(id: string, confiar: boolean): Promise<Resultado>;
	excluirBackup(id: string): Promise<Resultado>;
	excluirVencidos(): Promise<Resultado>;
	gerarRelatorio(): Promise<string>;
	abrirPasta(qual: 'logs' | 'backups' | 'relatorios' | 'licencas'): Promise<void>;
	mostrarNoExplorador(id: string): Promise<void>;
	reabrirComoAdministrador(): Promise<void>;
	registrarErroDaTela(texto: string): Promise<void>;
}
