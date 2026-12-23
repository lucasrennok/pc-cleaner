import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Ameaca } from '../src/compartilhado/tipos.ts';
import { avaliarArquivo } from '../src/main/ameacas.ts';
import { fonteTrocada, lerOrigem, lerVersao } from '../src/main/atualizacoes.ts';
import { anotarBloqueio, anotarLiberacao, ehConfiavel, listarBloqueados } from '../src/main/bloqueados.ts';
import { pastas } from '../src/main/caminhos.ts';
import { criarCofre } from '../src/main/cofre.ts';
import { limparErros, listarErros } from '../src/main/erros.ts';
import { avaliarPrivacidade, type PrivacidadeBruta } from '../src/main/espioes.ts';
import { anotarEvento, apagarEventos, lerEventos, marcarEventos } from '../src/main/eventos.ts';
import { confiar, deixarDeConfiar, listarExcecoes, semConhecidos } from '../src/main/excecoes.ts';
import { criarFila, limparSaida, type FerramentasFila } from '../src/main/fila-atualizacao.ts';
import { avaliarRegra } from '../src/main/firewall.ts';
import { lerContas, lerCsv, siteDe } from '../src/main/importar-senhas.ts';
import { avaliarExtensao, consultarLoja, maisNova } from '../src/main/loja-vscode.ts';
import { Esperado, registrarErro, textoDoErro } from '../src/main/log.ts';
import { ehZen2, geracaoIntel, problemasDoPc, type ExtraDoPc } from '../src/main/problemas.ts';
import { criarTravas } from '../src/main/travas.ts';
import { conferirEmail, validarEmail, vezesVazada } from '../src/main/vazamentos.ts';
import type { HardwareBruto } from '../src/main/ficha.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
beforeEach(() => (pc = pcFalso()));
afterEach(() => pc.desfazer());

// ---------- Erros ----------

test('erros: explica os que apareceram de verdade e guarda o texto técnico', () => {
	const semRede = Object.assign(new TypeError('fetch failed'), {
		cause: Object.assign(new Error('getaddrinfo ENOTFOUND endoflife.date'), { code: 'ENOTFOUND' }),
	});
	assert.match(textoDoErro(semRede), /^Sem internet/);
	assert.match(textoDoErro(new Error('Exceção de HRESULT: 0x8024402C')), /^Sem internet.*0x8024402C/);
	assert.match(textoDoErro(new Error('0x8a150011 : Installer hash does not match')), /não é o esperado/);
	assert.equal(textoDoErro(new Error('Dê um nome para a conta')), 'Dê um nome para a conta');

	registrarErro('atualizações, Fim do suporte', semRede);
	registrarErro('atualizações, Fim do suporte', semRede);
	registrarErro('ler sensores', new Error('algo novo'));
	registrarErro('limpar', new Esperado('Espere terminar: x'));
	const lista = listarErros();
	assert.deepEqual(
		lista.map((e) => [e.onde, e.vezes]),
		[
			['ler sensores', 1],
			['atualizações, Fim do suporte', 2],
		],
	);
	assert.match(lista[1]!.detalhe, /ENOTFOUND endoflife\.date/);
	assert.equal(lista[0]!.titulo, 'algo novo');
	limparErros();
	assert.deepEqual(listarErros(), []);
});

// ---------- Notificações ----------

test('notificações: ficam até serem apagadas, e as antigas ganham o que faltava', () => {
	escrever(
		'{"quando":1,"tipo":"atualizacao","gravidade":"info","titulo":"WinRAR atualizado","detalhe":"x"}\nlixo\n',
		pastas.dados,
		'eventos.jsonl',
	);
	const [antiga] = lerEventos();
	assert.deepEqual([antiga!.lida, antiga!.aba, antiga!.alvo], [false, 'atualizacoes', '']);
	const nova = anotarEvento({ tipo: 'ataque', gravidade: 'info', titulo: 'Endereço bloqueado', detalhe: '', alvo: '203.0.113.9' });
	assert.deepEqual(
		lerEventos().map((e) => e.titulo),
		['Endereço bloqueado', 'WinRAR atualizado'],
	);
	marcarEventos([nova.id], true);
	const doDisco = fs
		.readFileSync(path.join(pastas.dados, 'eventos.jsonl'), 'utf8')
		.trim()
		.split('\n')
		.map((l) => JSON.parse(l) as { titulo: string; lida: boolean });
	assert.deepEqual(
		doDisco.map((e) => [e.titulo, e.lida]),
		[
			['WinRAR atualizado', false],
			['Endereço bloqueado', true],
		],
	);
	apagarEventos([antiga!.id]);
	assert.deepEqual(
		lerEventos().map((e) => e.id),
		[nova.id],
	);
});

