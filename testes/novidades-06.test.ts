import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Espiao } from '../src/compartilhado/tipos.ts';
import { criarAbridor } from '../src/main/abrir-site.ts';
import { ALTO_DESEMPENHO, avaliarEnergia, type EstadoWindows } from '../src/main/ajustes.ts';
import { pastas } from '../src/main/caminhos.ts';
import { criarCofre } from '../src/main/cofre.ts';
import {
	aceitarEspiao,
	avaliarPrivacidade,
	espioesAceitos,
	paraAssinar,
	semAceitos,
	tirarEspiaoAceito,
	type PrivacidadeBruta,
} from '../src/main/espioes.ts';
import { guardadoCifrado, usarCadeado } from '../src/main/guardar.ts';
import { criarPalavra, procurarIsca, temPalavra } from '../src/main/isca.ts';
import { codigoDe, scriptProprio } from '../src/main/integridade.ts';
import { fabricanteDoMac, identificarLocal, lerBloqueios, lerDono } from '../src/main/origens.ts';
import { porqueSemControle, type RespostaSensor } from '../src/main/termica.ts';
import { conferirEmail, emailsVigiados } from '../src/main/vazamentos.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
let relogio = 0;
let trancou = 0;
beforeEach(() => {
	pc = pcFalso();
	relogio = 1_000_000;
	trancou = 0;
});
afterEach(() => {
	usarCadeado(null);
	pc.desfazer();
});

// ---------- Cofre ----------

const novo = () =>
	criarCofre(
		() => 10,
		() => relogio,
		{ N: 2 ** 15, r: 8, p: 1 },
		() => trancou++,
	);
const arquivo = () => path.join(pastas.dados, 'senhas.cofre');
const conta = (nome: string, senha = `Segred0-${nome}-forte`, notas = '') => ({
	nome,
	usuario: `ana.${nome}@example.com`,
	site: `${nome}.example.com`,
	notas,
	senha,
});
async function criado() {
	const c = novo();
	const codigo = c.criar();
	await c.confirmar(codigo.slice(-5));
	return { c, codigo };
}
const resumo = (c: Awaited<ReturnType<typeof criado>>['c']) =>
	c
		.listar()
		.map((s) => `${s.nome}=${c.ver(s.id)}`)
		.sort();

test('juntar uma cópia: soma as novas, não repete as iguais e nunca troca nem perde uma senha daqui', async () => {
	const { c } = await criado();
	c.salvar(conta('banco'));
	c.salvar(conta('jogo'));
	const copia = path.join(pc.raiz, 'copia.cofre');
	c.salvarCopia(copia);
	// Depois da cópia, uma senha mudou, uma conta saiu e outra entrou.
	const id = (n: string) => c.listar().find((s) => s.nome === n)!.id;
	c.salvar({ ...conta('jogo', 'NovaSenha-do-jogo-7'), id: id('jogo') });
	c.excluir(id('banco'));
	c.salvar(conta('email'));
	assert.deepEqual(await c.juntarCopia(copia, null), { iguais: 0, importadas: 2, comOutraSenha: 1 });
	const depois = ['banco=Segred0-banco-forte', 'email=Segred0-email-forte', 'jogo=NovaSenha-do-jogo-7', 'jogo=Segred0-jogo-forte'];
	assert.deepEqual(resumo(c), depois);
	// De novo, nada muda.
	assert.deepEqual(await c.juntarCopia(copia, null), { iguais: 2, importadas: 0, comOutraSenha: 0 });
	assert.deepEqual(resumo(c), depois);
});

