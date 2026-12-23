import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { avaliarArquivo, avaliarSistema, type ArquivoBruto } from '../src/main/ameacas.ts';
import { lerWinget, semSuporte, versoesConhecidas } from '../src/main/atualizacoes.ts';
import { pastas } from '../src/main/caminhos.ts';
import { avaliarRegra } from '../src/main/firewall.ts';
import { lerBloqueios } from '../src/main/origens.ts';
import {
	agruparPorPrograma,
	detectarAtaque,
	diagnosticar,
	ipPublico,
	lerContadores,
	lerPing,
	trafegoEntre,
	type ConexaoBruta,
} from '../src/main/rede.ts';

const originais = { ...pastas };
before(() =>
	Object.assign(pastas, {
		casa: 'C:\\Users\\Ana',
		local: 'C:\\Users\\Ana\\AppData\\Local',
		roaming: 'C:\\Users\\Ana\\AppData\\Roaming',
		programData: 'C:\\ProgramData',
		windows: 'C:\\Windows',
	}),
);
after(() => Object.assign(pastas, originais));

const arquivo = (caminho: string, resto: Partial<ArquivoBruto> = {}): ArquivoBruto => ({
	caminho,
	onde: ['aberto'],
	processos: [],
	bytes: 1,
	assinatura: 'NotSigned',
	assinante: '',
	...resto,
});

test('ameaças: aponta o que é típico de malware', () => {
	const nivel = (a: ArquivoBruto) => avaliarArquivo(a)?.nivel;
	assert.equal(nivel(arquivo('C:\\Users\\Ana\\Downloads\\boleto.pdf.exe', { onde: ['recente'] })), 'alto');
	assert.equal(nivel(arquivo('C:\\Users\\Ana\\AppData\\Roaming\\svchost.exe', { assinatura: 'Valid' })), 'alto');
	assert.equal(nivel(arquivo('C:\\Program Files\\App\\app.exe', { assinatura: 'HashMismatch' })), 'alto');
	assert.equal(nivel(arquivo('C:\\Windows\\System32\\drivers\\x.sys', { onde: ['driver'] })), 'alto');
	assert.equal(nivel(arquivo('C:\\Users\\Ana\\AppData\\Local\\Temp\\a\\x.exe')), 'medio');
	assert.equal(
		nivel(arquivo('C:\\Users\\Ana\\AppData\\Roaming\\inicio.vbs', { onde: ['inicializacao'], assinatura: 'UnknownError' })),
		'alto',
	);
});

test('ameaças: deixa em paz programas comuns', () => {
	for (const a of [
		arquivo('C:\\Windows\\System32\\svchost.exe', { assinatura: 'Valid' }),
		arquivo('C:\\Program Files\\Jogo\\jogo.exe', { onde: ['aberto', 'inicializacao'] }),
		arquivo('C:\\Users\\Ana\\Desktop\\projeto\\node_modules\\electron\\dist\\electron.exe'),
		arquivo('C:\\Users\\Ana\\Downloads\\Setup.exe', { assinatura: 'Valid', onde: ['recente'] }),
		arquivo('C:\\Users\\Ana\\AppData\\Local\\Programs\\App\\App.exe'),
	])
		assert.equal(avaliarArquivo(a), null, a.caminho);
});

test('defesas contra rootkit', () => {
	const ruins = avaliarSistema({ secureBoot: null, integridadeMemoria: 0, modoTeste: true, wmi: ['x'] }).filter(
		(i) => i.situacao === 'atencao',
	);
	assert.equal(ruins.length, 3);
});

test('firewall: lê e avalia uma regra', () => {
	const regra = (extra: string) => `v2.31|Action=Allow|Active=TRUE|Dir=In|Protocol=6|${extra}Name=Teste|`;
	const existe = (c: string) => !c.includes('sumiu');
	assert.deepEqual(avaliarRegra('x', regra('App=C:\\sumiu\\a.exe|'), existe)?.motivos, ['O programa não existe mais']);
	assert.equal(avaliarRegra('x', regra('Profile=Public|App=C:\\a.exe|'), existe)?.motivos.length, 1);
	assert.equal(avaliarRegra('x', regra('Profile=Private|LPort=80|LPort=443|App=C:\\a.exe|'), existe)?.motivos.length, 0);
	assert.equal(avaliarRegra('x', regra('Profile=Private|LPort=80|LPort=443|App=C:\\a.exe|'), existe)?.portas, '80, 443');
	assert.equal(avaliarRegra('x', regra('App=%SystemRoot%\\system32\\svchost.exe|'), existe), null);
	assert.equal(avaliarRegra('PCCleaner-1', regra(''), existe)?.doApp, true);
});

