import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { CONFIG_PADRAO, type NovoEvento } from '../src/compartilhado/tipos.ts';
import { criarAbridor } from '../src/main/abrir-site.ts';
import { definicao, estaPronto, existe, inverso, operacoes, opValida, type EstadoWindows } from '../src/main/ajustes.ts';
import { criarAparelhos, enderecosDaRede, minhaPlaca, tipoProvavel } from '../src/main/aparelhos.ts';
import { antesDoWindows, criarArquivosVigiados } from '../src/main/arquivos-vigiados.ts';
import { pastas } from '../src/main/caminhos.ts';
import { criarCofre, GUARDAR_ANTIGO } from '../src/main/cofre.ts';
import { avisosDeEstabilidade, avisoDeSobreposicao } from '../src/main/estabilidade.ts';
import { usarCadeado } from '../src/main/guardar.ts';
import { fecharOficina, pastaOficina, usarOficina } from '../src/main/ambiente.ts';
import { criarMedidor, PRESENTMON, resumir } from '../src/main/medidor.ts';
import { criarModoJogo } from '../src/main/modo-jogo.ts';
import type { AparelhosBrutos } from '../src/main/origens.ts';
import { comPlacaForte, criarPlacaJogo, duasPlacas } from '../src/main/placa-jogo.ts';
import { escrever, pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
let relogio = 0;
beforeEach(() => {
	pc = pcFalso();
	relogio = 1_800_000_000_000;
});
afterEach(() => {
	usarCadeado(null);
	pc.desfazer();
});

// ---------- Integridade ----------

const s32 = (...p: string[]) => path.join(pastas.windows, 'System32', ...p);
function vigiados() {
	const assinaturas = new Map<string, [string, string]>();
	const eventos: NovoEvento[] = [];
	const sites: string[] = [];
	const pedidos: string[][] = [];
	const em = { carregados: [] as string[], escolhido: null as string | null };
	const v = criarArquivosVigiados({
		ler: async (assinar) => {
			if (assinar.length) pedidos.push(assinar);
			return {
				drivers: assinar.length ? [] : em.carregados,
				secureBoot: true,
				modoDeTeste: false,
				assinaturas: assinar.map((caminho) => {
					const [situacao, dono] = assinaturas.get(caminho) ?? ['Valid', 'Microsoft Windows'];
					return { caminho, situacao, dono };
				}),
			};
		},
		antivirus: async () => [],
		abrirSite: async (u) => void sites.push(u),
		escolherArquivo: async () => em.escolhido,
		anotar: (e) => void eventos.push(e),
		avisar: () => {},
		agora: () => relogio,
	});
	const ver = async () => {
		const a = await v.op.analisarIntegridade();
		return { a, de: (nome: string) => a.itens.find((i) => i.nome === nome) };
	};
	return { v, ver, assinaturas, eventos, sites, pedidos, em };
}

test('integridade: anota na primeira vez e depois distingue atualização de adulteração', async () => {
	const kernel = escrever('kernel 1', s32('ntoskrnl.exe'));
	const lsass = escrever('lsass 1', s32('lsass.exe'));
	const driver = escrever('driver 1', s32('drivers', 'placa.sys'));
	const hosts = escrever('127.0.0.1 localhost', s32('drivers', 'etc', 'hosts'));
	const { ver, assinaturas, em, v } = vigiados();
	em.carregados = [driver];
	assinaturas.set(driver, ['Valid', 'Fabricante X']);
	const um = await ver();
	assert.equal(um.a.primeira, true);
	assert.deepEqual([um.de('ntoskrnl.exe')!.nivel, um.de('placa.sys')!.assinante, um.de('hosts')!.nivel], ['ok', 'Fabricante X', 'ok']);

	fs.writeFileSync(kernel, 'kernel 2');
	fs.writeFileSync(lsass, 'lsass trocado');
	assinaturas.set(lsass, ['Valid', 'Outra Empresa']);
	fs.writeFileSync(driver, 'driver mexido');
	assinaturas.set(driver, ['HashMismatch', 'Fabricante X']);
	fs.writeFileSync(hosts, '6.6.6.6 banco.example.com');
	escrever('Start-Process x', s32('WindowsPowerShell', 'v1.0', 'profile.ps1'));
	const dois = await ver();
	assert.equal(dois.a.primeira, false);
	assert.deepEqual(
		['ntoskrnl.exe', 'lsass.exe', 'placa.sys', 'hosts', 'profile.ps1'].map((n) => [dois.de(n)!.estado, dois.de(n)!.nivel]),
		[
			['atualizado', 'info'],
			['assinatura', 'perigo'],
			['assinatura', 'perigo'],
			['mudou', 'atencao'],
			['novo', 'atencao'],
		],
	);
	// Continua aparecendo até a pessoa dizer que conhece. O que foi atualizado normalmente já passou a valer.
	const tres = await ver();
	assert.deepEqual([tres.de('hosts')!.nivel, tres.de('lsass.exe')!.nivel, tres.de('ntoskrnl.exe')!.estado], ['atencao', 'perigo', 'igual']);
	await v.op.aceitarArquivos([tres.de('hosts')!.id, tres.de('placa.sys')!.id]);
	const quatro = await ver();
	assert.deepEqual([quatro.de('hosts')!.nivel, quatro.de('placa.sys')!.nivel, quatro.de('lsass.exe')!.nivel], ['ok', 'ok', 'perigo']);
	fs.writeFileSync(driver, 'driver mexido de novo');
	assert.equal((await ver()).de('placa.sys')!.nivel, 'perigo', 'aceitar vale só para aquele conteúdo');
});

test('integridade: não aceita um arquivo que mudou depois da verificação', async () => {
	const hosts = escrever('a', s32('drivers', 'etc', 'hosts'));
	const { ver, v } = vigiados();
	await ver();
	fs.writeFileSync(hosts, 'b');
	const id = (await ver()).de('hosts')!.id;
	fs.writeFileSync(hosts, 'c');
	const r = await v.op.aceitarArquivos([id]);
	assert.equal(r.feitos, 0);
	assert.match(r.avisos[0]!, /Mudou agora há pouco/);
	await assert.rejects(v.op.aceitarArquivos(['inventado']), /A lista mudou/);
});

test('integridade: driver sem assinatura em uso é perigo, parado é atenção, e o que saiu do PC não assusta', async () => {
	const vivo = escrever('v', s32('drivers', 'vivo.sys'));
	const parado = escrever('p', s32('drivers', 'parado.sys'));
	const some = escrever('s', s32('drivers', 'some.sys'));
	const { ver, assinaturas, em } = vigiados();
	em.carregados = [vivo];
	for (const c of [vivo, parado]) assinaturas.set(c, ['NotSigned', '']);
	const um = await ver();
	assert.deepEqual([um.de('vivo.sys')!.nivel, um.de('parado.sys')!.nivel, um.de('some.sys')!.nivel], ['perigo', 'atencao', 'ok']);
	fs.rmSync(some);
	const dois = await ver();
	assert.deepEqual([dois.de('some.sys')!.estado, dois.de('some.sys')!.nivel], ['sumiu', 'info']);
	assert.equal((await ver()).de('some.sys'), undefined);
});

test('integridade: a vigia só confere a assinatura do que mudou e avisa uma vez', async () => {
	escrever('k', s32('ntoskrnl.exe'));
	const hosts = escrever('a', s32('drivers', 'etc', 'hosts'));
	const { v, ver, eventos, pedidos } = vigiados();
	await v.vigiar();
	assert.equal(pedidos.length, 0, 'sem a primeira verificação da pessoa, não começa');
	await ver();
	pedidos.length = 0;
	await v.vigiar();
	assert.equal(pedidos.length, 0);
	fs.writeFileSync(hosts, 'b');
	await v.vigiar();
	await v.vigiar();
	assert.deepEqual(
		eventos.map((e) => [e.tipo, e.alvo]),
		[['integridade', 'hosts']],
	);
	escrever('x', s32('drivers', 'etc', 'lmhosts'));
	await v.vigiar();
	await v.vigiar();
	assert.equal(eventos.length, 2);
	const depois = await ver();
	assert.deepEqual([depois.de('hosts')!.nivel, depois.de('lmhosts')!.nivel], ['atencao', 'atencao'], 'avisar não é aceitar');
});

test('integridade: vigia um arquivo escolhido e a lista fica cifrada', async () => {
	usarCadeado({ fechar: (t) => Buffer.from(t).toString('base64'), abrir: (t) => Buffer.from(t, 'base64').toString() });
	const meu = escrever('um', pastas.documentos, 'contrato.txt');
	const { v, ver, em, sites } = vigiados();
	await ver();
	em.escolhido = meu;
	assert.equal(await v.op.vigiarArquivo(), meu);
	await assert.rejects(v.op.vigiarArquivo(), /já está/);
	assert.equal((await ver()).de('contrato.txt')!.nivel, 'ok');
	assert.ok(!fs.readFileSync(path.join(pastas.dados, 'arquivos-vigiados.json'), 'utf8').includes('contrato'));
	fs.writeFileSync(meu, 'dois');
	const i = (await ver()).de('contrato.txt')!;
	assert.equal(i.estado, 'mudou');
	await v.op.pesquisarVigiado(i.id, 'virustotal');
	assert.match(sites[0]!, new RegExp(`${createHash('sha256').update('dois').digest('hex')}$`));
	await v.op.deixarDeVigiar(i.id);
	assert.equal((await ver()).de('contrato.txt'), undefined);
});

test('integridade: a verificação com o Windows fechado depende do antivírus ligado', () => {
	const av = (nome: string, ligado = true) => ({ nome, ligado, atualizado: true });
	assert.equal(antesDoWindows([av('Windows Defender', false), av('Kaspersky')]).ajuda, 'kaspersky');
	assert.equal(antesDoWindows([av('Windows Defender'), av('Avast Antivirus')]).agenda, true);
	assert.equal(antesDoWindows([av('Windows Defender')]).ajuda, 'defender');
	assert.match(antesDoWindows([]).passos.join(' '), /Nenhum antivírus está ligado/);
	assert.match(antesDoWindows([av('Marca X')]).passos.join(' '), /Marca X/);
});

// ---------- Aparelhos ----------

const PLACA = { netmask: '255.255.255.0', family: 'IPv4' as const, internal: false };
const rede = {
	WSL: [{ ...PLACA, address: '172.20.0.1', mac: '00:15:5d:00:00:01', cidr: '172.20.0.1/20' }],
	'Wi-Fi': [{ ...PLACA, address: '192.168.0.20', mac: 'f0:00:00:00:00:14', cidr: '192.168.0.20/24' }],
};
function casa() {
	const eventos: NovoEvento[] = [];
	const sites: string[] = [];
	const b: AparelhosBrutos & { roteadorAgora: string } = {
		roteador: '',
		roteadorAgora: '192.168.0.1',
		vizinhos: [
			{ ip: '192.168.0.1', mac: 'F0-00-00-00-00-01' },
			{ ip: '192.168.0.9', mac: 'F0-00-00-00-00-09' },
			{ ip: '224.0.0.22', mac: '01-00-5E-00-00-16' },
		],
		nomes: [{ ip: '192.168.0.9', nome: 'tv-sala' }],
		respondem: [],
		upnp: [],
	};
	const a = criarAparelhos({
		roteador: async () => b.roteadorAgora,
		procurar: async () => b,
		interfaces: () => rede,
		bater: async (ip, p) => ip === '192.168.0.9' && (p === 8009 || p === 65_535),
		abrirSite: async (u) => void sites.push(u),
		anotar: (e) => void eventos.push(e),
		avisar: () => {},
		agora: () => relogio,
	});
	return { a, b, eventos, sites };
}

test('aparelhos: acha a placa certa e só pergunta para a própria rede', () => {
	assert.equal(minhaPlaca(rede, '192.168.0.1')?.ip, '192.168.0.20');
	assert.equal(minhaPlaca(rede, ''), null);
	const e = enderecosDaRede('192.168.0.20', 24);
	assert.deepEqual([e.length, e[0], e.at(-1)], [254, '192.168.0.1', '192.168.0.254']);
	assert.deepEqual([enderecosDaRede('10.5.6.7', 8).length, enderecosDaRede('10.5.6.7', 8)[0]], [254, '10.5.6.1']);
	assert.deepEqual(enderecosDaRede('8.8.8.8', 24), []);
	assert.equal(enderecosDaRede('192.168.0.18', 29).length, 6);
});

test('aparelhos: apelido, desconhecido e portas ficam, e quem saiu continua na lista', async () => {
	const { a, b, sites } = casa();
	const r = await a.op.analisarAparelhos();
	assert.deepEqual(
		r.itens.map((i) => [i.ip, i.papel, i.situacao]),
		[
			['192.168.0.20', 'este', 'conhecido'],
			['192.168.0.1', 'roteador', 'conhecido'],
			['192.168.0.9', 'aparelho', 'novo'],
		],
	);
	const tv = r.itens[2]!;
	assert.equal(tv.portas, null, 'as portas só são olhadas quando a pessoa pede');
	await a.op.apelidarAparelho(tv.id, '  TV da sala ');
	assert.deepEqual((await a.op.verPortas(tv.id, false)).itens.find((i) => i.id === tv.id)!.portas, [{ porta: 8009, nome: 'Chromecast' }]);
	const parada = a.op.verPortas(tv.id, true);
	await assert.rejects(a.op.verPortas(tv.id, false), /em andamento/);
	await a.op.pararPortas();
	assert.equal((await parada).itens.find((i) => i.id === tv.id)!.portasCompletas, false, 'parada no meio não vale como completa');
	const todas = (await a.op.verPortas(tv.id, true)).itens.find((i) => i.id === tv.id)!;
	assert.deepEqual([todas.portasCompletas, todas.portas!.map((p) => p.porta)], [true, [8009, 65_535]]);
	assert.equal((await a.op.marcarAparelho(tv.id, 'desconhecido')).itens[0]!.id, tv.id, 'o desconhecido sobe para o topo');
	await assert.rejects(a.op.marcarAparelho(r.itens[0]!.id, 'desconhecido'), /seu próprio aparelho/);
	await assert.rejects(a.op.esquecerAparelho(tv.id), /está na rede agora/);
	b.vizinhos = b.vizinhos.slice(0, 1);
	relogio += 90 * 86_400_000;
	const depois = (await a.op.analisarAparelhos()).itens.find((i) => i.id === tv.id)!;
	assert.deepEqual([depois.apelido, depois.situacao, depois.agora], ['TV da sala', 'desconhecido', false]);
	await assert.rejects(a.op.verPortas(tv.id, false), /não está na rede/);
	assert.equal(
		(await a.op.esquecerAparelho(tv.id)).itens.some((i) => i.id === tv.id),
		false,
	);
	await a.op.abrirRoteador();
	assert.deepEqual(sites, ['http://192.168.0.1/']);
});

test('aparelhos: a vigia avisa de quem é novo, e outra rede não se mistura com a de casa', async () => {
	const { a, b, eventos } = casa();
	await a.vigiar();
	assert.equal(eventos.length, 0, 'não começa sozinha');
	await a.op.analisarAparelhos();
	await a.vigiar();
	assert.equal(eventos.length, 0, 'quem já estava não é novidade');
	b.vizinhos.push({ ip: '192.168.0.66', mac: 'F0-00-00-00-00-66' });
	await a.vigiar();
	await a.vigiar();
	assert.deepEqual(
		eventos.map((e) => e.alvo),
		['192.168.0.66'],
	);
	// O Wi-Fi da faculdade tem outro roteador, com outro MAC: a primeira vez lá só anota.
	b.vizinhos = [
		{ ip: '192.168.0.1', mac: 'A0-00-00-00-00-01' },
		{ ip: '192.168.0.70', mac: 'A0-00-00-00-00-70' },
	];
	await a.vigiar();
	assert.equal(eventos.length, 1);
});

test('aparelhos: palpite do tipo', () => {
	const t = (x: Partial<Parameters<typeof tipoProvavel>[0]>) =>
		tipoProvavel({ papel: 'aparelho', nome: '', modelo: '', fabricante: '', macInventado: false, portas: null, ...x });
	assert.equal(t({ papel: 'roteador' }), 'Roteador');
	assert.equal(t({ nome: 'iPhone-de-Ana' }), 'Celular ou tablet');
	assert.equal(t({ macInventado: true }), 'Celular ou tablet');
	assert.equal(t({ fabricante: 'Espressif Inc.' }), 'Casa inteligente');
	assert.equal(t({ portas: [{ porta: 554, nome: '' }] }), 'Câmera');
	assert.equal(t({}), '');
});

test('abrir página: sem https, só o roteador de dentro de casa', async () => {
	const abertos: string[] = [];
	const a = criarAbridor({ administrador: false, abrir: async (u) => void abertos.push(u), peloExplorador: async () => {} });
	await a('http://192.168.0.1/');
	await a('http://10.0.0.1/');
	for (const ruim of ['http://8.8.8.8/', 'http://192.168.0.1.exemplo.com/', 'http://192.168.0.1/x?y', 'http://172.32.0.1/'])
		await assert.rejects(a(ruim), /inválido/, ruim);
	assert.equal(abertos.length, 2);
});

// ---------- Senha mestra esquecida ----------

const cofre = () =>
	criarCofre(
		() => 10,
		() => relogio,
		{ N: 2 ** 15, r: 8, p: 1 },
	);
const conta = (nome: string) => ({ nome, usuario: 'ana', site: '', notas: '', senha: `Segred0-${nome}-forte` });

test('senha esquecida: o cofre antigo espera trancado, volta só com a senha dele e vence em 30 dias', async () => {
	const c = cofre();
	const velha = c.criar();
	await c.confirmar(velha.slice(-5));
	c.salvar(conta('banco'));
	const e = c.esquecer(true);
	assert.deepEqual([e.novo, e.aberto, e.antigos.length], [true, false, 1]);
	assert.ok(!fs.existsSync(path.join(pastas.dados, 'senhas.cofre.anterior')));
	assert.throws(() => c.exigir(), /trancadas/, 'o hardware também fica fechado');
	const nova = c.criar();
	assert.notEqual(nova, velha);
	await c.confirmar(nova.slice(-5));
	assert.equal(c.listar().length, 0);
	const id = e.antigos[0]!.id;
	assert.equal(await c.juntarCopia(c.arquivoAntigo(id), null), null, 'a senha nova não abre o antigo');
	await assert.rejects(c.juntarCopia(c.arquivoAntigo(id), nova), /errada/);
	assert.equal((await c.juntarCopia(c.arquivoAntigo(id), velha))!.importadas, 1);
	assert.deepEqual(
		c.listar().map((s) => s.nome),
		['banco'],
	);
	assert.throws(() => c.arquivoAntigo('../senhas'), /não está mais guardado/);
	relogio += GUARDAR_ANTIGO + 1;
	assert.equal(c.estado().antigos.length, 0);
	assert.deepEqual(fs.readdirSync(path.join(pastas.dados, 'cofres-antigos')), []);
});

test('senha esquecida: apagar na hora não deixa nada', async () => {
	const c = cofre();
	await c.confirmar(c.criar().slice(-5));
	c.salvar(conta('banco'));
	assert.equal(c.esquecer(false).antigos.length, 0);
	assert.deepEqual(
		fs.readdirSync(pastas.dados).filter((n) => /cofre/.test(n)),
		[],
	);
	assert.throws(() => c.esquecer(true), /Ainda não há/);
});

// ---------- Medidor de FPS ----------

const csv = (tempos: number[], extra: string[] = []) =>
	['Application,ProcessID,SwapChainAddress,MsBetweenPresents', ...tempos.map((t) => `jogo.exe,1,0xA,${t}`), ...extra].join('\r\n');

test('medidor: média, piores 1% e travadinhas, ignorando a imagem secundária', () => {
	const r = resumir(
		csv([...Array.from({ length: 990 }, () => 10), ...Array.from({ length: 10 }, () => 50)], ['jogo.exe,1,0xB,500', 'lixo']),
	)!;
	assert.deepEqual([r.quadros, r.media, r.baixo, r.travadas], [1000, 96.2, 20, 57.7]);
	assert.equal(resumir(csv([10, 10])), null, 'poucos quadros não dizem nada');
	assert.equal(resumir('A,B\n1,2'), null);
	assert.ok(resumir(csv(Array.from({ length: 200 }, () => 16)).replace('MsBetweenPresents', 'FrameTime')));
});

test('medidor: só roda o programa conferido, só ligado e só como administrador', async (t) => {
	const chamadas: string[][] = [];
	const base = {
		administrador: true,
		ligado: () => true,
		modoJogo: () => true,
		abertos: async () => [{ caminho: 'D:\\Jogos\\jogo.exe', nome: 'Jogo' }],
		baixar: async () => Buffer.from('programa trocado'),
		rodar: async (p: string, args: string[]) => {
			chamadas.push([p, ...args]);
			fs.writeFileSync(args[args.indexOf('--output_file') + 1]!, csv(Array.from({ length: 300 }, () => 10)));
			return { codigo: 0, saida: '' };
		},
		anotar: () => {},
		notificar: () => {},
	};
	const m = criarMedidor(base);
	t.after(fecharOficina);
	usarOficina(fs.mkdtempSync(path.join(pc.raiz, 'oficina-')));
	await assert.rejects(m.op.medirFps('D:\\Jogos\\jogo.exe', 60, 'antes'), /não está mais aberto/);
	await m.op.programasParaMedir();
	await assert.rejects(m.op.medirFps('D:\\Jogos\\jogo.exe', 60, 'antes'), /não é o esperado/);
	assert.equal(chamadas.length, 0);
	assert.equal((await m.op.estadoMedidor()).medindo, null);
	await assert.rejects(criarMedidor({ ...base, ligado: () => false }).op.medirFps('x', 60, 'antes'), /Ligue o medidor/);
	await assert.rejects(criarMedidor({ ...base, administrador: false }).op.medirFps('x', 60, 'antes'), /administrador/);
	assert.match(PRESENTMON.codigo, /^[0-9a-f]{64}$/);
	const certo = PRESENTMON.codigo;
	PRESENTMON.codigo = createHash('sha256').update('programa trocado').digest('hex');
	try {
		await m.op.medirFps('D:\\Jogos\\jogo.exe', 45, 'depois');
		await new Promise((ok) => setTimeout(ok, 50));
	} finally {
		PRESENTMON.codigo = certo;
	}
	const [x] = (await m.op.estadoMedidor()).medicoes;
	assert.deepEqual([x!.jogo, x!.media, x!.momento, x!.segundos, x!.modoJogo], ['Jogo', 100, 'depois', 60, true]);
	assert.equal(chamadas[0]![2], 'jogo.exe');
	// Roda de dentro da pasta protegida, e não de onde foi baixado.
	assert.ok(chamadas[0]![0]!.startsWith(pastaOficina()!));
	assert.deepEqual(fs.readdirSync(pastaOficina()!), []);
});

// ---------- Placa de vídeo ----------

test('placa por jogo: muda só a escolha da placa e volta exatamente como era', async () => {
	assert.equal(duasPlacas(['NVIDIA GeForce RTX 3060 Laptop GPU']), null);
	assert.equal(duasPlacas(['Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 3060'])?.forte, 'NVIDIA GeForce RTX 3060');
	assert.equal(duasPlacas(['AMD Radeon(TM) Graphics', 'AMD Radeon RX 6600M'])?.fraca, 'AMD Radeon(TM) Graphics');
	assert.equal(comPlacaForte('AutoHDREnable=2097;GpuPreference=1;'), 'AutoHDREnable=2097;GpuPreference=2;');
	const jogo = 'D:\\Jogos\\jogo.exe';
	const registro = new Map([[jogo, 'AutoHDREnable=2097;']]);
	const outro = 'D:\\Jogos\\novo.exe';
	let sempre = false;
	const p = criarPlacaJogo({
		ler: async () => ({
			placas: ['Intel(R) Iris(R) Xe Graphics', 'NVIDIA RTX 4060'],
			escolhas: [...registro].map(([caminho, valor]) => ({ caminho, valor })),
		}),
		gravar: async (c, v) => void (v === null ? registro.delete(c) : registro.set(c, v)),
		marcados: () => [{ caminho: jogo, nome: 'Jogo' }],
		sempre: () => sempre,
		escolherJogo: async () => 'C:\\x.txt',
		existe: () => true,
	});
	await p.op.mudarPlaca(jogo, true);
	assert.equal(registro.get(jogo), 'AutoHDREnable=2097;GpuPreference=2;');
	assert.equal((await p.op.mudarPlaca(jogo, false)).jogos[0]!.forte, false);
	assert.equal(registro.get(jogo), 'AutoHDREnable=2097;');
	await assert.rejects(p.op.mudarPlaca('C:\\Windows\\explorer.exe', true), /A lista mudou/);
	await assert.rejects(p.op.adicionarJogo(), /\.exe/);
	assert.equal(await p.abriu({ caminho: outro, nome: 'Novo' }), false);
	sempre = true;
	assert.equal(await p.abriu({ caminho: outro, nome: 'Novo' }), true);
	assert.equal(await p.abriu({ caminho: outro, nome: 'Novo' }), false, 'uma vez basta');
	await p.op.mudarPlaca(outro, false);
	assert.equal(registro.has(outro), false);
});

// ---------- Estabilidade e ajustes ----------

test('estabilidade: só avisa do que afeta os jogos, e das sobreposições certas', () => {
	pastas.windows = 'C:\\Windows';
	const jogos = [{ caminho: 'D:\\Jogos\\a.exe', nome: 'A' }];
	const disco = (letra: string, livre: number, tipo: string) => ({ letra, livre, total: 100, tipo });
	const nomes = (b: Parameters<typeof avisosDeEstabilidade>[0]) => avisosDeEstabilidade(b, jogos).map((d) => d.nome);
	assert.deepEqual(
		nomes({ abertos: ['discord', 'chrome'], memoriaVirtual: true, discos: [disco('C:', 50, 'SSD'), disco('E:', 1, 'HDD')] }),
		[],
	);
	const r = nomes({
		abertos: ['Medal', 'RTSS', 'Discord'],
		memoriaVirtual: false,
		discos: [disco('C:', 5, 'SSD'), disco('D:', 50, 'HDD')],
	});
	assert.equal(r.length, 4);
	assert.match(r.join('|'), /memória virtual.*C:.*HD: A.*Medal, RivaTuner/);
	assert.match(avisoDeSobreposicao(['Medal', 'Discord'])!.detalhe, /Confira também a do Discord/);
});

test('ajustes novos: aplicam e voltam exatamente como estavam', () => {
	const e: EstadoWindows = {
		valores: [
			{ chave: 'HKCU:\\Control Panel\\Mouse', nome: 'MouseSpeed', valor: '1' },
			{ chave: 'HKCU:\\Control Panel\\Mouse', nome: 'MouseThreshold1', valor: '6' },
		],
		servicos: [],
		plano: '',
		planos: [],
		wifi: 2,
		recursos: [{ nome: 'VirtualMachinePlatform', ligado: true }],
	};
	const ida = (id: string) => {
		const ops = operacoes(definicao(id), e, true);
		assert.ok([...ops, ...inverso(ops, e)].every(opValida), id);
		return [ops, inverso(ops, e)];
	};
	assert.deepEqual(
		ida('mouse')[1]!.map((o) => o.tipo === 'valor' && o.valor),
		['1', '6', null],
	);
	assert.deepEqual(ida('wifi'), [[{ tipo: 'wifi', nivel: 0 }], [{ tipo: 'wifi', nivel: 2 }]]);
	assert.deepEqual(ida('maquina-virtual')[1], [{ tipo: 'recurso', nome: 'VirtualMachinePlatform', ligar: true }]);
	assert.equal(existe(definicao('wifi'), { ...e, wifi: null }), false);
	assert.equal(existe(definicao('maquina-virtual'), { ...e, recursos: [] }), false);
	assert.equal(estaPronto(definicao('maquina-virtual'), { ...e, recursos: [{ nome: 'VirtualMachinePlatform', ligado: false }] }), true);
	for (const ruim of [
		{ tipo: 'wifi', nivel: 9 },
		{ tipo: 'recurso', nome: 'OutroRecurso', ligar: false },
		{ tipo: 'valor', chave: 'HKCU:\\Control Panel\\Mouse', nome: 'MouseSpeed', valor: '1; calc' },
		{ tipo: 'valor', chave: 'HKCU:\\Control Panel\\Mouse', nome: 'MouseSpeed', valor: 0 },
	])
		assert.equal(opValida(ruim), false, JSON.stringify(ruim));
});

test('modo jogo: dá prioridade ao jogo que abriu depois e devolve no fim', async () => {
	const feitos: string[] = [];
	const abriu: string[] = [];
	const m = criarModoJogo({
		config: () => CONFIG_PADRAO,
		administrador: false,
		lerWindows: async () => ({ valores: [], servicos: [], plano: '', planos: [] }),
		aplicar: async (ops) => ops.map(() => ({ ok: true, erro: null })),
		programas: async (acao, c) => {
			feitos.push(`${acao} ${c.join()}`);
			return c.map((caminho) => ({ caminho, fez: true, erro: null }));
		},
		pesados: async () => [],
		vivo: () => true,
		notificar: () => {},
		anotar: () => {},
		abriu: async (j) => void abriu.push(j.nome),
		agora: () => relogio,
	});
	m.mudarPreferencias((p) => ({ ...p, ajustes: ['prioridade-jogo'] }));
	await m.ligar(0);
	assert.deepEqual(feitos, []);
	const jogo = 'D:\\SteamLibrary\\steamapps\\common\\Aventura\\a.exe';
	m.frente({ pid: 7, caminho: jogo, telaCheia: true });
	relogio += 11_000;
	await m.tique();
	assert.deepEqual([feitos, abriu, m.estado().feito], [[`acelerar ${jogo}`], ['Aventura'], ['Aventura com prioridade alta']]);
	await m.desligar();
	assert.deepEqual(feitos.at(-1), `desacelerar ${jogo}`);
});