test('juntar a cópia de outro cofre pede a senha dela, e a senha mestra daqui continua a mesma', async () => {
	const outro = await criado();
	outro.c.salvar(conta('trabalho', undefined, 'pergunta: gato'));
	const copia = path.join(pc.raiz, 'outro.cofre');
	outro.c.salvarCopia(copia);
	fs.rmSync(arquivo());
	fs.rmSync(`${arquivo()}.anterior`);

	const { c, codigo } = await criado();
	c.salvar(conta('trabalho'));
	assert.equal(await c.juntarCopia(copia, null), null);
	await assert.rejects(c.juntarCopia(copia, 'errada'), /errada/);
	assert.equal(c.listar()[0]!.notas, '');
	// A conta é a mesma, então não repete, mas a anotação que só a cópia tinha é aproveitada.
	assert.deepEqual(await c.juntarCopia(copia, outro.codigo), { iguais: 1, importadas: 0, comOutraSenha: 0 });
	assert.equal(c.listar()[0]!.notas, 'pergunta: gato');
	await assert.rejects(novo().abrir(outro.codigo), /errada/);
	await novo().abrir(codigo);
});

test('os erros em uma cópia contam junto com os do cofre, para não virar um jeito de tentar sem limite', async () => {
	const outro = await criado();
	const copia = path.join(pc.raiz, 'outro.cofre');
	outro.c.salvarCopia(copia);
	fs.rmSync(arquivo());
	const { c } = await criado();
	for (let i = 0; i < 5; i++) await assert.rejects(c.juntarCopia(copia, `tentativa ${i}`), /errada/);
	await assert.rejects(c.juntarCopia(copia, outro.codigo), /Muitas tentativas/);
});

test('cópias falsas: lixo, contas mal formadas e números que enfraquecem ou travam são recusados', async () => {
	const { c } = await criado();
	c.salvar(conta('banco'));
	const antes = resumo(c);
	const copia = path.join(pc.raiz, 'x.cofre');
	c.salvarCopia(copia);
	const bom = JSON.parse(fs.readFileSync(copia, 'utf8')) as { scrypt: object; chave: object };
	for (const ruim of [
		'',
		'null',
		'[]',
		'{"versao":1}',
		JSON.stringify({ ...bom, scrypt: { ...bom.scrypt, N: 2 } }),
		JSON.stringify({ ...bom, scrypt: { ...bom.scrypt, N: 2 ** 30 } }),
		JSON.stringify({ ...bom, scrypt: { ...bom.scrypt, p: 1000 } }),
		JSON.stringify({ ...bom, chave: { ...bom.chave, dados: 5 } }),
	]) {
		fs.writeFileSync(copia, ruim);
		await assert.rejects(c.juntarCopia(copia, null), /não é uma cópia/, ruim.slice(0, 60));
	}
	assert.deepEqual(resumo(c), antes);
});

test('mudar qualquer parte do arquivo impede de abrir, e trocar uma caixa pela outra também', async () => {
	const { c, codigo } = await criado();
	c.salvar(conta('banco'));
	type Caixa = Record<'iv' | 'marca' | 'dados', string>;
	const a = JSON.parse(fs.readFileSync(arquivo(), 'utf8')) as { chave: Caixa; itens: Caixa };
	for (const caixa of ['chave', 'itens'] as const)
		for (const campo of ['iv', 'marca', 'dados'] as const) {
			const b = structuredClone(a);
			const x = Buffer.from(b[caixa][campo], 'base64');
			x[0]! ^= 1;
			b[caixa][campo] = x.toString('base64');
			fs.writeFileSync(arquivo(), JSON.stringify(b));
			await assert.rejects(novo().abrir(codigo), `${caixa}.${campo}`);
		}
	// Uma marca curta seria mais fácil de adivinhar.
	const curta = structuredClone(a);
	curta.itens.marca = Buffer.from(curta.itens.marca, 'base64').subarray(0, 4).toString('base64');
	fs.writeFileSync(arquivo(), JSON.stringify(curta));
	await assert.rejects(novo().abrir(codigo));
	fs.writeFileSync(arquivo(), JSON.stringify({ ...a, chave: a.itens, itens: a.chave }));
	await assert.rejects(novo().abrir(codigo));
	fs.writeFileSync(arquivo(), JSON.stringify(a));
	await novo().abrir(codigo);
});