// ---------- Travas ----------

const pausa = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));

test('travas: áreas diferentes andam juntas, a mesma área avisa na hora', async () => {
	const { exclusivo } = criarTravas();
	let soltar = () => {};
	const atualizacao = exclusivo('atualização de Git', ['programas'], () => new Promise<void>((ok) => (soltar = ok)));
	await pausa();
	assert.equal(await exclusivo('inicialização', ['registro'], async () => 'passou'), 'passou');
	await assert.rejects(
		exclusivo('desinstalação', ['programas'], async () => {}),
		/Espere terminar: atualização de Git/,
	);
	soltar();
	await atualizacao;
	assert.equal(await exclusivo('desinstalação', ['programas'], async () => 'agora sim'), 'agora sim');
});

test('travas: pedir uma trava de dentro de outra é recusado, porque travaria para sempre', async () => {
	const { exclusivo } = criarTravas();
	await assert.rejects(
		exclusivo('a', ['arquivos'], () => exclusivo('b', ['arquivos'], async () => {}, true)),
		/chamado de dentro/,
	);
	assert.equal(await exclusivo('c', ['arquivos'], async () => 1), 1);
});

test('travas: quem espera não é passado para trás por quem chega depois', async () => {
	const { exclusivo } = criarTravas();
	const ordem: string[] = [];
	const fazer = (n: string) => async () => {
		await pausa(1);
		ordem.push(n);
	};
	const grande = [exclusivo('1', ['arquivos'], fazer('1'), true), exclusivo('grande', ['arquivos', 'registro'], fazer('grande'), true)];
	// Sem a fila, estas pequenas ocupariam "registro" sem parar, e a grande nunca entraria.
	const pequenas = Array.from({ length: 20 }, (_, i) => exclusivo(`p${i}`, ['registro'], fazer(`p${i}`), true));
	await Promise.all([...grande, ...pequenas]);
	assert.deepEqual(ordem.slice(0, 3), ['1', 'grande', 'p0']);
});

// ---------- Fila de atualizações ----------

const programa = (id: string) => ({ id, nome: id, pacote: `Ed.${id}`, de: '1.0', para: '2.0' });
function filaFalsa(resto: Partial<FerramentasFila> = {}) {
	const chamadas: string[] = [];
	const fins = new Map<string, (codigo: number) => void>();
	const falas = new Map<string, (t: string) => void>();
	const fila = criarFila({
		exclusivo: criarTravas().exclusivo,
		instalar(pacote, aoFalar) {
			chamadas.push(`instalar ${pacote}`);
			falas.set(pacote, aoFalar);
			let acabar: (r: { codigo: number; saida: string }) => void;
			const fim = new Promise<{ codigo: number; saida: string }>((ok) => (acabar = ok));
			fins.set(pacote, (codigo) => acabar({ codigo, saida: 'fim' }));
			return { fim, parar: async () => (chamadas.push(`matar ${pacote}`), acabar({ codigo: 1, saida: '' })) };
		},
		versaoInstalada: async () => '1.0',
		instalarVersao: async (p, v) => void chamadas.push(`voltar ${p} ${v}`),
		aoTerminar: (i) => chamadas.push(`${i.nome} ${i.estado}`),
		...resto,
	});
	return {
		fila,
		chamadas,
		fim: (p: string, c = 0) => (fins.get(`Ed.${p}`)!(c), pausa(5)),
		falar: (p: string, t: string) => falas.get(`Ed.${p}`)!(t),
	};
}

