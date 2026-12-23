import type { Dica, Jogo } from '../compartilhado/tipos.ts';
import { tamanho } from '../compartilhado/formato.ts';
import { pastas } from './caminhos.ts';

// O que faz jogos travarem ou fecharem sozinhos, e não só perder FPS.

export interface EstabilidadeBruta {
	abertos: string[];
	memoriaVirtual: boolean | null;
	discos: { letra: string; livre: number; total: number; tipo: string }[];
}

/** Programas que desenham por cima do jogo. Os da segunda lista só pesam se a sobreposição estiver ligada neles. */
const SOBREPOE: [RegExp, string, string][] = [
	[/^medal(encoder)?$/i, 'Medal', 'grava o tempo todo para guardar os clipes'],
	[/^overwolf$/i, 'Overwolf', 'mostra janelas por cima do jogo'],
	[/^rtss$/i, 'RivaTuner', 'é o contador do MSI Afterburner'],
	[/^(nvidia overlay|nvidia share)$/i, 'NVIDIA', 'desligue com Alt+Z'],
	[/^gameoverlayui(64)?$/i, 'Steam', 'desligue em Configurações, Em jogo'],
	[/^(gamebar|gamebarftserver)$/i, 'Xbox Game Bar', 'desligue em Configurações do Windows, Jogos'],
	[/^(amdrsserv|radeonsoftware)$/i, 'AMD Adrenalin', 'desligue em Preferências, Sobreposição'],
	[/^(fraps|fpsmonitor)$/i, 'Contador de FPS', 'feche enquanto joga'],
];
const TALVEZ: [RegExp, string][] = [[/^discord(ptb|canary)?$/i, 'Discord']];

export function sobreposicoes(abertos: string[]) {
	const certas = SOBREPOE.filter(([re]) => abertos.some((n) => re.test(n))).map(([, nome, como]) => ({ nome, como }));
	return { certas, talvez: TALVEZ.filter(([re]) => abertos.some((n) => re.test(n))).map(([, nome]) => nome) };
}

export function avisoDeSobreposicao(abertos: string[]): { titulo: string; detalhe: string } | null {
	const { certas, talvez } = sobreposicoes(abertos);
	if (!certas.length) return null;
	return {
		titulo: `Sobreposição ligada: ${certas.map((c) => c.nome).join(', ')}`,
		detalhe: `Desenhar por cima do jogo pode tirar FPS e causar travadas. ${certas.map((c) => `${c.nome}: ${c.como}`).join('. ')}.${talvez.length ? ` Confira também a do ${talvez.join(' e do ')}.` : ''}`,
	};
}

export function avisosDeEstabilidade(b: EstabilidadeBruta, jogos: Jogo[]): Dica[] {
	const dicas: Dica[] = [];
	if (b.memoriaVirtual === false)
		dicas.push({
			nome: 'A memória virtual está desligada',
			texto:
				'Quando a memória enche, o jogo fecha sozinho. Ligue em Configurações avançadas do sistema, Desempenho, Avançado, Memória virtual, e marque para o Windows cuidar do tamanho.',
			tom: 'atencao',
		});
	const comJogos = new Set(jogos.map((j) => j.caminho.slice(0, 2).toUpperCase()));
	const sistema = pastas.windows.slice(0, 2).toUpperCase();
	for (const d of b.discos) {
		const letra = d.letra.toUpperCase();
		if (letra !== sistema && !comJogos.has(letra)) continue;
		if (d.total && d.livre / d.total < 0.1)
			dicas.push({
				nome: `O disco ${d.letra} está quase cheio`,
				texto: `Restam ${tamanho(d.livre)}. SSD cheio fica lento, e jogos precisam de espaço para guardar o que já calcularam. Deixe pelo menos 10% livre.`,
				tom: 'atencao',
			});
		const nele = jogos.filter((j) => j.caminho.slice(0, 2).toUpperCase() === letra);
		if (/hdd/i.test(d.tipo) && nele.length)
			dicas.push({
				nome: `Jogos em um HD: ${nele
					.slice(0, 3)
					.map((j) => j.nome)
					.join(', ')}`,
				texto: `O ${d.letra} é um HD. Jogos atuais carregam cenários enquanto você anda, e no HD isso vira travada. Mude para um SSD os que você mais joga.`,
				tom: 'atencao',
			});
	}
	const s = avisoDeSobreposicao(b.abertos);
	if (s) dicas.push({ nome: s.titulo, texto: s.detalhe, tom: 'atencao' });
	return dicas;
}
