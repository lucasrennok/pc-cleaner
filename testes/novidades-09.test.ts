import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { proximasAcoes, type Sabido } from '../src/compartilhado/proximas.ts';
import { CONFIG_PADRAO, type NovoEvento } from '../src/compartilhado/tipos.ts';
import { pastas } from '../src/main/caminhos.ts';
import { criarCofre, lerCodigos } from '../src/main/cofre.ts';
import { garantirChave, temChave } from '../src/main/confianca.ts';
import { gravarConfig, lerConfig } from '../src/main/config.ts';
import { aceitarEspiao, espioesAceitos, semAceitos } from '../src/main/espioes.ts';
import { confiar, confirmarExcecao, deixarDeConfiar, listarExcecoes, semConhecidos } from '../src/main/excecoes.ts';
import { avaliarExtensao, extensoesNovas, lerNavegadores } from '../src/main/navegadores.ts';
import { avaliarSuporte } from '../src/main/suporte.ts';
import { criarUsb, lerLigados, type UsbBruto } from '../src/main/usb.ts';
import { procurarAba } from '../src/tela/ajuda.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

// ---------- Suporte do Windows ----------

test('suporte: Windows 10 só passa inscrito no ESU, e o 11 depende da versão', () => {
	const hoje = new Date(2026, 11, 23).getTime();
	const w = (compilacao: number, versao: string, esu: number | null = null, edicao = 'Core', agora = hoje) =>
		avaliarSuporte({ compilacao, versao, edicao, esu }, agora);
	assert.equal(w(19045, '22H2')!.situacao, 'atencao');
	assert.match(w(19045, '22H2')!.explicacao, /14\/10\/2025.*12\/10\/2027/);
	for (const esu of [3, 5]) assert.equal(w(19045, '22H2', esu)!.situacao, 'ok');
	for (const esu of [0, 1, 2]) assert.equal(w(19045, '22H2', esu)!.situacao, 'atencao');
	assert.equal(w(19045, '22H2', 3, 'Core', new Date(2027, 10, 1).getTime())!.situacao, 'atencao');
	assert.equal(w(26100, '24H2')!.situacao, 'atencao');
	assert.equal(w(26200, '25H2')!.situacao, 'ok');
	assert.equal(w(26200, '25H2', null, 'Professional', new Date(2027, 8, 1).getTime())!.situacao, 'atencao');
	// Uma versão que o app ainda não conhece é mais nova que ele.
	assert.equal(w(29999, '29H2')!.situacao, 'ok');
	assert.equal(w(26100, 'constructor')!.situacao, 'ok');
	assert.equal(w(19045, '22H2', null, 'EnterpriseS')!.situacao, 'info');
	assert.equal(w(0, ''), null);
});

// ---------- Navegadores ----------

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const OUTRO = 'ponmlkjihgfedcbaponmlkjihgfedcba';
function comExtensao(navegador: string[], id: string, manifesto: object, prefs: object = {}, arquivo = 'Secure Preferences') {
	const perfil = path.join(...navegador);
	escrever(JSON.stringify(manifesto), perfil, 'Extensions', id, '1.2.0_0', 'manifest.json');
	const p = path.join(perfil, arquivo);
	const antes = (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : { extensions: { settings: {} } }) as {
		extensions: { settings: Record<string, unknown> };
	};
	antes.extensions.settings[id] = { location: 1, from_webstore: true, path: `${id}\\1.2.0_0`, state: 1, ...prefs };
	escrever(JSON.stringify(antes), p);
}