test('nada legível fica em nenhum arquivo do app, depois de usar tudo', async () => {
	const { c, codigo } = await criado();
	const segredos = [codigo, 'girafa lilas Compra 7 pregos'];
	for (const n of ['banco', 'jogo', 'email']) {
		const x = conta(n, undefined, `nota-${n}`);
		c.salvar(x);
		segredos.push(x.senha, x.usuario, x.site, x.notas);
	}
	const copia = path.join(pastas.dados, 'copia.cofre');
	c.salvarCopia(copia);
	await c.trocar(segredos[1]!, segredos[1]!);
	await c.juntarCopia(copia, null);
	await c.conferirVazadas(async () => 3);
	c.importar([conta('novo')]);
	segredos.push(conta('novo').senha);
	c.excluir(c.listar()[0]!.id);
	c.trancar();
	const nomes = fs.readdirSync(pastas.dados);
	assert.ok(nomes.length >= 2);
	for (const n of nomes) {
		const t = fs.readFileSync(path.join(pastas.dados, n), 'latin1');
		for (const s of segredos)
			for (const forma of [s, Buffer.from(s).toString('base64').replace(/=+$/, ''), Buffer.from(s).toString('hex')])
				assert.ok(!t.includes(forma), `${s} aparece em ${n}`);
	}
});

test('excluir uma conta apaga também a versão anterior do arquivo', async () => {
	const { c } = await criado();
	c.salvar(conta('banco'));
	c.salvar(conta('jogo'));
	assert.ok(fs.existsSync(`${arquivo()}.anterior`));
	c.excluir(c.listar()[0]!.id);
	assert.ok(!fs.existsSync(`${arquivo()}.anterior`));
});

test('a vigia usa o cofre aberto sem segurar ele aberto, e quem mostra a tela fica sabendo quando tranca', async () => {
	const { c } = await criado();
	c.salvar(conta('banco'));
	for (let i = 0; i < 3; i++) {
		relogio += 4 * 60_000;
		if (relogio - 1_000_000 <= 10 * 60_000) {
			c.listar(false);
			await c.conferirVazadas(async () => 0, false);
		}
	}
	assert.equal(trancou, 0);
	assert.throws(() => c.listar(false), /trancadas/);
	assert.equal(trancou, 1);
	c.trancar();
	assert.equal(trancou, 1);
});

test('os e-mails vigiados ficam cifrados, e a lista antiga é convertida sem perder nada', async () => {
	const alvo = path.join(pastas.dados, 'vazamentos.json');
	const semNada = async () => new Response('{}', { status: 404 });
	await conferirEmail('ana@example.com', semNada);
	assert.match(fs.readFileSync(alvo, 'utf8'), /ana@example\.com/);
	const vira = (t: string) => Buffer.from([...Buffer.from(t)].map((b) => b ^ 0x5a)).toString('base64');
	usarCadeado({ fechar: vira, abrir: (t) => Buffer.from([...Buffer.from(t, 'base64')].map((b) => b ^ 0x5a)).toString() });
	assert.equal(emailsVigiados()[0]!.email, 'ana@example.com');
	assert.doesNotMatch(fs.readFileSync(alvo, 'utf8'), /ana@/);
	await conferirEmail('bia@example.com', semNada);
	assert.deepEqual(
		emailsVigiados().map((e) => e.email),
		['ana@example.com', 'bia@example.com'],
	);
	// Em outra conta do Windows, o cadeado não abre: a lista some, mas nada vaza e o app não quebra.
	usarCadeado(null);
	assert.deepEqual(guardadoCifrado('vazamentos.json', (b) => (Array.isArray(b) ? b.length : 0)).ler(), 0);
});

// ---------- Isca e espiões ----------