test('fila: um por vez, um erro não para os outros, e repetir não duplica', async () => {
	const { fila, chamadas, fim } = filaFalsa();
	fila.adicionar([programa('a'), programa('b')]);
	fila.adicionar([programa('b'), programa('c')]);
	await pausa(5);
	assert.deepEqual(
		fila.estado().map((i) => [i.id, i.estado]),
		[
			['a', 'baixando'],
			['b', 'esperando'],
			['c', 'esperando'],
		],
	);
	await fim('a', 1618);
	await fim('b');
	await fim('c');
	await fila.terminou();
	assert.deepEqual(chamadas, ['instalar Ed.a', 'a falhou', 'instalar Ed.b', 'b feito', 'instalar Ed.c', 'c feito']);
	assert.match(fila.estado()[0]!.texto, /Outra instalação está em andamento/);
	fila.limpar();
	assert.deepEqual(fila.estado(), []);
});

test('fila: pular para o atual e segue, e só põe a versão antiga se o programa sumiu', async () => {
	const some = filaFalsa({ versaoInstalada: async (p) => (p === 'Ed.a' ? null : '1.0') });
	some.fila.adicionar([programa('a'), programa('b'), programa('c')]);
	await pausa(5);
	some.falar('a', 'Baixando https://x\nHash do instalador verificado\n');
	assert.equal(some.fila.estado()[0]!.estado, 'instalando');
	await some.fila.parar('a');
	await pausa(5);
	assert.ok(some.chamadas.includes('voltar Ed.a 1.0'));
	assert.equal(some.fila.estado()[0]!.estado, 'parado');
	await some.fila.parar('b');
	await pausa(5);
	assert.ok(!some.chamadas.includes('voltar Ed.b 1.0'));
	await some.fim('c');
	await some.fila.terminou();
	assert.deepEqual(
		some.fila.estado().map((i) => i.estado),
		['parado', 'parado', 'feito'],
	);
});

test('fila: adiar manda para o fim, e o último da fila não volta a começar sozinho', async () => {
	const { fila, chamadas, fim } = filaFalsa();
	fila.adicionar([programa('a'), programa('b')]);
	await pausa(5);
	await fila.parar('a', true);
	await pausa(5);
	assert.deepEqual(
		fila.estado().map((i) => i.id),
		['b', 'a'],
	);
	await fim('b');
	await pausa(5);
	assert.equal(chamadas.filter((c) => c === 'instalar Ed.a').length, 2);
	await fila.parar('a', true);
	await fila.terminou();
	assert.equal(fila.estado().at(-1)!.estado, 'parado');
});

test('winget: tira as barras de progresso, lê versão, origem e catálogo trocado', () => {
	assert.equal(limparSaida('Baixando\r\n  ██████▒▒▒  1 MB\r  -\r\nHash verificado\r\n'), 'Baixando\nHash verificado');
	const lista = 'Nome   ID        Versão Fonte\r\n-----------------------------\r\nGit    Git.Git   2.45.1 winget\r\n';
	assert.equal(lerVersao(lista, 'Git.Git'), '2.45.1');
	assert.equal(lerVersao('Nenhum pacote encontrado', 'Git.Git'), null);
	assert.equal(
		fonteTrocada(
			'Nome   Argumento\n-----\nmsstore https://storeedgefd.dsx.mp.microsoft.com/v9.0\nwinget  https://cdn.winget.microsoft.com/cache',
		),
		null,
	);
	assert.equal(fonteTrocada('winget  https://mau.exemplo/cache'), 'https://mau.exemplo/cache');
	const o = lerOrigem(
		`Encontrado Git [Git.Git]\nVersão: 2.46\nEditor: The Git Development Community\nPágina Inicial: https://gitforwindows.org/\nInstalador:\n  URL do Instalador: https://github.com/git-for-windows/git/x.exe\n  SHA256 do Instalador: ${'ab'.repeat(32)}\n`,
	);
	assert.deepEqual(o, {
		editor: 'The Git Development Community',
		site: 'https://gitforwindows.org/',
		arquivo: 'https://github.com/git-for-windows/git/x.exe',
		codigo: 'ab'.repeat(32),
		mesmoSite: false,
	});
});

// ---------- Ameaças e firewall ----------

