import type { NovoEvento } from '../compartilhado/tipos.ts';
import { guardado, objeto } from './guardar.ts';

// O próprio disco mede a sua saúde e conta ao Windows. Nem toda falha avisa antes, então isto não substitui uma cópia.

export interface DiscoBruto {
	id: string;
	nome: string;
	tipo: string;
	/** Healthy, Warning ou Unhealthy. */
	saude: string;
	/** Quanto da vida útil prevista já foi, em porcentagem. */
	desgaste: number | null;
	/** Leituras que falharam e não deram para corrigir. */
	erros: number | null;
	/** O disco disse que vai falhar. */
	prevista: boolean;
}

interface Visto {
	nivel: number;
	erros: number;
}
/** O que já foi avisado de cada disco. */
export const discosVistos = guardado('discos-vistos.json', (b): Record<string, Visto> =>
	Object.fromEntries(
		Object.entries(objeto(b)).flatMap(([id, x]) => {
			const o = objeto(x);
			return typeof o.nivel === 'number' && typeof o.erros === 'number' ? [[id, { nivel: o.nivel, erros: o.erros }]] : [];
		}),
	),
);

const COPIE = 'Copie hoje o que importa para outro disco ou para a nuvem.';

/** 0 bom, de 1 a 3 pelo desgaste, 4 e 5 pelo que o próprio disco avisou. */
function nivelDe(d: DiscoBruto): [number, string] {
	if (d.prevista || d.saude === 'Unhealthy') return [5, `O disco avisou que vai falhar. ${COPIE}`];
	if (d.saude === 'Warning') return [4, `O disco avisou que tem problema. ${COPIE}`];
	const g = d.desgaste ?? 0;
	// Alguns modelos informam números sem sentido, acima de 100.
	if (g > 100) return [0, ''];
	const texto = `Já gastou ${g}% da vida útil prevista. Ainda funciona, mas planeje a troca e mantenha uma cópia do que importa.`;
	return g >= 95 ? [3, texto] : g >= 90 ? [2, texto] : g >= 80 ? [1, texto] : [0, ''];
}

/** Avisa uma vez por piora, e não todo dia. */
export function avaliarDiscos(
	discos: DiscoBruto[],
	vistos: Record<string, Visto>,
): { avisos: NovoEvento[]; vistos: Record<string, Visto> } {
	const avisos: NovoEvento[] = [];
	// Um disco externo desligado agora continua na memória.
	const novos = { ...vistos };
	for (const d of discos) {
		const antes = Object.hasOwn(vistos, d.id) ? vistos[d.id] : undefined;
		const [nivel, texto] = nivelDe(d);
		const erros = d.erros ?? antes?.erros ?? 0;
		const por = (gravidade: NovoEvento['gravidade'], titulo: string, detalhe: string) =>
			avisos.push({ tipo: 'disco', gravidade, titulo, detalhe, alvo: d.nome });
		if (nivel > (antes?.nivel ?? 0))
			por(nivel >= 4 ? 'perigo' : 'atencao', `${nivel >= 4 ? 'Disco em risco' : 'Disco gasto'}: ${d.nome}`, texto);
		else if (antes && erros > antes.erros)
			por(
				'atencao',
				`Erros de leitura no disco: ${d.nome}`,
				`Apareceram ${erros - antes.erros} desde a última vez. Se continuar subindo, o disco está falhando. ${COPIE}`,
			);
		novos[d.id] = { nivel, erros };
	}
	return { avisos, vistos: novos };
}