test('firewall: soma tentativas barradas por origem', () => {
	const linhas = Array.from(
		{ length: 20 },
		(_v, i) => `2026-12-22 10:00:00 DROP TCP 203.0.113.9 192.168.0.5 5000 ${i + 1} 40 S 1 0 1024 - - - RECEIVE`,
	);
	const log = [
		'#Version: 1.5',
		...linhas,
		'2026-12-22 10:00:00 ALLOW TCP 1.2.3.4 192.168.0.5 1 2 0 - 0 0 0 - - - RECEIVE',
		'2026-12-22 10:00:00 DROP UDP 192.168.0.5 9.9.9.9 1 2 0 - - - - - - - SEND',
	].join('\r\n');
	assert.deepEqual(
		lerBloqueios(log).map((o) => [o.ip, o.tentativas, o.portas, o.parece, o.nivel, o.local]),
		[['203.0.113.9', 20, 20, 'Varredura de 20 portas', 'perigo', false]],
	);
});

test('rede: lê o ping em português e em inglês', () => {
	const pt =
		'Resposta de 1.1.1.1: bytes=32 tempo=10ms TTL=57\r\nEsgotado o tempo limite do pedido.\r\nResposta de 1.1.1.1: bytes=32 tempo=20ms TTL=57\r\n    Mínimo = 10ms, Máximo = 20ms, Média = 15ms';
	assert.deepEqual(lerPing(pt, 4), { ms: 15, perda: 50, oscilacao: 10 });
	assert.deepEqual(lerPing('Reply from 192.168.0.1: bytes=32 time<1ms TTL=64', 1), { ms: 1, perda: 0, oscilacao: 0 });
	assert.deepEqual(lerPing('Request timed out.', 4), { ms: null, perda: 100, oscilacao: 0 });
});

test('rede: diz de quem é o problema', () => {
	const bom = { ms: 10, perda: 0, oscilacao: 1 };
	const fora = { ms: null, perda: 100, oscilacao: 0 };
	const s = (...a: Parameters<typeof diagnosticar>) => diagnosticar(...a).situacao;
	assert.equal(s(bom, bom, 20), 'boa');
	assert.equal(s(bom, fora, null), 'provedor');
	assert.equal(s(fora, fora, null), 'roteador');
	assert.equal(s(fora, bom, 20), 'boa', 'roteador que não responde ping não é problema');
	assert.equal(s(bom, bom, null), 'dns');
	assert.equal(s(bom, { ms: 30, perda: 0, oscilacao: 60 }, 20), 'instavel');
});

test('rede: contadores do netstat em português', () => {
	const saida =
		'Estatísticas de interface\r\n\r\n                           Recebidos          Enviados\r\n\r\nBytes                    1000             500\r\nPacotes unicast            10               5\r\nPacotes não unicast         2               1\r\nDescartados                 0               0\r\nErros                       0               0\r\nProtocolos desconhecidos    0\r\n';
	const a = lerContadores(saida, 0)!;
	assert.deepEqual(a, { quando: 0, recebidos: 1000, enviados: 500, pacotes: 12 });
	assert.deepEqual(trafegoEntre(a, { quando: 2000, recebidos: 3000, enviados: 500, pacotes: 32 }), {
		recebido: 1000,
		enviado: 0,
		pacotes: 10,
	});
	assert.equal(trafegoEntre(a, { quando: 2000, recebidos: 0, enviados: 0, pacotes: 0 }), null);
});