test('navegadores: lê Chrome e Opera GX, com o nome no idioma, e ignora o que é do próprio navegador', () => {
	const chrome = [pastas.local, 'Google', 'Chrome', 'User Data', 'Default'];
	const gx = [pastas.roaming, 'Opera Software', 'Opera GX Stable'];
	comExtensao(chrome, ID, { name: '__MSG_appName__', default_locale: 'en', version: '1.2', permissions: ['storage'] });
	escrever(
		JSON.stringify({ APPNAME: { message: 'Minha Extensão' } }),
		...chrome,
		'Extensions',
		ID,
		'1.2.0_0',
		'_locales',
		'en',
		'messages.json',
	);
	comExtensao(chrome, OUTRO, { name: 'Do navegador', version: '1' }, { location: 5 });
	comExtensao(
		gx,
		ID,
		{
			name: 'Bloqueador',
			version: '2',
			host_permissions: ['<all_urls>'],
			update_url: 'https://extension-updates.opera.com/api/omaha/update/',
		},
		{ from_webstore: false, state: 0 },
		'Preferences',
	);
	const r = lerNavegadores();
	assert.deepEqual(r.navegadores, ['Google Chrome', 'Opera GX']);
	assert.deepEqual(
		r.itens.map((i) => [i.navegador, i.nome, i.nivel, i.ligada, i.origem]),
		[
			['Opera GX', 'Bloqueador', 'poder', false, 'loja'],
			['Google Chrome', 'Minha Extensão', 'ok', true, 'loja'],
		],
	);
	assert.equal(r.itens[1]!.endereco, `chrome://extensions/?id=${ID}`);
});

test('navegadores: Firefox pelo arquivo dele, com a assinatura', () => {
	escrever(
		JSON.stringify({
			addons: [
				{
					id: 'a@b',
					type: 'extension',
					location: 'app-profile',
					signedState: 2,
					active: true,
					version: '1',
					defaultLocale: { name: 'Boa' },
					userPermissions: { permissions: ['storage'], origins: [] },
				},
				{
					id: 'c@d',
					type: 'extension',
					location: 'app-profile',
					signedState: 0,
					active: true,
					version: '1',
					defaultLocale: { name: 'Ruim' },
					userPermissions: { permissions: ['cookies'], origins: ['<all_urls>'] },
				},
				{ id: 'e@f', type: 'extension', location: 'app-builtin', signedState: 2, defaultLocale: { name: 'Do Firefox' } },
				{ id: 'g@h', type: 'theme', location: 'app-profile' },
				null,
			],
		}),
		pastas.roaming,
		'Mozilla',
		'Firefox',
		'Profiles',
		'x1y2.default-release',
		'extensions.json',
	);
	assert.deepEqual(
		lerNavegadores().itens.map((i) => [i.nome, i.nivel]),
		[
			['Ruim', 'perigo'],
			['Boa', 'ok'],
		],
	);
});

test('navegadores: fora da loja é o que assusta, e não o poder', () => {
	const tudo = { permissions: ['cookies', 'debugger'], host_permissions: ['*://*/*'] };
	assert.equal(avaliarExtensao({ manifesto: tudo, origem: 'loja' }).nivel, 'poder');
	assert.equal(avaliarExtensao({ manifesto: tudo, origem: 'pasta' }).nivel, 'perigo');
	assert.equal(avaliarExtensao({ manifesto: tudo, origem: 'imposta' }).nivel, 'perigo');
	assert.equal(avaliarExtensao({ manifesto: { permissions: ['storage'] }, origem: 'outra' }).nivel, 'atencao');
	assert.match(avaliarExtensao({ manifesto: tudo, origem: 'loja' }).pode.join(), /todos os sites.*cookies.*Controlar/s);
	// Um site só não é "todos os sites".
	assert.equal(avaliarExtensao({ manifesto: { content_scripts: [{ matches: ['https://*.exemplo.com/*'] }] }, origem: 'loja' }).nivel, 'ok');
	assert.equal(avaliarExtensao({ manifesto: { content_scripts: [{ matches: ['https://*/*'] }] }, origem: 'loja' }).nivel, 'poder');
});