test('isca: acha a palavra gravada de vários jeitos, e só em arquivos mudados depois', () => {
	const palavra = criarPalavra();
	assert.match(palavra, /^[a-z]{14}$/);
	assert.notEqual(palavra, criarPalavra());
	const p = 'kfmpqrtsnxvhdw';
	for (const t of [
		p,
		p.toUpperCase(),
		[...p].join('\n'),
		[...p].map((l) => `[${l}]`).join(' '),
		[...p].map((l) => `12:01:33 '${l}'`).join('\r\n'),
	])
		assert.ok(temPalavra(`antes ${t} depois`, p), t.slice(0, 30));
	for (const t of ['', 'kfmpqrtsnxvhd', 'kfm pqr abc tsn xvh dw', 'k'.repeat(5000)]) assert.ok(!temPalavra(t, p), t.slice(0, 30));

	const velho = escrever(p, pastas.roaming, 'velho.txt');
	fs.utimesSync(velho, 1, 1);
	const log = escrever([...p].join('\r\n'), pastas.roaming, 'sistema', 'log.dat');
	const utf16 = path.join(pastas.local, 'k.bin');
	fs.writeFileSync(utf16, Buffer.from(p, 'utf16le'));
	escrever('nada', pastas.local, 'x.txt');
	escrever(p, pastas.dados, 'do-app.txt');
	escrever(p, pastas.roaming, 'Microsoft', 'InputPersonalization', 'a.dat');
	// Atalho de pasta, porque o de arquivo só pode ser criado por administradores no Windows.
	fs.symlinkSync(path.dirname(log), path.join(pastas.local, 'atalho'), 'junction');
	const r = procurarIsca({ palavra: p, desde: Date.now() - 60_000, pastas: [pastas.local, pastas.roaming], fora: [pastas.dados] });
	assert.deepEqual(r.achados.sort(), [utf16, log].sort());
	assert.equal(r.terminou, true);
	assert.equal(procurarIsca({ palavra: p, desde: 0, pastas: [pastas.local], fora: [], limite: -1 }).terminou, false);
});

const limpo: PrivacidadeBruta = {
	usos: [],
	processos: [],
	programas: [],
	servicos: [],
	filtros: [],
	ganchos: [],
	senhasDoWindows: [],
	login: { shell: 'explorer.exe', entrada: '' },
	conexoes: [],
};
const por = (dono: string) => ({ situacao: 'Valid', dono });
const semAssinatura = { situacao: 'NotSigned', dono: '' };

test('espiões: separa programa conhecido de suspeita, e não acusa o que é do Windows', () => {
	const anydesk = { pid: 1, nome: 'AnyDesk.exe', caminho: 'C:\\A\\AnyDesk.exe', minera: false };
	const b: PrivacidadeBruta = {
		...limpo,
		processos: [anydesk],
		senhasDoWindows: [
			{ nome: 'SshdPinAuthLsa', caminho: 'C:\\Windows\\System32\\SshdPinAuthLsa.dll', assinatura: por('Microsoft Windows') },
			{ nome: 'vpnlogin', caminho: 'C:\\Windows\\System32\\vpnlogin.dll', assinatura: por('Empresa de VPN') },
			{ nome: 'ladrao', caminho: 'C:\\Windows\\System32\\ladrao.dll', assinatura: semAssinatura },
			{ nome: 'sobra', caminho: 'C:\\Windows\\System32\\sobra.dll', assinatura: null },
		],
		capturas: [{ caminho: 'C:\\T\\k.exe', funcoes: ['GetAsyncKeyState'], assinatura: semAssinatura }],
		scripts: [{ caminho: 'C:\\T\\log.pyw', programa: 'pythonw.exe' }],
		injetadas: [{ caminho: 'C:\\T\\g.dll', programas: 7, assinatura: semAssinatura }],
	};
	assert.deepEqual(paraAssinar(b), [anydesk.caminho]);
	const certeza = (assinatura: { situacao: string; dono: string }) =>
		Object.fromEntries(
			avaliarPrivacidade(b, new Map([[anydesk.caminho.toLowerCase(), assinatura]])).itens.map((i) => [i.nome, `${i.certeza} ${i.nivel}`]),
		);
	assert.deepEqual(certeza(por('AnyDesk Software GmbH')), {
		AnyDesk: 'conhecido atencao',
		vpnlogin: 'suspeita atencao',
		ladrao: 'forte perigo',
		sobra: 'suspeita atencao',
		k: 'suspeita atencao',
		'log.pyw': 'suspeita perigo',
		'g.dll': 'suspeita atencao',
	});
	// O nome é de um programa conhecido, mas o arquivo não é dele.
	assert.equal(certeza(semAssinatura).AnyDesk, 'suspeita perigo');
});

