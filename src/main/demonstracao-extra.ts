import type { Api, ArquivoVigiado, EstadoMedidor, Medicao } from '../compartilhado/tipos.ts';
import { criarAparelhos } from './aparelhos.ts';
import { antesDoWindows } from './arquivos-vigiados.ts';
import { criarPlacaJogo } from './placa-jogo.ts';

// Mais telas da demonstração. Aparelhos e placa de vídeo usam o código de verdade, com uma rede e um registro inventados.

type Extra = Pick<
	Api,
	| 'analisarAparelhos'
	| 'apelidarAparelho'
	| 'marcarAparelho'
	| 'esquecerAparelho'
	| 'verPortas'
	| 'pararPortas'
	| 'abrirRoteador'
	| 'analisarIntegridade'
	| 'aceitarArquivos'
	| 'vigiarArquivo'
	| 'deixarDeVigiar'
	| 'pesquisarVigiado'
	| 'abrirAjudaAntivirus'
	| 'analisarPlacas'
	| 'mudarPlaca'
	| 'adicionarJogo'
	| 'estadoMedidor'
	| 'programasParaMedir'
	| 'medirFps'
	| 'apagarMedicao'
>;

export function criarDemonstracaoExtra(espera: <T>(valor: T, texto?: string) => Promise<T>): Extra {
	const mac = (fim: string) => `F0-00-5E-10-00-${fim}`;
	const aparelhos = criarAparelhos({
		roteador: async () => '192.168.0.1',
		interfaces: () => ({
			'Wi-Fi': [
				{
					address: '192.168.0.20',
					netmask: '255.255.255.0',
					family: 'IPv4',
					mac: 'f0:00:5e:10:00:14',
					internal: false,
					cidr: '192.168.0.20/24',
				},
			],
		}),
		procurar: () =>
			espera(
				{
					roteador: '192.168.0.1',
					vizinhos: [
						{ ip: '192.168.0.1', mac: mac('01') },
						{ ip: '192.168.0.12', mac: mac('0C') },
						{ ip: '192.168.0.31', mac: '02-00-5E-10-00-1F' },
						{ ip: '192.168.0.47', mac: mac('2F') },
					],
					nomes: [{ ip: '192.168.0.31', nome: 'Celular-da-Ana' }],
					respondem: ['192.168.0.1', '192.168.0.12'],
					upnp: [
						{ ip: '192.168.0.1', nome: 'Roteador de Exemplo', fabricante: 'Fabricante Fictício', modelo: 'AX-1' },
						{ ip: '192.168.0.12', nome: 'TV da sala', fabricante: 'TVs Fictícias', modelo: 'Smart TV 50' },
					],
				},
				'Perguntando quem está na rede',
			),
		bater: async (ip, porta) => (ip === '192.168.0.47' ? porta === 554 || porta === 80 || porta === 34567 : porta === 80),
		abrirSite: async () => {},
		anotar: () => {},
		avisar: () => {},
	});

	const registro = new Map<string, string>();
	const jogos = [
		{ caminho: 'D:\\Jogos\\Aventura\\aventura.exe', nome: 'Aventura' },
		{ caminho: 'D:\\Jogos\\Corrida\\corrida.exe', nome: 'Corrida' },
	];
	const placas = criarPlacaJogo({
		ler: async () => ({
			placas: ['Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 3060 Laptop GPU'],
			escolhas: [...registro].map(([caminho, valor]) => ({ caminho, valor })),
		}),
		gravar: async (c, v) => void (v === null ? registro.delete(c) : registro.set(c, v)),
		marcados: () => jogos,
		sempre: () => false,
		escolherJogo: async () => null,
		existe: () => true,
	});

	const dia = 86_400_000;
	const conhecidos = new Set<string>();
	const arquivo = (
		id: string,
		grupo: ArquivoVigiado['grupo'],
		nome: string,
		oQue: string,
		mais: Partial<ArquivoVigiado> = {},
	): ArquivoVigiado => ({
		id,
		nome,
		caminho: grupo === 'sistema' ? `C:\\Windows\\System32\\${nome}` : `C:\\Windows\\System32\\drivers\\etc\\${nome}`,
		grupo,
		oQue,
		estado: 'igual',
		nivel: 'ok',
		assinante: grupo === 'sistema' ? 'Microsoft Windows' : '',
		texto: 'Igual à última vez.',
		desde: Date.now() - 40 * dia,
		extra: false,
		...mais,
	});
	const itens = () =>
		[
			arquivo('i1', 'sistema', 'exemplo.sys', 'Driver em uso', {
				estado: 'assinatura',
				nivel: 'perigo',
				assinante: '',
				texto: 'Foi mexido depois de assinado: o conteúdo não bate com a assinatura. É o sinal mais forte de adulteração.',
			}),
			arquivo('i2', 'fixo', 'hosts', 'Diz para onde cada site leva. Um vírus muda para mandar você a um site falso.', {
				estado: 'mudou',
				nivel: 'atencao',
				texto: 'O conteúdo mudou. Se não foi você nem um programa que instalou, confira.',
				desde: Date.now(),
			}),
			arquivo('i3', 'sistema', 'ntoskrnl.exe', 'Núcleo do Windows', {
				estado: 'atualizado',
				nivel: 'info',
				texto: 'Atualizado, com a assinatura de Microsoft Windows.',
				desde: Date.now() - 2 * dia,
			}),
			arquivo('i4', 'sistema', 'lsass.exe', 'Confere a sua senha do Windows'),
			arquivo('i5', 'sistema', 'winlogon.exe', 'Tela de entrada'),
			arquivo('i6', 'fixo', 'services', 'Lista de portas e protocolos. Só muda com o Windows.'),
		].map((i): ArquivoVigiado =>
			conhecidos.has(i.id) ? { ...i, estado: 'igual', nivel: 'ok', texto: 'Você já conferiu este arquivo.' } : i,
		);

	let medicoes: Medicao[] = (
		[
			['depois', 97.4, 71.2, 1.5, 1],
			['antes', 82.1, 48.9, 6.2, 1.1],
		] as const
	).map(([momento, media, baixo, travadas, ha]) => ({
		id: momento,
		jogo: 'Aventura',
		quando: Date.now() - ha * dia,
		segundos: 60,
		momento,
		media,
		baixo,
		travadas,
		quadros: 5000,
		modoJogo: momento === 'depois',
	}));
	const medidor = async (): Promise<EstadoMedidor> => ({ medindo: null, erro: '', medicoes });

	return {
		...aparelhos.op,
		...placas.op,
		analisarIntegridade: () =>
			espera(
				{
					primeira: false,
					criada: Date.now() - 40 * dia,
					anterior: Date.now() - dia,
					completo: true,
					secureBoot: true,
					modoDeTeste: false,
					semAcesso: 0,
					itens: itens(),
					antesDoWindows: antesDoWindows([{ nome: 'Microsoft Defender', ligado: true, atualizado: true }]),
				},
				'Conferindo assinaturas',
			),
		aceitarArquivos: async (ids) => {
			for (const i of ids) conhecidos.add(i);
			return { feitos: ids.length, bytes: 0, avisos: [], backupId: null };
		},
		vigiarArquivo: async () => null,
		deixarDeVigiar: async () => {},
		pesquisarVigiado: async () => {},
		abrirAjudaAntivirus: async () => {},
		estadoMedidor: medidor,
		programasParaMedir: () => espera(jogos),
		medirFps: medidor,
		apagarMedicao: (id) => {
			medicoes = medicoes.filter((m) => m.id !== id);
			return medidor();
		},
	};
}