test('navegadores: a vigia avisa só da nova, e na primeira vez só da estranha', () => {
	const gx = [pastas.roaming, 'Opera Software', 'Opera GX Stable'];
	comExtensao(gx, ID, { name: 'Antiga', version: '1', permissions: ['storage'] });
	assert.deepEqual(extensoesNovas(), []);
	comExtensao(gx, OUTRO, { name: 'Nova', version: '1', permissions: ['storage'] });
	assert.deepEqual(
		extensoesNovas().map((e) => e.nome),
		['Nova'],
	);
	assert.deepEqual(extensoesNovas(), []);
});

// ---------- USB ----------

const parte = (id: string, classe: string, nome = 'x') => ({ id, classe, nome, fabricante: '(Fabricantes padrão)' });
const pendrive = (serie = 'SERIE1'): UsbBruto => ({
	aparelhos: [
		{
			container: '{A}',
			partes: [
				parte(`USB\\VID_0781&PID_5581\\${serie}`, 'USB', 'Dispositivo de Armazenamento em Massa USB'),
				parte(`USBSTOR\\DISK&VEN_X\\${serie}&0`, 'DiskDrive', 'SanDisk Ultra USB Device'),
			],
		},
	],
	discos: [{ id: `USBSTOR\\DISK&VEN_X\\${serie}&0`, container: '{A}', letras: 'E:', bytes: 32e9, sistema: false }],
	desligados: [],
});
const teclado = (vid = '046D', classes = ['Keyboard']): UsbBruto => ({
	aparelhos: [
		{
			container: '{B}',
			partes: [
				parte(`USB\\VID_${vid}&PID_C31C\\6&2A&0&1`, 'USB', 'Dispositivo USB Composto'),
				...classes.map((c, i) => parte(`HID\\X\\${i}`, c, 'Teclado HID')),
			],
		},
	],
	discos: [],
	desligados: [],
});
const juntar = (...b: UsbBruto[]): UsbBruto => ({
	aparelhos: b.flatMap((x) => x.aparelhos),
	discos: b.flatMap((x) => x.discos),
	desligados: [],
});
const NADA = juntar();

function montarUsb(o: { administrador?: boolean; vigiando?: boolean; travar?: boolean } = {}) {
	const eventos: NovoEvento[] = [];
	const travas: [string, boolean][] = [];
	let agoraNoPc = NADA;
	const usb = criarUsb({
		administrador: o.administrador ?? true,
		ler: async () => agoraNoPc,
		travar: async (d, sim) => (travas.push([d, sim]), { ok: true, erro: null }),
		vigiando: () => o.vigiando ?? true,
		querTravar: () => o.travar ?? true,
		anotar: (e) => eventos.push(e),
	});
	return { usb, eventos, travas, ligar: (b: UsbBruto) => ((agoraNoPc = b), usb.olhar()) };
}

test('USB: o que já estava ligado é da pessoa; pendrive novo trava, avisa e só abre quando ela permite', async () => {
	const m = montarUsb();
	await m.ligar(teclado());
	assert.deepEqual([m.eventos.length, m.travas.length], [0, 0]);
	await m.ligar(juntar(teclado(), pendrive()));
	assert.deepEqual(m.travas, [['USBSTOR\\DISK&VEN_X\\SERIE1&0', true]]);
	assert.match(m.eventos[0]!.titulo, /Pendrive ou disco novo no USB: SanDisk/);
	assert.match(m.eventos[0]!.detalhe, /travado/);
	const a = await m.usb.op.analisarUsb();
	const p = a.itens.find((i) => i.tipo === 'armazenamento')!;
	assert.deepEqual([p.travado, p.situacao, p.letras], [true, 'novo', ['E:']]);
	const depois = await m.usb.op.permitirUsb(p.id);
	assert.deepEqual(m.travas.at(-1), ['USBSTOR\\DISK&VEN_X\\SERIE1&0', false]);
	assert.equal(depois.itens.find((i) => i.id === p.id)!.travado, false);
	// Conhecido, entra sem perguntar.
	await m.ligar(teclado());
	await m.ligar(juntar(teclado(), pendrive()));
	assert.deepEqual([m.eventos.length, m.travas.length], [1, 2]);
	// Outro do mesmo modelo, com outro número, não passa por ele.
	await m.ligar(juntar(teclado(), pendrive('SERIE2')));
	assert.equal(m.eventos.length, 2);
});

