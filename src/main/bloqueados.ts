import type { Bloqueado } from '../compartilhado/tipos.ts';
import { guardado, objeto } from './guardar.ts';

// Histórico de endereços barrados. Continua aqui por 30 dias depois de liberado, para dar para bloquear de novo.

const DIA = 86_400_000;
const GUARDAR = 30 * DIA;
const data = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const guarda = guardado('bloqueados.json', (b): Bloqueado[] =>
	(Array.isArray(b) ? b : []).flatMap((x) => {
		const o = objeto(x);
		if (typeof o.ip !== 'string' || data(o.desde) === null) return [];
		return [
			{
				ip: o.ip,
				motivo: typeof o.motivo === 'string' ? o.motivo : '',
				sozinho: o.sozinho === true,
				desde: o.desde as number,
				ate: data(o.ate),
				liberadoEm: data(o.liberadoEm),
				vezes: data(o.vezes) ?? 1,
				confiavel: o.confiavel === true,
			},
		];
	}),
);

export const listarBloqueados = (agora = Date.now()) =>
	guarda
		.ler()
		.filter((b) => b.confiavel || b.liberadoEm === null || agora - b.liberadoEm < GUARDAR)
		.sort((a, b) => Number(a.liberadoEm !== null) - Number(b.liberadoEm !== null) || b.desde - a.desde);

export function anotarBloqueio(ip: string, d: { motivo: string; sozinho: boolean; ate: number | null }, agora = Date.now()) {
	const antes = guarda.ler().find((b) => b.ip === ip);
	guarda.gravar([
		...listarBloqueados(agora).filter((b) => b.ip !== ip),
		{ ip, ...d, desde: agora, liberadoEm: null, vezes: (antes?.vezes ?? 0) + 1, confiavel: false },
	]);
}

/** Sem endereço, marca como liberados todos os temporários, que o app solta quando abre. */
export function anotarLiberacao(ip: string | undefined, confiavel = false, agora = Date.now()) {
	guarda.gravar(
		listarBloqueados(agora).map((b) =>
			(ip ? b.ip === ip : b.ate !== null && b.liberadoEm === null) ? { ...b, liberadoEm: agora, confiavel: confiavel || b.confiavel } : b,
		),
	);
}

export const esquecerBloqueado = (ip: string) => guarda.gravar(guarda.ler().filter((b) => b.ip !== ip));
export const ehConfiavel = (ip: string) => guarda.ler().some((b) => b.ip === ip && b.confiavel);