test('falso positivo: vale só para aquele conteúdo e aqueles sinais', async () => {
	const caminho = escrever('programa bom', pastas.casa, 'Downloads', 'ferramenta.exe');
	const a = {
		id: '1',
		nome: 'ferramenta.exe',
		caminho,
		nivel: 'medio',
		motivos: ['Sinal A'],
		onde: [],
		bytes: 1,
		aberto: false,
		bloqueio: null,
	} satisfies Ameaca;
	await confiar(a);
	assert.deepEqual(await semConhecidos([a]), []);
	assert.equal((await semConhecidos([{ ...a, motivos: ['Sinal A', 'Sinal novo'] }])).length, 1);
	fs.writeFileSync(caminho, 'agora com vírus');
	const [volta] = await semConhecidos([a]);
	assert.equal(volta!.nivel, 'alto');
	assert.match(volta!.motivos[0]!, /^Mudou desde/);
	fs.rmSync(caminho);
	assert.equal((await semConhecidos([a])).length, 1);
	deixarDeConfiar(caminho.toUpperCase());
	assert.deepEqual(listarExcecoes(), []);
	escrever('[{"caminho":"C:\\\\x","codigo":"curto","motivos":[],"quando":1},{}]', pastas.dados, 'excecoes.json');
	assert.deepEqual(listarExcecoes(), []);
});

test('ameaças: arquivos do próprio Windows e assinatura ilegível não são acusados', () => {
	Object.assign(pastas, { windows: 'C:\\Windows' });
	const driver = { caminho: 'C:\\Windows\\System32\\drivers\\x.sys', onde: ['driver'], processos: [], bytes: 1, assinante: '' };
	assert.equal(avaliarArquivo({ ...driver, assinatura: 'NotSigned', doWindows: true }), null);
	assert.equal(avaliarArquivo({ ...driver, assinatura: 'UnknownError' }), null);
	assert.equal(avaliarArquivo({ ...driver, assinatura: 'NotSigned', doWindows: false })?.nivel, 'alto');
	assert.equal(avaliarArquivo({ ...driver, assinatura: 'HashMismatch', doWindows: true })?.nivel, 'alto');
});

test('firewall: separa TCP de UDP e sabe quando a regra vale em rede pública', () => {
	const regra = (resto: string) =>
		avaliarRegra('x', `v2.31|Action=Allow|Active=TRUE|Dir=In|App=C:\\Program Files\\AnyDesk.exe|Name=AnyDesk|${resto}`, () => true)!;
	assert.deepEqual([regra('Protocol=6|').protocolo, regra('Protocol=17|').protocolo], ['TCP', 'UDP']);
	assert.equal(regra('Protocol=6|').publica, true);
	assert.equal(regra('Protocol=6|Profile=Private|Profile=Domain|').publica, false);
	assert.deepEqual(regra('Protocol=6|Profile=Private|').motivos, []);
});

test('bloqueados: ficam na lista depois de liberados, por 30 dias, e o conhecido não sai', () => {
	const DIA = 86_400_000;
	const t = Date.now();
	anotarBloqueio('203.0.113.1', { motivo: 'enxurrada', sozinho: true, ate: t + 1 }, t);
	anotarBloqueio('203.0.113.2', { motivo: 'você', sozinho: false, ate: null }, t);
	// Ao abrir, o app solta só os temporários.
	anotarLiberacao(undefined, false, t);
	assert.deepEqual(
		listarBloqueados(t).map((b) => [b.ip, b.liberadoEm !== null]),
		[
			['203.0.113.2', false],
			['203.0.113.1', true],
		],
	);
	anotarLiberacao('203.0.113.2', true, t);
	assert.equal(ehConfiavel('203.0.113.2'), true);
	assert.deepEqual(
		listarBloqueados(t + 31 * DIA).map((b) => b.ip),
		['203.0.113.2'],
	);
	anotarBloqueio('203.0.113.2', { motivo: 'de novo', sozinho: false, ate: null }, t);
	assert.deepEqual([listarBloqueados(t)[0]!.vezes, ehConfiavel('203.0.113.2')], [2, false]);
});

// ---------- Espiões ----------