test('USB: teclado nunca é travado, e o falso é acusado', async () => {
	const m = montarUsb();
	await m.ligar(NADA);
	await m.ligar(teclado());
	assert.equal(m.eventos[0]!.gravidade, 'atencao');
	await m.ligar(teclado('2341'));
	assert.equal(m.eventos[1]!.gravidade, 'perigo');
	assert.match(m.eventos[1]!.detalhe, /Arduino/);
	assert.deepEqual(m.travas, []);
	const [misto] = lerLigados({
		...pendrive(),
		aparelhos: [
			{
				container: '{A}',
				partes: [parte('USB\\VID_1234&PID_0001\\S', 'USB'), parte('HID\\1', 'Keyboard'), parte('USBSTOR\\D\\1', 'DiskDrive')],
			},
		],
	});
	assert.match(misto!.motivos.join(), /teclado e pendrive/);
});

test('USB: sem administrador ou com a trava desligada, só avisa; com a vigia desligada, nem avisa', async () => {
	for (const o of [{ administrador: false }, { travar: false }]) {
		const m = montarUsb(o);
		await m.ligar(NADA);
		await m.ligar(pendrive(`S${JSON.stringify(o).length}`));
		assert.deepEqual([m.travas.length, m.eventos.length], [0, 1], JSON.stringify(o));
		assert.match(m.eventos[0]!.detalhe, /Não abra arquivos/);
	}
	const m = montarUsb({ vigiando: false });
	await m.ligar(pendrive('QUIETO'));
	assert.deepEqual([m.travas.length, m.eventos.length], [0, 0]);
});

test('USB: o disco do Windows nunca é travado, e sair do app solta o que ele travou', async () => {
	const m = montarUsb();
	await m.ligar(NADA);
	const doSistema = pendrive('WINDOWS');
	doSistema.discos[0]!.sistema = true;
	await m.ligar(doSistema);
	assert.deepEqual(m.travas, []);
	await m.ligar(pendrive('OUTRO'));
	assert.equal(m.travas.length, 1);
	assert.deepEqual(await m.usb.soltarTudo(), []);
	assert.equal(m.travas.at(-1)![1], false);
	assert.ok((await m.usb.op.analisarUsb()).itens.every((i) => !i.travado));
});

test('USB: um conhecido que passa a agir como teclado volta a ser suspeito', async () => {
	const m = montarUsb();
	await m.ligar(pendrive());
	await m.ligar(NADA);
	const virou = pendrive();
	(virou.aparelhos[0]!.partes as unknown[]).push(parte('HID\\K', 'Keyboard'));
	await m.ligar(virou);
	assert.equal(m.eventos[0]!.gravidade, 'perigo');
	assert.equal(m.travas.length, 1);
});

test('USB: hub e aparelho de dentro do notebook não entram, e lixo não quebra', () => {
	assert.deepEqual(
		lerLigados({
			aparelhos: [{ container: '{H}', partes: parte('USB\\VID_05E3&PID_0610\\5&1', 'USB', 'Hub') }],
			discos: [],
			desligados: [],
		}),
		[],
	);
	assert.deepEqual(lerLigados({} as never), []);
	assert.deepEqual(lerLigados({ aparelhos: null, discos: null } as never), []);
});

// ---------- Listas de confiança ----------