test('rede: reconhece endereços da internet', () => {
	for (const ip of ['8.8.8.8', '203.0.113.1', '2800:3f0::1', '::ffff:8.8.8.8']) assert.ok(ipPublico(ip), ip);
	for (const ip of ['192.168.0.1', '10.1.1.1', '172.20.0.1', '127.0.0.1', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1%5', '::', 'x'])
		assert.ok(!ipPublico(ip), ip);
});

const conexao = (c: Partial<ConexaoBruta>): ConexaoBruta => ({
	local: '192.168.0.5',
	porta: 50000,
	remoto: '8.8.8.8',
	portaRemota: 443,
	estado: 'Established',
	programa: 'chrome',
	caminho: 'C:\\c.exe',
	...c,
});

test('ataque: distingue enxurrada de uso normal', () => {
	const navegando = Array.from({ length: 200 }, (_v, i) => conexao({ porta: 50000 + i }));
	assert.equal(detectarAtaque(navegando, { recebido: 100e6, enviado: 1e6, pacotes: 75_000 }), null, 'download rápido');
	assert.match(detectarAtaque([], { recebido: 4e6, enviado: 0, pacotes: 60_000 })!.motivo, /pacotes pequenos/);
	const metade = Array.from({ length: 60 }, (_v, i) => conexao({ porta: 80, estado: 'SynReceived', remoto: `203.0.113.${i % 3}` }));
	const a = detectarAtaque(metade, null)!;
	assert.match(a.motivo, /SYN/);
	assert.deepEqual(
		a.origens.map((o) => o.conexoes),
		[20, 20, 20],
	);
	const insistente = [
		conexao({ estado: 'Listen', porta: 80 }),
		...Array.from({ length: 120 }, () => conexao({ porta: 80, remoto: '203.0.113.7' })),
	];
	assert.equal(detectarAtaque(insistente, null)!.origens[0]!.ip, '203.0.113.7');
});

test('rede: agrupa por programa', () => {
	const g = agruparPorPrograma([
		conexao({}),
		conexao({ remoto: '1.1.1.1' }),
		conexao({ remoto: '192.168.0.9' }),
		conexao({ programa: 'srv', caminho: 'C:\\s.exe', estado: 'Listen', porta: 3000, local: '0.0.0.0' }),
	]);
	assert.deepEqual(
		g.map((x) => [x.programa, x.conexoes, x.escutando]),
		[
			['chrome', 2, []],
			['srv', 0, [3000]],
		],
	);
});

test('atualizações: lê a tabela do winget em português', () => {
	const saida = [
		'\r   - \r   \\ \rNome                 ID              Versão  Disponível Origem',
		'-----------------------------------------------------------------',
		'7-Zip 23.01 (x64)    7zip.7zip       23.01   26.02      winget',
		'Git                  Git.Git         2.56.0  2.57.0     winget',
		'2 atualizações disponíveis.',
	].join('\r\n');
	assert.deepEqual(lerWinget(saida), [
		{ nome: '7-Zip 23.01 (x64)', id: '7zip.7zip', atual: '23.01', nova: '26.02' },
		{ nome: 'Git', id: 'Git.Git', atual: '2.56.0', nova: '2.57.0' },
	]);
	assert.deepEqual(lerWinget('Nenhuma atualização disponível.'), []);
});

test('atualizações: descobre versões sem suporte', () => {
	const v = versoesConhecidas([
		{ nome: 'Python 3.8.0 (64-bit)', versao: '3.8.150.0' },
		{ nome: 'Python Launcher', versao: '3.15.2150.0' },
		{ nome: 'Python 3.15.2 pip Bootstrap (64-bit)', versao: '3.15.2150.0' },
		{ nome: 'Java(TM) SE Development Kit 24.0.2 (64-bit)', versao: '24.0.2.0' },
		{ nome: 'Java 8 Update 503 (64-bit)', versao: '8.0.5030.1' },
		{ nome: 'Eclipse Temurin JRE with Hotspot 17.0.21.1+2 (x64)', versao: '17.0.21.10002' },
		{ nome: 'Node.js', versao: '26.14.0' },
		{ nome: 'Microsoft Windows Desktop Runtime - 5.0.10 (x86)', versao: '5.0.10.30418' },
		{ nome: 'Git', versao: '2.56' },
	]).map((x) => `${x.produto} ${x.ciclo}`);
	assert.deepEqual(v, ['python 3.8', 'oracle-jdk 24', 'oracle-jdk 8', 'eclipse-temurin 17', 'nodejs 26', 'dotnet 5']);
	const jdk = { produto: 'oracle-jdk', ciclo: '24', nome: 'JDK 24', versao: '24.0.2' };
	const lancamentos = [
		{ name: '26', isEol: false, isLts: false },
		{ name: '25', isEol: false, isLts: true },
		{ name: '24', isEol: true, eolFrom: '2025-09-16' },
	];
	const r = semSuporte(jdk, lancamentos)!;
	assert.equal(r.nova, 'versão 25');
	assert.match(r.nota, /16\/09\/2025/);
	assert.equal(semSuporte({ ...jdk, ciclo: '25' }, lancamentos), null);
});