test('espiões: acha controle remoto, mineração e filtro de teclado, e ignora o que é normal', () => {
	Object.assign(pastas, { windows: 'C:\\Windows' });
	const limpo: PrivacidadeBruta = {
		usos: [],
		processos: [{ pid: 1, nome: 'chrome.exe', caminho: 'C:\\Program Files\\Google\\Chrome\\chrome.exe', minera: false }],
		programas: ['Material Escolar', 'Google Chrome'],
		servicos: [],
		filtros: [{ nome: 'HKKbdFltr', caminho: 'C:\\x.sys', assinatura: { situacao: 'Valid', dono: 'CLEVO CO.' } }],
		ganchos: [],
		senhasDoWindows: ['scecli', 'kerberos'].map((nome) => ({ nome, caminho: '', assinatura: null })),
		login: { shell: 'explorer.exe', entrada: 'C:\\Windows\\system32\\userinit.exe,' },
		conexoes: [{ pid: 1, ip: '192.168.0.9', porta: 3333 }],
	};
	assert.deepEqual(avaliarPrivacidade(limpo), { completo: false, usos: [], itens: [] });
	const { itens, usos } = avaliarPrivacidade({
		...limpo,
		usos: [
			{ recurso: 'webcam', programa: 'C:\\Apps\\Zoom.exe', inicio: 5, fim: 0, emUso: true },
			{ recurso: 'webcam', programa: 'C:\\Apps\\Zoom.exe', inicio: 1, fim: 2, emUso: false },
			{ recurso: 'microphone', programa: 'Microsoft.WindowsCamera_8wekyb3d8bbwe', inicio: 1, fim: 2, emUso: false },
		],
		processos: [
			...limpo.processos,
			{ pid: 2, nome: 'AnyDesk.exe', caminho: 'C:\\Program Files (x86)\\AnyDesk\\AnyDesk.exe', minera: false },
			{ pid: 3, nome: 'atualizador.exe', caminho: 'C:\\Users\\Ana\\atualizador.exe', minera: true },
		],
		programas: ['AnyDesk', 'mSpy'],
		filtros: [{ nome: 'teclas', caminho: 'C:\\t.sys', assinatura: null }],
		senhasDoWindows: ['scecli', 'ladrao'].map((nome) => ({ nome, caminho: '', assinatura: null })),
		login: { shell: 'explorer.exe, C:\\x.exe', entrada: 'C:\\Windows\\system32\\userinit.exe,' },
	});
	assert.deepEqual(itens.map((i) => `${i.tipo} ${i.nome}`).sort(), [
		'controle AnyDesk',
		'mineracao atualizador',
		'senha ladrao',
		'senha Área de trabalho trocada',
		'teclado teclas',
		'vigilancia mSpy',
	]);
	assert.equal(itens.find((i) => i.nome === 'AnyDesk')!.aberto, true);
	assert.deepEqual(
		usos.map((u) => [u.programa, u.sensor, u.emUso]),
		[
			['Zoom', 'camera', true],
			['WindowsCamera', 'microfone', false],
		],
	);
});

// ---------- VS Code ----------

test('extensões: marca maliciosa, fora da loja, pouco usada e com versão nova', async () => {
	const ext = (editor: string, nome: string, versao: string, instalacoes: number, verificado: boolean, pre = false) => ({
		publisher: { publisherName: editor, isDomainVerified: verificado },
		extensionName: nome,
		lastUpdated: new Date().toISOString(),
		versions: [{ version: versao, properties: pre ? [{ key: 'Microsoft.VisualStudio.Code.PreRelease', value: 'true' }] : [] }],
		statistics: [{ statisticName: 'install', value: instalacoes }],
	});
	const c = await consultarLoja(['a.boa'], async (url) =>
		url.includes('extensionquery')
			? Response.json({
					results: [
						{
							extensions: [
								ext('A', 'boa', '2.10.0', 900_000, true),
								ext('B', 'nova', '1.0.0', 50, false),
								ext('P', 'pre', '9.0.0', 1e6, true, true),
							],
						},
					],
				})
			: Response.json({ malicious: ['Mau.ladrao'] }),
	);
	const m = { executa: true, sempre: false, deFora: false };
	assert.deepEqual(avaliarExtensao('A.boa', '2.9.0', m, c), { nivel: 'ok', motivos: [], nova: '2.10.0' });
	assert.equal(avaliarExtensao('p.pre', '8.0.0', m, c).nova, null);
	assert.equal(avaliarExtensao('b.nova', '1.0.0', m, c).nivel, 'avaliar');
	assert.equal(avaliarExtensao('b.nova', '1.0.0', { ...m, executa: false }, c).nivel, 'ok');
	assert.equal(avaliarExtensao('mau.ladrao', '1.0.0', m, c).nivel, 'perigo');
	assert.equal(avaliarExtensao('sumiu.daqui', '1.0.0', m, c).nivel, 'perigo');
	assert.equal(avaliarExtensao('a.boa', '1.0.0', m, null).nivel, 'semdados');
	assert.deepEqual([maisNova('1.10.0', '1.9.9'), maisNova('1.0.0', '1.0.0'), maisNova('', '1.0.0')], [true, false, false]);
});

