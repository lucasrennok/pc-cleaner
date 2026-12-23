import {
	app,
	BrowserWindow,
	dialog,
	ipcMain,
	Menu,
	nativeImage,
	nativeTheme,
	Notification,
	safeStorage,
	session,
	shell,
	Tray,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_PADRAO, TAMANHOS, type Api, type Config, type Destino } from '../compartilhado/tipos.ts';
import { criarAbridor } from './abrir-site.ts';
import { criarOficina, fecharOficina, firmarPastas, opcaoPerigosa } from './ambiente.ts';
import { criarAparelhos } from './aparelhos.ts';
import { criarArquivosVigiados } from './arquivos-vigiados.ts';
import { carregar } from './carga.ts';
import { arquivoLog, pastaBackups, pastaRelatorios, pastas } from './caminhos.ts';
import { criarProtegidos } from './cofre-e-termica.ts';
import { gravarConfig, lerConfig } from './config.ts';
import { garantirChave } from './confianca.ts';
import { conversar } from './conversa.ts';
import { buscarFalso, criarDemonstracao } from './demonstracao.ts';
import { limitarProcessador } from './energia.ts';
import { limparPassagem, processosAbertos, rodar, script } from './executar.ts';
import { quemDisputa } from './disputa.ts';
import { ehConfiavel } from './bloqueados.ts';
import { limparErros, lerLogBruto, listarErros } from './erros.ts';
import { espioesAceitos } from './espioes.ts';
import { anotarEvento } from './eventos.ts';
import { listarExcecoes } from './excecoes.ts';
import { guardado, textos, usarCadeado } from './guardar.ts';
import { abrirJanelaDeEstresse } from './janela-estresse.ts';
import { registrarErro, registrarInfo, textoDoErro } from './log.ts';
import { extensoesNovas } from './navegadores.ts';
import { criarDesempenho } from './operacoes-desempenho.ts';
import { criarProtecao } from './operacoes-protecao.ts';
import { criarOperacoes } from './operacoes.ts';
import type { DiscoBruto } from './saude-discos.ts';
import { criarHardwareFalso } from './sensores-falsos.ts';
import type { PedidoSensor, RespostaSensor } from './termica.ts';
import { usarSelo } from './selo.ts';
import { criarTravas } from './travas.ts';
import { criarUsb, type UsbBruto } from './usb.ts';
import { criarProcuraDeVersao, paginaDaVersao } from './versao.ts';
import { vscodeComoAdministrador } from './vscode.ts';
import { criarVigia, type Retrato } from './vigia.ts';

// Fora do Windows, ou com --demo, o app mostra dados inventados e não mexe em nada.
const demonstracao = process.platform !== 'win32' || process.argv.includes('--demo');

// A tela é toda local, então o Chromium não precisa de internet. Quem fala com fora é só o processo principal,
// nos endereços listados no README.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('no-proxy-server');

// Uma opção na linha de comando não pode abrir a tela por fora nem trocar partes do app.
if (app.isPackaged && opcaoPerigosa(process.argv.slice(1))) app.exit(1);
if (process.platform === 'win32') firmarPastas();

app.setPath('userData', demonstracao ? path.join(app.getPath('temp'), 'pc-cleaner-demo') : path.join(pastas.local, 'PC Cleaner'));
pastas.dados = app.getPath('userData');
pastas.documentos = app.getPath('documents');
pastas.baixados = app.getPath('downloads');
pastas.mesa = app.getPath('desktop');
pastas.scripts = app.isPackaged ? path.join(process.resourcesPath, 'ps') : path.join(app.getAppPath(), 'src', 'ps');
pastas.trabalhador = path.join(import.meta.dirname, 'trabalhador.cjs').replace('app.asar', 'app.asar.unpacked');
fs.mkdirSync(pastas.dados, { recursive: true });

process.on('uncaughtException', (erro) => registrarErro('erro inesperado', erro));
process.on('unhandledRejection', (erro) => registrarErro('erro inesperado', erro));