test('espiões aceitos: guardam a nota, passam por atualização assinada e voltam se algo mudar', async () => {
	const exe = escrever('versão 1', pastas.local, 'AnyDesk.exe');
	const i: Espiao = {
		id: 'controle:anydesk',
		tipo: 'controle',
		nivel: 'atencao',
		certeza: 'conhecido',
		nome: 'AnyDesk',
		caminho: exe,
		assinante: 'AnyDesk Software GmbH',
		aberto: true,
		texto: 'x',
	};
	await aceitarEspiao(i, '  uso com a família  ');
	assert.equal(espioesAceitos()[0]!.nota, 'uso com a família');
	assert.deepEqual(await semAceitos([i]), []);
	fs.writeFileSync(exe, 'versão 2');
	assert.deepEqual(await semAceitos([i]), []);
	for (const mudou of [
		{ ...i, assinante: '' },
		{ ...i, assinante: 'Outra Empresa' },
		{ ...i, caminho: `${exe}2` },
		{ ...i, certeza: 'suspeita' as const },
	]) {
		const [volta] = await semAceitos([mudou]);
		assert.match(volta!.texto, /^Mudou desde/);
		assert.equal(volta!.nivel, 'perigo');
	}
	tirarEspiaoAceito(i.id);
	assert.equal((await semAceitos([i])).length, 1);

	// Sem assinatura, só o arquivo exato vale.
	const s = { ...i, assinante: '', certeza: 'suspeita' as const };
	await aceitarEspiao(s, '');
	assert.deepEqual(await semAceitos([s]), []);
	fs.writeFileSync(exe, 'trocado');
	assert.equal((await semAceitos([s])).length, 1);
});

// ---------- Energia, ventoinha e links ----------

test('energia: diz o plano em uso e recomenda outro só quando faz sentido', () => {
	const eq = '381b4222-f694-41f0-9685-ff5bb260df2e';
	const e = (x: Partial<EstadoWindows>): EstadoWindows => ({ valores: [], servicos: [], plano: eq, planos: [eq, ALTO_DESEMPENHO], ...x });
	const a = avaliarEnergia(e({}))!;
	assert.deepEqual([a.atual, a.recomendado, a.mudar], ['Equilibrado', 'Alto desempenho', true]);
	const b = avaliarEnergia(e({ plano: ALTO_DESEMPENHO }))!;
	assert.deepEqual([b.atual, b.recomendado, b.mudar], ['Alto desempenho', null, false]);
	const so = avaliarEnergia(e({ planos: [eq] }))!;
	assert.deepEqual([so.recomendado, so.mudar], ['Melhor desempenho', false]);
	assert.equal(avaliarEnergia(e({ planos: [eq], sobreposicao: 'ded574b5-45a0-4f42-8737-46345c09c238' }))!.recomendado, null);
	const fabricante = avaliarEnergia(
		e({ plano: 'aaaaaaaa-0000-0000-0000-000000000000', nomes: [{ guid: 'AAAAAAAA-0000-0000-0000-000000000000', nome: 'Entretenimento' }] }),
	)!;
	assert.equal(fabricante.atual, 'Entretenimento');
	assert.equal(avaliarEnergia(e({ plano: '' })), null);
});

test('ventoinha: quando não dá para controlar, diz o motivo certo para cada PC', () => {
	const r = (pc: Partial<NonNullable<RespostaSensor['pc']>>, x: Partial<RespostaSensor> = {}): RespostaSensor => ({
		placa: null,
		temperaturas: { afterburner: null, clevo: null, zona: null },
		ventoinhas: [],
		controle: null,
		naTomada: true,
		erro: null,
		fontes: { nvidia: 'ausente', dchu: 'ausente', wmi: 'ausente', afterburner: 'ausente' },
		pc: { fabricante: 'GIGABYTE', modelo: 'G5', notebook: true, clevo: false, ...pc },
		...x,
	});
	const g5 = porqueSemControle(r({ clevo: true }), true)!;
	assert.match(g5.texto, /Control Center, que não está instalado/);
	assert.equal(g5.suporteGigabyte, true);
	assert.equal(porqueSemControle(r({ clevo: true, fabricante: 'Avell' }), true)!.suporteGigabyte, false);
	const instalado = { fontes: { nvidia: 'ok', dchu: 'recusou', wmi: 'ausente', afterburner: 'ausente' } };
	assert.match(porqueSemControle(r({ clevo: true }, instalado), true)!.texto, /está instalado, mas/);
	assert.match(porqueSemControle(r({ notebook: false }), true)!.texto, /placa-mãe/);
	assert.match(porqueSemControle(r({ fabricante: 'ASUSTeK' }), false)!.texto, /administrador.*Armoury Crate/s);
	assert.equal(porqueSemControle(r({}, { controle: 'dell' }), true), null);
});