// ---------- Vazamentos ----------

test('vazamentos: da senha só saem 5 letras do código, e do e-mail só avisa o novo', async () => {
	const urls: string[] = [];
	const n = await vezesVazada(
		'password',
		async (url) => (urls.push(url), new Response('0000000000000000000000000000000000A:3\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:52256179')),
	);
	assert.equal(n, 52256179);
	assert.deepEqual(urls, ['https://api.pwnedpasswords.com/range/5BAA6']);
	const sites =
		(...nomes: string[]) =>
		async () =>
			Response.json({
				ExposedBreaches: {
					breaches_details: nomes.map((breach) => ({
						breach,
						domain: 'x.com',
						xposed_date: '2020',
						xposed_data: 'Email addresses;Passwords',
						password_risk: 'easytocrack',
					})),
				},
			});
	const um = await conferirEmail(' Ana@Exemplo.com ', sites('Um'));
	assert.deepEqual(
		[um.item.email, um.item.vazamentos[0]!.dados, um.item.vazamentos[0]!.senha],
		['ana@exemplo.com', ['e-mail', 'senha'], true],
	);
	const dois = await conferirEmail('ana@exemplo.com', sites('Um', 'Dois'));
	assert.deepEqual(
		dois.novos.map((v) => v.onde),
		['Dois'],
	);
	assert.deepEqual((await conferirEmail('ana@exemplo.com', async () => Response.json({ ExposedBreaches: null }))).item.vazamentos, []);
	for (const ruim of ['', 'ana', 'a@b', 'a@b.com?x=1', 'a b@c.com', '../x@y.com/..'])
		assert.throws(() => validarEmail(ruim), /válido/, ruim);
	await assert.rejects(
		conferirEmail('ana@exemplo.com', async () => new Response('', { status: 429 })),
		/limite/,
	);
});

// ---------- Importar senhas ----------

test('importar: entende os formatos dos navegadores, com aspas e quebras de linha', () => {
	assert.deepEqual(lerCsv('a,"b,""c""\nd"\r\ne,\n\n'), [
		['a', 'b,"c"\nd'],
		['e', ''],
	]);
	const chrome = lerContas(
		'\uFEFFname,url,username,password,note\ngoogle.com,https://accounts.google.com/x,ana,"a,b""c",\nsem senha,https://x.com,ana,,\n',
	);
	assert.deepEqual([chrome.contas.length, chrome.invalidas, chrome.contas[0]!.senha], [1, 1, 'a,b"c']);
	const firefox = lerContas('"url","username","password","httpRealm"\n"https://www.exemplo.com","ana","s1",""');
	assert.equal(firefox.contas[0]!.nome, 'exemplo.com');
	assert.throws(() => lerContas('a,b\n1,2'), /não é uma exportação/);
	assert.equal(siteDe('https://www.Exemplo.com/login?x=1'), 'exemplo.com');
});

test('importar: repetir não duplica, e senha diferente entra como outra conta', async () => {
	const c = criarCofre(() => 10, Date.now, { N: 2 ** 15, r: 8, p: 1 });
	await c.confirmar(c.criar().slice(-5));
	c.salvar({ nome: 'Exemplo', site: 'exemplo.com', usuario: 'Ana', notas: '', senha: 's1' });
	const conta = (site: string, senha: string) => ({ nome: site, site: `https://www.${site}/login`, usuario: 'ana', senha, notas: '' });
	const contas = [conta('exemplo.com', 's1'), conta('exemplo.com', 's2'), conta('outro.com', 's3'), conta('outro.com', 's3')];
	assert.deepEqual(c.importar(contas), { iguais: 2, importadas: 2, comOutraSenha: 1 });
	assert.deepEqual(c.importar(contas), { iguais: 4, importadas: 0, comOutraSenha: 0 });
	assert.equal(c.listar().length, 3);
	assert.deepEqual(await c.conferirVazadas(async (s) => (s === 's3' ? 7 : 0)), ['outro.com']);
	assert.equal(c.listar().find((s) => s.nome === 'outro.com')!.vazada, 7);
	c.trancar();
	assert.throws(() => c.importar(contas), /trancadas/);
});