let janela: BrowserWindow | null = null;
let bandeja: Tray | null = null;
/** Devolve ao PC tudo o que o app mudou só enquanto estava aberto. */
let encerrar: (() => Promise<void>) | null = null;
const avisar = (texto: string) => janela?.webContents.send('progresso', { texto });

/** S-1-16-12288 é o nível de integridade "alto", que só programas abertos como administrador têm. */
async function ehAdministrador() {
	if (demonstracao) return false;
	try {
		return (await rodar(path.join(pastas.windows, 'System32', 'whoami.exe'), ['/groups'])).saida.includes('S-1-16-12288');
	} catch {
		return false;
	}
}

/** Na demonstração o aviso só aparece se pedido, para dar para ver como fica. */
const versaoFalsa = () =>
	process.argv.includes('--versao-nova') ? { versao: '9.9.9', quando: '2026-12-22', notas: '', temInstalador: true } : null;

const FUNDO = { escuro: '#14222b', claro: '#f2f5f6' };
const aplicarTema = (c: Config) => {
	nativeTheme.themeSource = c.tema === 'sistema' ? 'system' : c.tema === 'claro' ? 'light' : 'dark';
};

const aplicarTamanho = () => janela?.webContents.setZoomFactor(lerConfig().tamanho / 100);
/** Ctrl com +, - ou 0, como nos navegadores. A escolha fica guardada. */
function mudarTamanho(e: Electron.Event, t: Electron.Input) {
	if (t.type !== 'keyDown' || !t.control || t.alt || !['+', '=', '-', '0'].includes(t.key)) return;
	e.preventDefault();
	const i = TAMANHOS.findIndex((x) => x === lerConfig().tamanho);
	const novo = t.key === '0' ? 100 : TAMANHOS[Math.min(TAMANHOS.length - 1, Math.max(0, i + (t.key === '-' ? -1 : 1)))]!;
	gravarConfig({ tamanho: novo });
	aplicarTamanho();
	janela?.webContents.send('config');
}

/** Com versão nova, o ícone da barra de tarefas e o do relógio ganham um ponto. */
let temVersaoNova = false;
const icone = (nome = temVersaoNova ? 'icone-novo.png' : 'icone.png') => path.join(app.getAppPath(), 'recursos', nome);
function marcarIcones() {
	janela?.setIcon(icone());
	janela?.setOverlayIcon(temVersaoNova ? nativeImage.createFromPath(icone('ponto.png')) : null, temVersaoNova ? 'Há uma versão nova' : '');
	bandeja?.setImage(nativeImage.createFromPath(icone()).resize({ width: 32, height: 32 }));
}

/** Tranca as senhas e diz se o app deve continuar ao lado do relógio. */
let aoFechar: (() => boolean) | null = null;
/** A pessoa escolheu sair, ou o Windows está desligando: a janela fecha de verdade. */
let saindo = false;
/** Escondida, a janela guarda as análises. Depois de meia hora é descartada, para liberar memória. */
const ESCONDIDA_POR = 30 * 60_000;
let descartar: NodeJS.Timeout | null = null;
/** Quando a tela caiu pela última vez, para não ficar reabrindo sem parar. */
let telaCaiu = 0;

/** Para onde levar a pessoa quando ela clica em uma notificação do Windows. */
let destinoPendente: Destino | null = null;
function abrirEm(destino?: Destino) {
	destinoPendente = destino ?? null;
	abrirJanela();
	if (destino) janela?.webContents.send('ir');
}