const arquivoDeExcecoes = () => path.join(pastas.dados, 'excecoes.json');
const lerExcecoes = () => JSON.parse(fs.readFileSync(arquivoDeExcecoes(), 'utf8')) as Record<string, unknown>[];
const ameaca = (caminho: string) =>
	({ id: 'x', nome: 'x', caminho, nivel: 'alto', motivos: ['m'], onde: [], bytes: 1, aberto: false, bloqueio: null }) as never;

test('falso positivo: só vale o que passou pelo app', async () => {
	const bom = escrever('bom', pc.raiz, 'bom.exe');
	const mau = escrever('mau', pc.raiz, 'mau.exe');
	await confiar({ caminho: bom, motivos: ['m'] });
	assert.deepEqual(await semConhecidos([ameaca(bom)]), []);
	// O vírus copia o item bom e troca o caminho e o código pelos dele.
	const { createHash } = await import('node:crypto');
	const forjado = { ...lerExcecoes()[0], caminho: mau, codigo: createHash('sha256').update('mau').digest('hex') };
	fs.writeFileSync(arquivoDeExcecoes(), JSON.stringify([...lerExcecoes(), forjado]));
	assert.equal((await semConhecidos([ameaca(mau)])).length, 1);
	assert.deepEqual(
		listarExcecoes().map((e) => e.situacao),
		[undefined, 'intrusa'],
	);
	// Mexer na lista por outro motivo não dá selo ao intruso.
	await confiar({ caminho: bom, motivos: ['m'] });
	assert.equal(listarExcecoes().find((e) => e.caminho === mau)!.situacao, 'intrusa');
	deixarDeConfiar(mau);
	assert.deepEqual(
		listarExcecoes().map((e) => e.caminho),
		[bom],
	);
});

test('falso positivo: itens de uma versão antiga pedem para confirmar, uma vez', async () => {
	const meu = escrever('meu', pc.raiz, 'meu.exe');
	fs.writeFileSync(arquivoDeExcecoes(), JSON.stringify([{ caminho: meu, codigo: 'a'.repeat(64), motivos: ['m'], quando: 1, nota: 'uso' }]));
	assert.equal(temChave(), false);
	assert.deepEqual(
		listarExcecoes().map((e) => e.situacao),
		['antiga'],
	);
	assert.equal(temChave(), true);
	assert.equal((await semConhecidos([ameaca(meu)])).length, 1);
	await confirmarExcecao(meu);
	assert.deepEqual(
		listarExcecoes().map((e) => [e.situacao, e.nota]),
		[[undefined, 'uso']],
	);
	assert.deepEqual(await semConhecidos([ameaca(meu)]), []);
	await assert.rejects(confirmarExcecao('C:\\nada.exe'), /não está mais/);
});

test('o que a pessoa disse conhecer também tem selo, e não serve em outra lista', async () => {
	const e = {
		id: 'controle:x',
		tipo: 'controle',
		nome: 'x',
		caminho: '',
		assinante: 'Y',
		certeza: 'conhecido',
		nivel: 'atencao',
		texto: '',
		aberto: false,
	} as const;
	await aceitarEspiao(e, '');
	assert.deepEqual(await semAceitos([e]), []);
	const arq = path.join(pastas.dados, 'espioes-aceitos.json');
	const [item] = JSON.parse(fs.readFileSync(arq, 'utf8')) as Record<string, unknown>[];
	fs.writeFileSync(arq, JSON.stringify([{ ...item, id: 'mineracao:x' }]));
	assert.equal(espioesAceitos()[0]!.situacao, 'intrusa');
	assert.equal((await semAceitos([{ ...e, id: 'mineracao:x' }])).length, 1);
	garantirChave();
});

// ---------- Códigos de recuperação ----------