test('links: abre uma vez só, pelo Explorador quando é administrador, e recusa o que não é endereço', async () => {
	const abertos: string[] = [];
	let agora = 0;
	const criar = (administrador: boolean) =>
		criarAbridor({
			administrador,
			abrir: async (u) => void abertos.push(`normal ${u}`),
			peloExplorador: async (u) => void abertos.push(`explorador ${u}`),
			agora: () => agora,
		});
	const a = criar(false);
	await Promise.all([a('https://a.com/x'), a('https://a.com/x')]);
	await a('https://b.com');
	agora += 5000;
	await a('https://b.com');
	await criar(true)('https://a.com/?q=c%20d&x=1');
	assert.deepEqual(abertos, [
		'normal https://a.com/x',
		'normal https://b.com',
		'normal https://b.com',
		'explorador https://a.com/?q=c%20d&x=1',
	]);
	const anotado: string[] = [];
	const noEdge = criarAbridor({
		administrador: true,
		abrir: async (u) => void abertos.push(u),
		peloExplorador: async (u) => void abertos.push(u),
		noEdge: () => true,
		anotar: (t) => void anotado.push(t),
	});
	await noEdge('https://a.com/busca?q=segredo');
	await noEdge('https://a.com/busca?q=segredo');
	await noEdge('ms-settings:windowsupdate');
	assert.deepEqual(abertos.slice(-2), ['microsoft-edge:https://a.com/busca?q=segredo', 'ms-settings:windowsupdate']);
	assert.deepEqual(anotado, [
		'página aberta uma vez: a.com',
		'página repetida ignorada',
		'página aberta uma vez: Configurações do Windows',
	]);
	for (const ruim of ['file:///C:/x.exe', 'javascript:alert(1)', 'C:\\x.exe', 'https://a.com/" /select,C:\\', 'http://a.com', '/e,C:\\'])
		await assert.rejects(a(ruim), /inválido/, ruim);
});

test('espiões: o script do próprio app só é ignorado se for idêntico ao original', () => {
	const arquivo = escrever('GetAsyncKeyState\n', pc.raiz, 'ps', 'privacidade.ps1');
	const pasta = path.dirname(arquivo);
	const codigos = { privacidade: codigoDe('GetAsyncKeyState\r\n') };
	assert.equal(scriptProprio(arquivo, codigos, pasta), 'igual');
	fs.writeFileSync(arquivo, 'GetAsyncKeyState\nroubar');
	assert.equal(scriptProprio(arquivo, codigos, pasta), 'mudado');
	const disfarce = escrever('roubar', pc.raiz, 'outra', 'privacidade.ps1');
	assert.equal(scriptProprio(disfarce, codigos, pasta), 'outro', 'só o nome igual não basta');
	assert.equal(scriptProprio(path.join(pasta, 'sumiu.ps1'), codigos, pasta), 'outro');
	const ver = (proprio: 'igual' | 'mudado' | 'outro') =>
		avaliarPrivacidade({
			...limpo,
			scripts: [{ caminho: arquivo, programa: 'powershell.exe', proprio }],
		}).itens.map((i) => i.certeza);
	assert.deepEqual([ver('igual'), ver('mudado'), ver('outro')], [[], ['forte'], ['suspeita']]);
});