function abrirJanela() {
	if (descartar) clearTimeout(descartar);
	descartar = null;
	if (janela) {
		if (!janela.isVisible()) janela.show();
		if (janela.isMinimized()) janela.restore();
		janela.focus();
		return;
	}
	janela = new BrowserWindow({
		width: 1240,
		height: 800,
		minWidth: 900,
		minHeight: 600,
		show: false,
		title: 'PC Cleaner',
		icon: icone(),
		backgroundColor: nativeTheme.shouldUseDarkColors ? FUNDO.escuro : FUNDO.claro,
		webPreferences: {
			preload: path.join(import.meta.dirname, 'preload.cjs'),
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			// O corretor baixaria um dicionário do Google e leria o que é digitado.
			spellcheck: false,
		},
	});
	janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	janela.webContents.on('will-navigate', (e) => e.preventDefault());
	janela.webContents.on('before-input-event', mudarTamanho);
	janela.webContents.on('did-finish-load', aplicarTamanho);
	// Se a tela cair, por falta de memória ou defeito do driver de vídeo, abre outra no lugar da janela em branco.
	janela.webContents.on('render-process-gone', (_e, d) => {
		if (d.reason === 'clean-exit' || saindo) return;
		registrarErro('a tela parou', new Error(`${d.reason}, código ${d.exitCode}`));
		janela?.destroy();
		if (Date.now() - telaCaiu > 60_000) abrirJanela();
		telaCaiu = Date.now();
	});
	janela.once('ready-to-show', () => {
		janela?.show();
		marcarIcones();
	});
	janela.on('closed', () => (janela = null));
	janela.on('query-session-end', () => (saindo = true));
	janela.on('close', (e) => {
		const ficar = aoFechar?.() ?? false;
		if (saindo || !ficar) return;
		e.preventDefault();
		janela?.hide();
		descartar = setTimeout(() => janela?.destroy(), ESCONDIDA_POR);
	});
	void janela.loadFile(path.join(import.meta.dirname, 'index.html'));
}

/** Abre junto com o Windows, já escondido ao lado do relógio. */
function ajustarInicio(c: Config) {
	if (demonstracao) return;
	const args = app.isPackaged ? ['--oculto'] : [`"${app.getAppPath()}"`, '--oculto'];
	app.setLoginItemSettings({
		openAtLogin: (c.vigia || c.detectarJogos || c.ficarNaBandeja) && c.iniciarComWindows,
		path: process.execPath,
		args,
	});
}

