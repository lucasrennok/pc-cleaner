import type { Dica, FichaHardware } from '../compartilhado/tipos.ts';
import { tamanho } from '../compartilhado/formato.ts';

export interface HardwareBruto {
	pc: { fabricante: string; modelo: string; notebook: boolean };
	placaMae: { fabricante: string; modelo: string; versao: string };
	bios: { fabricante: string; versao: string; data: string | null };
	windows: { nome: string; versao: string; arquitetura: string };
	processadores: {
		nome: string;
		fabricante: string;
		nucleos: number;
		threads: number;
		mhz: number;
		soquete: string;
		l2: number;
		l3: number;
		descricao: string;
	}[];
	pentes: { bytes: number; fabricante: string; modelo: string; tipo: number; velocidade: number; usando: number; lugar: string }[];
	encaixes: number;
	videos: { nome: string; fabricante: string; versao: string; data: string | null; memoria: number }[];
	telas: string[];
	discos: { nome: string; tipo: string; ligacao: string; bytes: number; saude: string; desgaste: number | null }[];
	redes: { nome: string; velocidade: string; ligada: boolean }[];
	sons: string[];
	bateria: { saude: number | null } | null;
	isolamento: boolean;
}

const TIPO_RAM: Record<number, string> = {
	20: 'DDR',
	21: 'DDR2',
	24: 'DDR3',
	26: 'DDR4',
	29: 'LPDDR3',
	30: 'LPDDR4',
	34: 'DDR5',
	35: 'LPDDR5',
};
const data = (d: string | null) => (d ? d.split('-').reverse().join('/') : '');
const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);

/** O Windows numera o driver da NVIDIA de outro jeito: 32.0.15.6213 é o 562.13. */
export function versaoNvidia(versao: string): string {
	const d = versao.replace(/\D/g, '').slice(-5);
	return d.length === 5 ? `${d.slice(0, 3)}.${d.slice(3)}` : versao;
}

const telas = (h: HardwareBruto) =>
	lista(h.telas).map((t) => {
		const [largura, altura, hz, maximo, placa] = t.split('|');
		return { resolucao: `${largura} x ${altura}`, hz: Number(hz), maximo: Number(maximo), placa: placa ?? '' };
	});

export function montarFicha(h: HardwareBruto): FichaHardware {
	const grupos: FichaHardware['grupos'] = [];
	const grupo = (nome: string, itens: [string, string | number | null | undefined][]) => {
		const cheios = itens
			.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== 0)
			.map(([k, v]) => [k, String(v).trim()] as [string, string]);
		if (cheios.length) grupos.push({ nome, itens: cheios });
	};
	const varios = (nome: string, i: number, n: number) => (n > 1 ? `${nome} ${i + 1}` : nome);
	const kb = (n: number) => (n ? tamanho(n * 1024) : null);

	grupo('Computador', [
		['Fabricante', h.pc.fabricante],
		['Modelo', h.pc.modelo],
		['Tipo', h.pc.notebook ? 'Notebook' : 'Computador de mesa'],
		['Windows', h.windows.nome],
		['Versão', h.windows.versao],
		['Arquitetura', h.windows.arquitetura],
		['Saúde da bateria', h.bateria?.saude ? `${h.bateria.saude}% da capacidade de fábrica` : null],
	]);
	lista(h.processadores).forEach((p, i, t) =>
		grupo(varios('Processador', i, t.length), [
			['Nome', p.nome],
			['Fabricante', p.fabricante.replace('GenuineIntel', 'Intel').replace('AuthenticAMD', 'AMD')],
			['Núcleos', `${p.nucleos} núcleos, ${p.threads} threads`],
			['Clock base', p.mhz ? `${(p.mhz / 1000).toFixed(2).replace('.', ',')} GHz` : null],
			['Soquete', p.soquete],
			['Cache L2', kb(p.l2)],
			['Cache L3', kb(p.l3)],
			['Identificação', p.descricao],
		]),
	);
	lista(h.videos).forEach((v, i, t) =>
		grupo(varios('Placa de vídeo', i, t.length), [
			['Nome', v.nome],
			['Fabricante', v.fabricante],
			['Memória', v.memoria > 0 ? tamanho(v.memoria) : null],
			['Driver', /nvidia/i.test(v.nome) ? versaoNvidia(v.versao) : v.versao],
			['Data do driver', data(v.data)],
		]),
	);
	const pentes = lista(h.pentes);
	grupo('Memória RAM', [
		['Total', tamanho(pentes.reduce((s, p) => s + p.bytes, 0))],
		['Encaixes', h.encaixes ? `${pentes.length} de ${h.encaixes} em uso` : null],
		...pentes.map((p, i): [string, string] => [
			p.lugar || `Pente ${i + 1}`,
			[tamanho(p.bytes), TIPO_RAM[p.tipo], p.usando && `${p.usando} MT/s`, p.fabricante, p.modelo.trim()].filter(Boolean).join(', '),
		]),
	]);
	grupo('Placa-mãe', [
		['Fabricante', h.placaMae.fabricante],
		['Modelo', h.placaMae.modelo],
		['Versão', h.placaMae.versao],
		['BIOS', [h.bios.fabricante, h.bios.versao].filter(Boolean).join(' ')],
		['Data da BIOS', data(h.bios.data)],
	]);
	telas(h).forEach((x, i, t) =>
		grupo(varios('Tela', i, t.length), [
			['Resolução', x.resolucao],
			['Taxa de atualização', x.maximo > x.hz ? `${x.hz} Hz (aceita ${x.maximo} Hz)` : `${x.hz} Hz`],
			['Ligada em', x.placa],
		]),
	);
	lista(h.discos).forEach((d, i, t) =>
		grupo(varios('Disco', i, t.length), [
			['Nome', d.nome],
			['Tipo', [d.tipo === 'Unspecified' ? '' : d.tipo, d.ligacao].filter(Boolean).join(', ')],
			['Tamanho', tamanho(d.bytes)],
			['Saúde', { Healthy: 'Boa', Warning: 'Atenção: faça backup', Unhealthy: 'Ruim: faça backup já' }[d.saude] ?? d.saude],
			['Desgaste', typeof d.desgaste === 'number' ? `${d.desgaste}%` : null],
		]),
	);
	grupo(
		'Rede',
		lista(h.redes).map((r): [string, string] => [r.nome, r.ligada ? `Ligada, ${r.velocidade}` : 'Desligada']),
	);
	grupo(
		'Som',
		lista(h.sons).map((s, i): [string, string] => [`Dispositivo ${i + 1}`, s]),
	);
	return { grupos };
}