test('códigos: entende como cada site mostra', () => {
	const so = (t: string) => lerCodigos(t).map((c) => c.codigo);
	assert.deepEqual(so('1. 1234 5678\n2. 8765 4321'), ['1234 5678', '8765 4321']);
	assert.deepEqual(so('12345-67890   abcde-fghij\n- zzzz-yyyy'), ['12345-67890', 'abcde-fghij', 'zzzz-yyyy']);
	assert.deepEqual(so('☐ a1b2c3d4, e5f6g7h8;a1b2c3d4'), ['a1b2c3d4', 'e5f6g7h8']);
	assert.deepEqual(so(' \n\n a \n'), []);
	// Um código que começa com número não perde o começo.
	assert.deepEqual(so('12 345 678'), ['12 345 678']);
	assert.equal(lerCodigos('x'.repeat(1e6)).length, 1);
	assert.equal(lerCodigos(Array.from({ length: 500 }, (_, i) => `codigo-${i}`).join('\n')).length, 50);
});

test('códigos: ficam cifrados, sobrevivem a editar a conta e vão junto na cópia', async () => {
	const forca = { N: 2 ** 15, r: 8, p: 1 };
	const c = criarCofre(() => 5, undefined, forca);
	const senha = c.criar();
	await c.confirmar(senha.slice(-5));
	c.salvar({ nome: 'E-mail', usuario: 'a', site: '', notas: '', senha: 'uma senha boa 77' });
	const { id } = c.listar()[0]!;
	c.salvarCodigos(id, 'SEGREDO-1\nSEGREDO-2\nSEGREDO-3');
	c.riscarCodigo(id, 1, true);
	c.salvar({ id, nome: 'E-mail novo', usuario: 'a', site: '', notas: '', senha: '' });
	assert.deepEqual(c.listar()[0]!.codigos, { total: 3, livres: 2 });
	c.salvarCodigos(id, 'SEGREDO-2\nSEGREDO-4');
	assert.deepEqual(c.codigos(id), [
		{ codigo: 'SEGREDO-2', usado: true },
		{ codigo: 'SEGREDO-4', usado: false },
	]);
	for (const n of fs.readdirSync(pastas.dados)) assert.ok(!fs.readFileSync(path.join(pastas.dados, n), 'utf8').includes('SEGREDO'), n);
	assert.ok(!JSON.stringify(c.listar()).includes('SEGREDO'), 'a lista de contas não leva os códigos');
	assert.throws(() => c.riscarCodigo(id, 9, true), /não está mais/);
	const copia = path.join(pc.raiz, 'copia.cofre');
	c.salvarCopia(copia);
	c.salvarCodigos(id, '');
	await c.juntarCopia(copia, null);
	assert.equal(c.codigos(id).length, 2);
	c.trancar();
	assert.throws(() => c.codigos(id), /trancadas/);
});

// ---------- Painel, busca e modo ----------

const base: Sabido = { vigia: true };
test('próximas ações: o urgente vem primeiro, e um PC em dia não inventa tarefa', () => {
	assert.deepEqual(
		proximasAcoes(base).map((a) => a.id),
		['analisar'],
	);
	const emDia: Sabido = {
		vigia: true,
		limpeza: [],
		seguranca: [],
		ameacas: { itens: [], antivirus: [], sistema: [], verificados: 9 },
		backups: [],
	};
	assert.deepEqual(proximasAcoes(emDia), []);
	const ruim = proximasAcoes({
		...emDia,
		vigia: false,
		seguranca: [
			{ nome: 'SMB1', situacao: 'atencao', valor: '', explicacao: '' },
			{ nome: 'Antivírus', situacao: 'atencao', valor: '', explicacao: '' },
		],
		backups: [{ venceEm: 1 }] as never,
	});
	assert.deepEqual(
		ruim.map((a) => a.id),
		['defesa:Antivírus', 'defesas', 'backups', 'vigia'],
	);
	assert.equal(ruim[0]!.urgente, true);
});