async function iniciar() {
	Menu.setApplicationMenu(null);
	// A tela não precisa de câmera, microfone, localização nem notificações. Só de copiar texto.
	session.defaultSession.setPermissionRequestHandler((_w, p, responder) => responder(p === 'clipboard-sanitized-write'));
	session.defaultSession.setSpellCheckerEnabled(false);
	session.defaultSession.setPermissionCheckHandler((_w, p) => p === 'clipboard-sanitized-write');
	aplicarTema(lerConfig());
	// Cifra com a conta do Windows (DPAPI): outra pessoa, ou o arquivo levado para outro PC, não lê.
	if (safeStorage.isEncryptionAvailable() && !demonstracao)
		usarCadeado({
			fechar: (t) => safeStorage.encryptString(t).toString('base64'),
			abrir: (t) => safeStorage.decryptString(Buffer.from(t, 'base64')),
		});
	limparPassagem();
	const administrador = await ehAdministrador();
	vscodeComoAdministrador(administrador);
	usarSelo(null, administrador);
	if (administrador) {
		await criarOficina(rodar).catch((erro) => registrarErro('proteger a pasta de trabalho', erro));
		await script<{ selo: string }>('selo').then(
			(r) => usarSelo(Buffer.from(r.selo, 'base64'), true),
			(erro) => registrarErro('ler o selo dos backups', erro),
		);
	}
	const { exclusivo } = criarTravas();
	const { op, pontoDeRestauracao, caminhoDoItem, cuidarDosVencidos, analises } = criarOperacoes({ administrador, avisar, exclusivo });
	const abrirSite = criarAbridor({
		administrador,
		abrir: (url) => shell.openExternal(url),
		// Entre aspas, porque sem elas o Explorador trata = e , como opções dele e abre uma pasta no lugar da página.
		peloExplorador: async (url) => void (await rodar(path.join(pastas.windows, 'explorer.exe'), [`"${url}"`], true)),
		noEdge: () => lerConfig().navegador === 'edge',
		anotar: registrarInfo,
	});
	const protecao = criarProtecao({ administrador, avisar, exclusivo, analises, abrirSite });

	const notificar = (title: string, body: string, destino?: Destino | 'versao') => {
		const n = new Notification({ title, body, icon: icone() });
		n.on('click', () => (destino === 'versao' ? void abrirVersaoNova() : abrirEm(destino)));
		n.show();
	};
	const escolherArquivo = async (title: string, extensions?: string[]) => {
		const opcoes = { title, properties: ['openFile' as const], filters: extensions ? [{ name: 'Programas', extensions }] : [] };
		const { filePaths } = janela ? await dialog.showOpenDialog(janela, opcoes) : await dialog.showOpenDialog(opcoes);
		return filePaths[0] ?? null;
	};
	const vigiados = criarArquivosVigiados({
		ler: (assinar) => script('vigiados', { assinar }),
		antivirus: protecao.antivirus,
		abrirSite,
		escolherArquivo: () => escolherArquivo('Escolher um arquivo para vigiar'),
		anotar: (e) => vigia.contar(e),
		avisar,
	});
	const aparelhos = criarAparelhos({
		roteador: protecao.enderecoDoRoteador,
		procurar: (entrada) => script('aparelhos', entrada),
		abrirSite,
		anotar: (e) => vigia.contar(e),
		avisar,
	});
	const usb = criarUsb({
		administrador,
		ler: () => script<UsbBruto>('usb'),
		travar: (disco, travar) => script('usb-travar', { disco, travar }),
		vigiando: () => lerConfig().vigia && lerConfig().vigiar.usb,
		querTravar: () => lerConfig().travarPendrive,
		anotar: (e) => vigia.contar(e),
	});
	const protegidos = criarProtegidos({
		config: lerConfig,
		janela: () => janela,
		notificar,
		anotar: anotarEvento,
		copiarEscondido: !demonstracao,
		...(demonstracao ? { buscar: buscarFalso } : {}),
		hardware: demonstracao
			? criarHardwareFalso()
			: {
					administrador,
					abrirSensores: () => {
						const c = conversar('sensores');
						return { pedir: (p: PedidoSensor) => c.pedir(p) as Promise<RespostaSensor>, fechar: c.fechar };
					},
					limitarProcessador,
					disputam: async () => quemDisputa(await processosAbertos()),
					carregar: (alvo) => carregar(alvo, { exe: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] }),
				},
	});
	const desempenho = criarDesempenho({
		administrador,
		config: lerConfig,
		avisar,
		exclusivo,
		abrirSite,
		escolherPrograma: () => escolherArquivo('Escolher o jogo', ['exe']),
		notificar,
		anotar: anotarEvento,
		analises,
		pontoDeRestauracao,
	});
	encerrar = async () => {
		await protegidos.encerrar();
		if (!demonstracao) await desempenho.encerrar();
		if (!demonstracao) for (const aviso of await usb.soltarTudo()) registrarErro('destravar pendrive', new Error(aviso));
		fecharOficina();
	};

	const vigia = criarVigia({
		config: lerConfig,
		administrador,
		retrato: () => script<Retrato>('retrato'),
		medirRede: protecao.op.medirRede,
		procurarAtaque: protecao.procurarAtaque,
		bloquearIp: protecao.bloquearIp,
		ehConfiavel,
		liberarIp: async (ip) => void (await protecao.liberarTemporarios(ip)),
		avaliarArquivos: protecao.avaliarArquivos,
		analisarAtualizacoes: protecao.op.analisarAtualizacoes,
		analisarPrivacidade: protecao.analisarPrivacidade,
		procurarVazamentos: protegidos.procurarVazamentos,
		avisoPlaca: desempenho.avisoPlaca,
		vigiarArquivos: vigiados.vigiar,
		vigiarAparelhos: aparelhos.vigiar,
		extensoesNovas,
		vigiarUsb: usb.olhar,
		intrusos: protecao.intrusos,
		lerDiscos: async () => [await script<DiscoBruto[] | DiscoBruto>('saude-discos')].flat(),
		anotar: anotarEvento,
		notificar,
	});

	/** Sem a exclusão automática, cada backup vencido é avisado uma vez, e quem decide é a pessoa. */
	const avisados = guardado('vencidos-avisados.json', textos);
	async function avisarVencidos() {
		try {
			const todos = await cuidarDosVencidos();
			const novos = todos.filter((b) => !avisados.ler().includes(b.id));
			if (!novos.length) return;
			avisados.gravar(todos.map((b) => b.id));
			const titulo = novos.length === 1 ? 'Um backup passou da validade' : `${novos.length} backups passaram da validade`;
			const detalhe = `${novos
				.map((b) => b.titulo)
				.join(', ')
				.slice(0, 300)}. Nada foi apagado: escolha na aba Backups.`;
			const alvo = novos[0]!.titulo;
			anotarEvento({ tipo: 'backup', gravidade: 'info', titulo, detalhe, alvo });
			if (lerConfig().notificar) notificar(titulo, detalhe, { aba: 'backups', alvo });
		} catch (erro) {
			registrarErro('conferir backups vencidos', erro);
		}
	}

	const versao = criarProcuraDeVersao({
		atual: app.getVersion(),
		ligada: () => lerConfig().procurarVersoes,
		aoAchar: (v) => {
			anotarEvento({
				tipo: 'app',
				gravidade: 'info',
				titulo: `PC Cleaner ${v.versao} disponível`,
				detalhe: `Clique para abrir a página: ${paginaDaVersao(v).slice(8)}`,
				alvo: 'versao-nova',
			});
			if (lerConfig().notificar) notificar(`PC Cleaner ${v.versao} disponível`, 'Clique para ver o que mudou e baixar.', 'versao');
		},
	});
	async function procurarVersao(ja = false) {
		const v = await versao.procurar(ja);
		if (temVersaoNova !== (v !== null)) {
			temVersaoNova = v !== null;
			marcarIcones();
			ajustarBandeja();
		}
		return v;
	}
	async function abrirVersaoNova() {
		const v = versao.atual();
		if (v) await abrirSite(paginaDaVersao(v));
	}

	/** Ícone ao lado do relógio. Existe por padrão, e some se a pessoa desligar tudo o que fica em segundo plano. */
	function ajustarBandeja() {
		const { vigia: comVigia, detectarJogos, ficarNaBandeja } = lerConfig();
		if (!comVigia && !detectarJogos && !ficarNaBandeja && !protegidos.ocupado() && !desempenho.jogoLigado()) {
			bandeja?.destroy();
			bandeja = null;
			return;
		}
		if (!bandeja) {
			bandeja = new Tray(nativeImage.createFromPath(icone()).resize({ width: 32, height: 32 }));
			bandeja.on('click', () => abrirJanela());
		}
		const pausada = vigia.estado().pausadaAte;
		bandeja.setToolTip(
			!comVigia
				? 'PC Cleaner'
				: pausada
					? `PC Cleaner: vigia pausada até ${new Date(pausada).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}`
					: 'PC Cleaner: vigia ligada',
		);
		bandeja.setContextMenu(
			Menu.buildFromTemplate([
				...(temVersaoNova ? [{ label: 'Baixar versão nova', click: () => void abrirVersaoNova() }] : []),
				{ label: 'Abrir PC Cleaner', click: () => abrirJanela() },
				...(comVigia
					? [
							{ label: 'Verificar agora', click: () => void vigia.rodada(true) },
							pausada ? { label: 'Retomar vigia', click: () => pausar(0) } : { label: 'Pausar por 1 hora', click: () => pausar(60) },
						]
					: []),
				desempenho.jogoLigado()
					? { label: 'Desligar modo jogo', click: () => void desempenho.op.desligarModoJogo().then(ajustarBandeja) }
					: { label: 'Ligar modo jogo', click: () => void desempenho.op.ligarModoJogo(lerConfig().minutosJogo).then(ajustarBandeja) },
				{ type: 'separator' },
				{ label: 'Sair do PC Cleaner', click: () => app.quit() },
			]),
		);
	}

	function pausar(minutos: number) {
		vigia.pausar(minutos);
		ajustarBandeja();
	}

	/** O Windows avisa toda janela quando algo é ligado no USB. Uma janela vazia e escondida ouve isso sem gastar nada. */
	let ouvinte: BrowserWindow | null = null;
	function ouvirUsb(ligar: boolean) {
		if (process.platform !== 'win32') return;
		if (!ligar) {
			ouvinte?.destroy();
			ouvinte = null;
			return;
		}
		if (ouvinte) return;
		ouvinte = new BrowserWindow({ show: false, width: 1, height: 1, skipTaskbar: true });
		let espera: NodeJS.Timeout | undefined;
		const WM_DEVICECHANGE = 0x0219;
		ouvinte.hookWindowMessage(WM_DEVICECHANGE, () => {
			clearTimeout(espera);
			// Um aparelho só dispara vários avisos seguidos.
			espera = setTimeout(() => void usb.olhar().catch((erro) => registrarErro('olhar o USB', erro)), 800);
		});
	}

	function aplicarConfig(c: Config) {
		aplicarTema(c);
		aplicarTamanho();
		if (!demonstracao) {
			ajustarInicio(c);
			vigia.ajustar();
			desempenho.ajustarDetector();
			ajustarBandeja();
			ouvirUsb(c.vigia && c.vigiar.usb);
		}
		return c;
	}

	const api: Api = {
		...(demonstracao ? criarDemonstracao(avisar) : { ...op, ...protecao.op, ...desempenho.op, ...vigiados.op, ...aparelhos.op, ...usb.op }),
		...protegidos.op,
		destino: async () => {
			const d = destinoPendente;
			destinoPendente = null;
			return d;
		},
		erros: async () => listarErros(),
		limparErros: async () => limparErros(),
		logBruto: async () => lerLogBruto(),
		sair: async () => app.quit(),
		gerarRelatorio: async () => {
			if (demonstracao) throw new Error('A demonstração não gera relatório');
			const pontos = protegidos.termica.historico('semana');
			const { ultimoEstresse: estresse } = protegidos.termica.estado();
			if (pontos.length) analises.temperaturas = { pontos, estresse };
			return op.gerarRelatorio();
		},
		estado: async () => ({ versao: app.getVersion(), administrador, demonstracao, config: lerConfig() }),
		salvarConfig: async (mudancas) => aplicarConfig(gravarConfig(mudancas)),
		restaurarConfig: async () => {
			const { modo, comecou } = lerConfig();
			return aplicarConfig(gravarConfig({ ...CONFIG_PADRAO, modo, comecou }));
		},
		estadoVigia: async () => (demonstracao ? { ligada: lerConfig().vigia, pausadaAte: null, ultima: {} } : vigia.estado()),
		pausarVigia: async (minutos) => {
			if (!demonstracao) pausar(Number(minutos) || 0);
			return vigia.estado();
		},
		versaoNova: async (ja) => (demonstracao ? versaoFalsa() : procurarVersao(ja === true)),
		abrirVersaoNova,
		verificarAgora: async () => {
			if (!demonstracao) await vigia.rodada(true);
		},
		abrirPasta: async (qual) => {
			if (qual === 'logs') {
				if (!fs.existsSync(arquivoLog())) registrarInfo('arquivo de log criado');
				shell.showItemInFolder(arquivoLog());
				return;
			}
			if (qual === 'licencas') {
				const onde = app.isPackaged ? process.resourcesPath : import.meta.dirname;
				shell.showItemInFolder(path.join(onde, 'LICENCAS-DE-TERCEIROS.txt'));
				return;
			}
			const pasta = qual === 'backups' ? pastaBackups() : pastaRelatorios();
			fs.mkdirSync(pasta, { recursive: true });
			await shell.openPath(pasta);
		},
		mostrarNoExplorador: async (id) => {
			const caminho = caminhoDoItem(id);
			if (caminho) shell.showItemInFolder(caminho);
		},
		registrarErroDaTela: async (texto) => registrarErro('tela', String(texto).slice(0, 4000)),
		reabrirComoAdministrador: async () => {
			if (demonstracao) throw new Error('Na demonstração não há o que liberar');
			const args = app.isPackaged ? '' : `"${app.getAppPath()}"`;
			app.releaseSingleInstanceLock();
			const { ok } = await script<{ ok: boolean }>('reabrir-admin', { exe: process.execPath, args });
			if (!ok) {
				app.requestSingleInstanceLock();
				throw new Error('O Windows não liberou o acesso de administrador');
			}
			app.quit();
		},
	};

	ipcMain.handle('api', async (evento, metodo: unknown, ...args: unknown[]) => {
		if (evento.senderFrame !== janela?.webContents.mainFrame) throw new Error('Origem desconhecida');
		if (typeof metodo !== 'string' || !Object.hasOwn(api, metodo)) throw new Error('Operação desconhecida');
		try {
			const f = api[metodo as keyof Api] as (...a: unknown[]) => Promise<unknown>;
			return { ok: true, valor: await f(...args) };
		} catch (erro) {
			registrarErro(metodo, erro);
			return { ok: false, erro: textoDoErro(erro) };
		}
	});

	// Dá o selo aos itens que vieram de uma versão antiga, antes que algo se misture com eles.
	if (!demonstracao) {
		listarExcecoes();
		espioesAceitos();
		garantirChave();
	}
	const jaExplicou = guardado('bandeja.json', (b) => b === true);
	aoFechar = () => {
		protegidos.trancar();
		if (demonstracao) return false;
		ajustarBandeja();
		if (bandeja && !saindo && !jaExplicou.ler()) {
			jaExplicou.gravar(true);
			notificar('O PC Cleaner continua aqui', 'Ele fica ao lado do relógio. Para sair de vez, clique nele com o botão direito.');
		}
		return bandeja !== null;
	};
	if (!demonstracao) {
		aplicarConfig(lerConfig());
		// O que ficou mudado de uma vez em que o app ou o PC fechou no meio.
		limitarProcessador(null).catch((erro) => registrarErro('devolver o limite do processador', erro));
		// Sem internet não é erro: tenta de novo na próxima volta.
		const conferir = () => void procurarVersao().catch((erro) => registrarInfo(`versão nova: ${textoDoErro(erro)}`));
		conferir();
		setInterval(conferir, 3_600_000);
		protegidos.conferirCopia();
		setInterval(protegidos.conferirCopia, 600_000);
		desempenho.recuperar().catch((erro) => registrarErro('desfazer o modo jogo', erro));
	}
	if (!process.argv.includes('--oculto') || !bandeja) abrirJanela();
	registrarInfo(`aberto, versão ${app.getVersion()}${administrador ? ', como administrador' : ''}`);
	if (!demonstracao) {
		// Uma depois da outra, porque só uma mudança pode acontecer por vez.
		if (administrador) await protecao.liberarTemporarios().catch((erro) => registrarErro('liberar bloqueios antigos', erro));
		await avisarVencidos();
		setInterval(() => void avisarVencidos(), 6 * 3_600_000);
	}
}

if (process.argv.includes('--estresse-placa')) abrirJanelaDeEstresse();
else if (app.requestSingleInstanceLock()) {
	app.setAppUserModelId('io.github.lucasrennok.pc-cleaner');
	app.on('second-instance', () => abrirJanela());
	// Depois de descartada a janela escondida, sobra só o ícone ao lado do relógio, que gasta bem menos memória.
	app.on('window-all-closed', () => {
		if (!bandeja) app.quit();
	});
	app.on('before-quit', (e) => {
		saindo = true;
		if (!encerrar) return;
		e.preventDefault();
		const terminar = encerrar;
		encerrar = null;
		// Espera a ventoinha, o clock e o modo jogo voltarem, mas nunca prende o app aberto.
		void Promise.race([terminar(), new Promise((ok) => setTimeout(ok, 20_000))])
			.catch((erro) => registrarErro('encerrar', erro))
			.finally(() => app.quit());
	});
	void app.whenReady().then(iniciar);
} else app.quit();
