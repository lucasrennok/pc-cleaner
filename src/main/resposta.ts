// Um site invadido, ou alguém no meio do caminho, poderia responder com gigabytes até o app acabar com a memória.

const PADRAO = 8 * 1024 * 1024;

export async function lerBytes(r: Response, maximo = PADRAO): Promise<Buffer> {
	const partes: Uint8Array[] = [];
	let total = 0;
	if (!r.body) return Buffer.alloc(0);
	const leitor = (r.body as ReadableStream<Uint8Array>).getReader();
	for (;;) {
		const { done, value } = await leitor.read();
		if (done) return Buffer.concat(partes);
		total += value.length;
		if (total > maximo) {
			await leitor.cancel().catch(() => {});
			throw new Error('A resposta do site é grande demais para ser verdadeira');
		}
		partes.push(value);
	}
}
export const lerTextoDe = async (r: Response, maximo?: number) => (await lerBytes(r, maximo)).toString('utf8');
export const lerJsonDe = async (r: Response, maximo?: number): Promise<unknown> => JSON.parse(await lerTextoDe(r, maximo));