// ---------- Problemas do hardware ----------

test('problemas conhecidos: só os das peças que o PC tem, e todos com o que fazer ou sem pendência', () => {
	const h = (nome: string, resto: Partial<HardwareBruto> = {}): HardwareBruto => ({
		pc: { fabricante: 'X', modelo: 'Y', notebook: false },
		placaMae: { fabricante: 'X', modelo: 'Y', versao: '' },
		bios: { fabricante: '', versao: '1', data: '2026-06-01' },
		windows: { nome: 'Windows 11', versao: '', arquitetura: '' },
		processadores: [{ nome, fabricante: '', nucleos: 1, threads: 1, mhz: 1, soquete: '', l2: 0, l3: 0, descricao: '' }],
		pentes: [],
		encaixes: 0,
		videos: [],
		telas: [],
		discos: [],
		redes: [],
		sons: [],
		bateria: null,
		isolamento: false,
		...resto,
	});
	const x: ExtraDoPc = { secureBoot: false, certificados: '', ultimaAtualizacao: null, drivers: [], clevo: false };
	const agora = Date.UTC(2026, 11, 22);
	const ids = (a: HardwareBruto, b: Partial<ExtraDoPc> = {}) => problemasDoPc(a, { ...x, ...b }, agora).map((p) => p.id);
	assert.deepEqual(ids(h('Intel(R) Core(TM) i5-12500H')), []);
	assert.deepEqual(ids(h('Intel(R) Core(TM) i5-10500H CPU @ 2.50GHz')), ['downfall']);
	assert.deepEqual(ids(h('Intel(R) Core(TM) i9-14900K')), ['vmin']);
	assert.deepEqual(ids(h('Intel(R) Core(TM) i9-13900HX')), []);
	assert.deepEqual(ids(h('AMD Ryzen 7 4800H with Radeon Graphics')), ['zenbleed']);
	const g5 = h('Intel(R) Core(TM) i5-10500H', {
		pc: { fabricante: 'GIGABYTE', modelo: 'G5 KC', notebook: true },
		windows: { nome: 'Microsoft Windows 10 Home', versao: '', arquitetura: '' },
		videos: ['NVIDIA GeForce RTX 3060 Laptop GPU', 'Intel(R) UHD Graphics'].map((nome) => ({
			nome,
			fabricante: '',
			versao: '',
			data: null,
			memoria: 0,
		})),
	});
	const achados = problemasDoPc(
		g5,
		{ ...x, clevo: true, secureBoot: true, certificados: 'Updated', drivers: [{ arquivo: 'RTCore64.sys', caminho: '', versao: '' }] },
		agora,
	);
	assert.deepEqual(achados.map((p) => p.id).sort(), [
		'clevo-boot-guard',
		'downfall',
		'g5-calor',
		'optimus-zero',
		'rtcore',
		'secure-boot-2026',
		'windows-10',
	]);
	assert.equal(achados[0]!.id, 'windows-10');
	for (const p of achados) {
		assert.ok(p.situacao === 'ok' || p.solucao.length, p.id);
		assert.ok(p.fontes.length, p.id);
		for (const [, url] of p.fontes) assert.equal(new URL(url).protocol, 'https:');
	}
	assert.deepEqual([geracaoIntel('i7-9750H'), geracaoIntel('i7-1165G7'), geracaoIntel('Ryzen 5')], [9, 11, null]);
	assert.deepEqual(
		[ehZen2('AMD Ryzen 5 3600'), ehZen2('AMD Ryzen 5 3500U'), ehZen2('AMD Ryzen 5 5600X'), ehZen2('AMD Ryzen 5 5500U')],
		[true, false, false, true],
	);
});
