import path from 'node:path';
import { pastas } from './caminhos.ts';
import { rodar } from './executar.ts';
import { guardado, objeto } from './guardar.ts';

// Limita o processador pelo plano de energia do próprio Windows. O valor antigo fica gravado antes da mudança,
// para voltar mesmo se o PC desligar no meio.

const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
interface Antes {
	plano: string;
	tomada: number;
	bateria: number;
}

/** Os textos do powercfg mudam com o idioma, mas os dois últimos números são sempre tomada e bateria. */
export function lerLimite(saida: string): Antes | null {
	const plano = GUID.exec(saida)?.[0];
	const n = [...saida.matchAll(/0x([0-9a-f]{8})/gi)].map((m) => parseInt(m[1]!, 16)).slice(-2);
	return plano && n.length === 2 && n.every((x) => x <= 100) ? { plano, tomada: n[0]!, bateria: n[1]! } : null;
}

const pendente = guardado<Antes | null>('energia-antes.json', (b) => {
	const o = objeto(b) as Partial<Antes>;
	const ok = (n: unknown) => typeof n === 'number' && n >= 5 && n <= 100;
	return typeof o.plano === 'string' && GUID.test(o.plano) && o.plano.length === 36 && ok(o.tomada) && ok(o.bateria) ? (o as Antes) : null;
});

const powercfg = async (...args: string[]) => {
	const { codigo, saida } = await rodar(path.join(pastas.windows, 'System32', 'powercfg.exe'), args);
	if (codigo !== 0) throw new Error(`O Windows recusou o limite do processador: ${saida.trim()}`);
	return saida;
};

async function gravar(plano: string, tomada: number, bateria: number) {
	await powercfg('/setacvalueindex', plano, 'SUB_PROCESSOR', 'PROCTHROTTLEMAX', String(tomada));
	await powercfg('/setdcvalueindex', plano, 'SUB_PROCESSOR', 'PROCTHROTTLEMAX', String(bateria));
	const atual = GUID.exec(await powercfg('/getactivescheme'))?.[0];
	// Só reativa se ainda for o plano em uso, para não trocar o plano da pessoa.
	if (atual?.toLowerCase() === plano.toLowerCase()) await powercfg('/setactive', plano);
}

export async function limitarProcessador(porcento: number | null) {
	let antes = pendente.ler();
	if (porcento === null) {
		if (!antes) return;
		await gravar(antes.plano, antes.tomada, antes.bateria);
		pendente.apagar();
		return;
	}
	if (!antes) {
		antes = lerLimite(await powercfg('/query', 'SCHEME_CURRENT', 'SUB_PROCESSOR', 'PROCTHROTTLEMAX'));
		if (!antes) throw new Error('Não entendi o plano de energia do Windows');
		pendente.gravar(antes);
	}
	await gravar(antes.plano, Math.min(porcento, antes.tomada), Math.min(porcento, antes.bateria));
}
