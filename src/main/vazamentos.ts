import { createHash } from 'node:crypto';
import type { EmailVigiado, Vazamento } from '../compartilhado/tipos.ts';
import { guardadoCifrado, objeto, textos } from './guardar.ts';
import { lerJsonDe, lerTextoDe } from './resposta.ts';

// Senhas: só os 5 primeiros caracteres do código da senha saem do PC. O Have I Been Pwned devolve todos os códigos
// que começam assim, e a comparação é feita aqui. Ninguém do outro lado fica sabendo qual era.
// E-mails: a consulta por e-mail do Have I Been Pwned é paga, então o app usa o XposedOrNot, que é gratuito.
// Nesse caso o endereço vai inteiro, e só o que a pessoa digitou. No PC, a lista fica cifrada com a conta do Windows.

export type Buscar = (url: string, opcoes?: { headers?: Record<string, string> }) => Promise<Response>;
const buscarNaRede: Buscar = (url, o) => fetch(url, { ...o, signal: AbortSignal.timeout(15_000), redirect: 'error' });

export async function vezesVazada(senha: string, buscar: Buscar = buscarNaRede): Promise<number> {
	const codigo = createHash('sha1').update(senha).digest('hex').toUpperCase();
	// O preenchimento esconde até o tamanho da resposta.
	const r = await buscar(`https://api.pwnedpasswords.com/range/${codigo.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
	if (!r.ok) throw new Error(`O Have I Been Pwned respondeu ${r.status}`);
	const linha = (await lerTextoDe(r)).split(/\r?\n/).find((l) => l.startsWith(`${codigo.slice(5)}:`));
	return linha ? Number(linha.split(':')[1]) || 0 : 0;
}

const EMAIL = /^[^\s@<>"',;:\\/()[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
export function validarEmail(v: unknown): string {
	const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
	if (e.length > 254 || !EMAIL.test(e)) throw new Error('Digite um e-mail válido');
	return e;
}

const DADOS: Record<string, string> = {
	'email addresses': 'e-mail',
	passwords: 'senha',
	usernames: 'nome de usuário',
	names: 'nome',
	'phone numbers': 'telefone',
	'physical addresses': 'endereço',
	'ip addresses': 'endereço IP',
	'dates of birth': 'data de nascimento',
	genders: 'gênero',
	'geographic locations': 'localização',
	'credit cards': 'cartão de crédito',
	'partial credit card data': 'parte do cartão',
	'government issued ids': 'documento',
	'social media profiles': 'redes sociais',
	'security questions and answers': 'perguntas de segurança',
	purchases: 'compras',
};
const frase = (v: unknown, n: number) => (typeof v === 'string' ? v : '').slice(0, n);

export function lerVazamentos(resposta: unknown): Vazamento[] {
	const detalhes = objeto(objeto(resposta).ExposedBreaches).breaches_details;
	return (Array.isArray(detalhes) ? detalhes : [])
		.map(objeto)
		.map((d) => ({
			onde: frase(d.breach, 120),
			site: frase(d.domain, 120),
			quando: frase(d.xposed_date, 20),
			dados: frase(d.xposed_data, 600)
				.split(';')
				.map((x) => x.trim())
				.filter(Boolean)
				.map((x) => (Object.hasOwn(DADOS, x.toLowerCase()) ? DADOS[x.toLowerCase()]! : x)),
			// Só "senha protegida de verdade" tira a pressa. Na dúvida, conta como exposta.
			senha: /password/i.test(frase(d.xposed_data, 600)) && !/stronghash/i.test(frase(d.password_risk, 40)),
		}))
		.filter((v) => v.onde)
		.sort((a, b) => b.quando.localeCompare(a.quando));
}

const guarda = guardadoCifrado('vazamentos.json', (b): EmailVigiado[] =>
	(Array.isArray(b) ? b : []).flatMap((x) => {
		const o = objeto(x);
		if (typeof o.email !== 'string' || !EMAIL.test(o.email)) return [];
		return [
			{
				email: o.email,
				quando: typeof o.quando === 'number' ? o.quando : null,
				vazamentos: (Array.isArray(o.vazamentos) ? o.vazamentos : []).map(objeto).map((v) => ({
					onde: frase(v.onde, 120),
					site: frase(v.site, 120),
					quando: frase(v.quando, 20),
					dados: textos(v.dados),
					senha: v.senha === true,
				})),
			},
		];
	}),
);

export const emailsVigiados = () => guarda.ler();
export const esquecerEmail = (email: string) => guarda.gravar(guarda.ler().filter((e) => e.email !== email));

/** Devolve o resultado e só o que é novo desde a última consulta. */
export async function conferirEmail(bruto: unknown, buscar: Buscar = buscarNaRede): Promise<{ item: EmailVigiado; novos: Vazamento[] }> {
	const email = validarEmail(bruto);
	const r = await buscar(`https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`);
	if (r.status === 429) throw new Error('O limite de consultas grátis por hora acabou. Tente de novo mais tarde.');
	if (!r.ok && r.status !== 404) throw new Error(`O XposedOrNot respondeu ${r.status}`);
	const vazamentos = r.status === 404 ? [] : lerVazamentos(await lerJsonDe(r));
	const antes = guarda.ler().find((e) => e.email === email);
	const conhecidos = new Set(antes?.vazamentos.map((v) => v.onde));
	const item = { email, quando: Date.now(), vazamentos };
	guarda.gravar([...guarda.ler().filter((e) => e.email !== email), item].sort((a, b) => a.email.localeCompare(b.email)));
	return { item, novos: antes?.quando ? vazamentos.filter((v) => !conhecidos.has(v.onde)) : vazamentos };
}