export function dicasDoHardware(h: HardwareBruto): Dica[] {
	const dicas: Dica[] = [];
	const pentes = lista(h.pentes);
	for (const t of telas(h))
		if (t.maximo >= t.hz + 10)
			dicas.push({
				nome: `A tela está em ${t.hz} Hz e aceita ${t.maximo} Hz`,
				texto: 'Mude em Configurações, Sistema, Tela, Configurações de vídeo avançadas. É a melhoria mais fácil de notar.',
				tom: 'atencao',
			});
	const hz = Math.max(0, ...telas(h).map((t) => Math.max(t.hz, t.maximo)));
	if (hz >= 60)
		dicas.push({
			nome: `Limite o FPS em ${hz - 3}, um pouco abaixo dos ${hz} Hz da tela`,
			texto: `Quadros a mais que a tela não mostra só esquentam o PC. Com o limite, a temperatura cai e o jogo fica mais constante. Faça nas opções do jogo${lista(h.videos).some((v) => /nvidia/i.test(v.nome)) ? ' ou no Painel de Controle da NVIDIA, Gerenciar as configurações em 3D, Taxa máxima de quadros' : ''}.`,
			tom: 'info',
		});
	if (pentes.length === 1)
		dicas.push({
			nome: 'Só um pente de memória',
			texto: `Com dois pentes iguais a memória trabalha em dobro, e muitos jogos ganham FPS.${h.encaixes > 1 ? ' Há encaixe livre.' : ' Veja se o seu PC tem outro encaixe.'}`,
			tom: 'atencao',
		});
	const lenta = pentes.find((p) => p.usando && p.velocidade && p.usando < p.velocidade * 0.95);
	if (lenta)
		dicas.push({
			nome: `A memória roda a ${lenta.usando} MT/s e aceita ${lenta.velocidade}`,
			texto: 'Costuma ser o perfil XMP ou EXPO desligado na BIOS. Em notebooks, pode ser o limite do processador.',
			tom: 'info',
		});
	const total = pentes.reduce((s, p) => s + p.bytes, 0) / 1024 ** 3;
	if (total && total < 15)
		dicas.push({
			nome: `${Math.round(total)} GB de memória é pouco para jogos atuais`,
			texto: 'Feche o navegador antes de jogar. O recomendado hoje é 16 GB.',
			tom: 'atencao',
		});
	if (h.isolamento)
		dicas.push({
			nome: 'A integridade da memória está ligada',
			texto: 'Ela pode custar um pouco de FPS, mas impede que vírus entrem no núcleo do Windows. Recomendo deixar ligada.',
			tom: 'info',
		});
	if (h.pc.notebook)
		dicas.push({
			nome: 'Jogue com o notebook na tomada',
			texto: 'Na bateria, a placa de vídeo e o processador trabalham bem abaixo do que podem.',
			tom: 'info',
		});
	return dicas;
}
