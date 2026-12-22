import type { AvisoPlaca, MarcaPlaca } from '../compartilhado/tipos.ts';
import { versaoNvidia, type HardwareBruto } from './ficha.ts';
import { guardado, objeto } from './guardar.ts';

// O app não sabe qual é o driver mais novo de cada placa, e poderia divergir do fabricante. Por isso só lembra
// de conferir quando o instalado já tem alguns meses.

const DIA = 86_400_000;
const MESES_PARA_AVISAR = 2;
const PAUSA = 60 * DIA;
const APPS: Record<MarcaPlaca, string> = {
	nvidia: 'NVIDIA App',
	amd: 'AMD Software: Adrenalin',
	intel: 'Intel Driver & Support Assistant',
};

const marcaDe = (texto: string): MarcaPlaca | null =>
	/nvidia/i.test(texto) ? 'nvidia' : /\bamd\b|radeon|advanced micro/i.test(texto) ? 'amd' : /intel/i.test(texto) ? 'intel' : null;

export const guardaAviso = guardado('aviso-placa.json', (b) => {
	const o = objeto(b);
	return { nunca: o.nunca === true, ate: typeof o.ate === 'number' ? o.ate : 0, versao: typeof o.versao === 'string' ? o.versao : '' };
});
type Guardado = ReturnType<typeof guardaAviso.ler>;

export function avisoDaPlaca(videos: HardwareBruto['videos'], g: Guardado, agora = Date.now()): AvisoPlaca | null {
	if (g.nunca) return null;
	// Em notebooks há duas placas. A dedicada é a que roda os jogos.
	const ordem: MarcaPlaca[] = ['nvidia', 'amd', 'intel'];
	const [v] = videos
		.flatMap((x) => {
			const marca = marcaDe(`${x.fabricante} ${x.nome}`);
			return marca && x.data ? [{ ...x, marca, data: x.data }] : [];
		})
		.sort((a, b) => ordem.indexOf(a.marca) - ordem.indexOf(b.marca));
	if (!v) return null;
	const versao = v.marca === 'nvidia' ? versaoNvidia(v.versao) : v.versao;
	const meses = Math.floor((agora - Date.parse(v.data)) / (30 * DIA));
	if (!(meses >= MESES_PARA_AVISAR) || (g.versao === versao && agora < g.ate)) return null;
	return { marca: v.marca, placa: v.nome, app: APPS[v.marca], versao, meses };
}

export const responder = (resposta: string, aviso: AvisoPlaca | null, agora = Date.now()): Guardado => {
	if (resposta === 'nunca') return { nunca: true, ate: 0, versao: '' };
	if (resposta === 'atualizado') return { nunca: false, ate: agora + PAUSA, versao: aviso?.versao ?? '' };
	if (resposta === 'voltar') return { nunca: false, ate: 0, versao: '' };
	throw new Error('Resposta desconhecida');
};