test('modo simples: só para quem é novo; quem já usava continua vendo tudo', () => {
	assert.deepEqual([lerConfig().modo, lerConfig().comecou], ['simples', false]);
	fs.writeFileSync(path.join(pastas.dados, 'config.json'), JSON.stringify({ tema: 'claro', vigia: true }));
	assert.deepEqual([lerConfig().modo, lerConfig().comecou], ['completo', true]);
	assert.equal(gravarConfig({ modo: 'simples' }).modo, 'simples');
	assert.equal(gravarConfig({ destaque: 'x' as never, tema: 'contraste' }).destaque, CONFIG_PADRAO.destaque);
	assert.equal(lerConfig().tema, 'contraste');
});

test('busca: sem nada digitado mostra tudo, e texto enorme não trava', () => {
	const nomes = new Proxy({}, { get: (_a, k) => String(k) }) as never;
	assert.ok(procurarAba('', nomes).length >= 22);
	assert.equal(procurarAba('Pendrívê', nomes)[0], 'usb');
	const t = Date.now();
	procurarAba('a b '.repeat(20_000), nomes);
	assert.ok(Date.now() - t < 1500);
});

// ---------- O que apareceu no uso real ----------

test('navegadores: o Opera GX guarda a lista com outro nome', () => {
	const gx = [pastas.roaming, 'Opera Software', 'Opera GX Stable', 'Default'];
	comExtensao(gx, ID, { name: 'Do Opera', version: '1', permissions: ['storage'] });
	comExtensao(gx, OUTRO, { name: 'Interna', version: '1' }, { location: 5 });
	const p = path.join(...gx, 'Secure Preferences');
	const { extensions } = JSON.parse(fs.readFileSync(p, 'utf8')) as { extensions: { settings: Record<string, { path: string }> } };
	// O caminho também pode vir inteiro.
	extensions.settings[ID]!.path = path.join(...gx, 'Extensions', ID, '1.2.0_0');
	fs.writeFileSync(p, JSON.stringify({ extensions: { opsettings: extensions.settings } }));
	assert.deepEqual(
		lerNavegadores().itens.map((i) => [i.navegador, i.perfil, i.nome, i.origem, i.ligada]),
		[['Opera GX', 'Principal', 'Do Opera', 'loja', true]],
	);
});

test('navegadores: se a lista não for entendida, os arquivos de cada extensão bastam', () => {
	const gx = [pastas.roaming, 'Opera Software', 'Opera GX Stable', 'Default'];
	const loja = 'https://clients2.google.com/service/update2/crx';
	escrever(JSON.stringify({ name: 'Da loja', version: '1', update_url: loja }), ...gx, 'Extensions', ID, '1.0_0', 'manifest.json');
	escrever(JSON.stringify({ name: 'Sem loja', version: '1' }), ...gx, 'Extensions', OUTRO, '1.0_0', 'manifest.json');
	escrever('{"extensions":{"outronome":{}}}', ...gx, 'Secure Preferences');
	assert.deepEqual(
		lerNavegadores().itens.map((i) => [i.nome, i.origem]),
		[
			['Sem loja', 'outra'],
			['Da loja', 'loja'],
		],
	);
});

test('navegadores: aprender a ler mais um navegador não vira um aviso por extensão antiga', () => {
	const chrome = [pastas.local, 'Google', 'Chrome', 'User Data', 'Default'];
	const gx = [pastas.roaming, 'Opera Software', 'Opera GX Stable', 'Default'];
	comExtensao(chrome, ID, { name: 'Antiga', version: '1' });
	// Como a 0.8.0 deixou: só o Chrome anotado.
	fs.writeFileSync(path.join(pastas.dados, 'extensoes-do-navegador.json'), JSON.stringify([`Google Chrome:Principal:${ID}`]));
	comExtensao(gx, ID, { name: 'Do Opera', version: '1' });
	assert.deepEqual(extensoesNovas(), []);
	comExtensao(gx, OUTRO, { name: 'Nova', version: '1' });
	assert.deepEqual(
		extensoesNovas().map((e) => e.nome),
		['Nova'],
	);
});