test('firewall: separa a rede de casa da internet e explica o que chegou', () => {
	const l = (resto: string, sinais = '-', hora = '10:00:00') => `2026-12-22 ${hora} DROP ${resto} 40 ${sinais} 0 0 0 - - - RECEIVE 4`;
	const log = [
		...Array.from({ length: 30 }, (_v, i) => l(`UDP 192.168.0.1 192.168.0.5 53 ${50000 + i}`)),
		l('UDP 192.168.0.1 239.255.255.250 1900 1900', '-', '12:30:00'),
		l('ICMP 1.0.168.192 192.168.0.5 - -'),
		l('TCP 198.51.100.7 192.168.0.5 443 50123', 'FA'),
		l('TCP 203.0.113.5 192.168.0.5 40000 3389', 'S'),
		l('2 192.168.0.7 224.0.0.1 - -'),
		l('UDP fe80::1 ff02::fb 5353 5353'),
		l('TCP nao-e-ip 192.168.0.5 1 2', 'S'),
	].join('\n');
	const o = new Map(lerBloqueios(log).map((x) => [x.ip, x]));
	assert.equal(o.size, 6);
	const roteador = o.get('192.168.0.1')!;
	assert.deepEqual(
		[roteador.local, roteador.parece, roteador.nivel, roteador.portas],
		[true, 'Resposta de DNS que chegou atrasada', 'normal', 0],
	);
	assert.equal(new Date(roteador.ultima!).getHours(), 12);
	assert.deepEqual([o.get('1.0.168.192')!.local, o.get('1.0.168.192')!.invertido], [true, '192.168.0.1']);
	assert.deepEqual([o.get('198.51.100.7')!.parece, o.get('198.51.100.7')!.local], ['Resto de uma conexão já fechada', false]);
	assert.deepEqual([o.get('203.0.113.5')!.parece, o.get('203.0.113.5')!.nivel], ['Tentou entrar: Área de trabalho remota', 'atencao']);
	assert.match(o.get('192.168.0.7')!.parece, /IGMP/);
	assert.equal(o.get('fe80::1')!.local, true);
	assert.equal(lerBloqueios(l('ICMP 1.0.168.192 192.168.0.5 - -'))[0]!.invertido, null, 'sem o par na lista, não dá para afirmar');
});

test('firewall: junta nome, MAC, fabricante e dono do endereço', () => {
	const tabela = '000001XEROX\nF0B429Xiaomi\n00005EICANN';
	assert.equal(fabricanteDoMac('F0-B4-29-01-02-03', tabela), 'Xiaomi');
	assert.equal(fabricanteDoMac('00:00:01:01:02:03', tabela), 'XEROX');
	assert.equal(fabricanteDoMac('00:00:5e:01:02:03', tabela), 'ICANN');
	assert.equal(fabricanteDoMac('F2:B4:29:01:02:03', tabela), '');
	const b = {
		roteador: '192.168.0.1',
		vizinhos: [{ ip: '192.168.0.1', mac: 'F0-B4-29-01-02-03' }],
		nomes: [{ ip: '192.168.0.1', nome: 'casa' }],
		respondem: [],
		upnp: [{ ip: '192.168.0.1', nome: 'Roteador X', fabricante: '', modelo: 'M1' }],
	};
	const q = identificarLocal({ ip: '1.0.168.192', invertido: '192.168.0.1' }, b, [], tabela);
	assert.deepEqual(
		[q.ip, q.papel, q.nomes, q.mac, q.fabricante, q.modelo, q.responde],
		['1.0.168.192', 'roteador', ['Roteador X', 'casa'], 'F0:B4:29:01:02:03', 'Xiaomi', 'M1', true],
	);
	assert.equal(identificarLocal({ ip: '192.168.0.9', invertido: null }, b, ['192.168.0.9'], tabela).papel, 'este');
	const ficha = {
		name: 'NET-1',
		country: 'br',
		entities: [{ roles: ['registrant'], vcardArray: ['vcard', [['fn', {}, 'text', 'Provedor X']]] }],
	};
	assert.deepEqual(lerDono(ficha), { dono: 'Provedor X', pais: 'BR' });
	assert.deepEqual(lerDono({ name: 'NET-1', country: 7, entities: 'x' }), { dono: 'NET-1', pais: '' });
	assert.deepEqual(lerDono(null), { dono: '', pais: '' });
});
