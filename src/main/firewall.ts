import path from 'node:path';
import type { OrigemBloqueada, RegraFirewall } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';

/** Uma regra no formato do registro: v2.31|Action=Allow|Active=TRUE|Dir=In|App=C:\...|Name=...| */
export function lerRegra(texto: string): Map<string, string[]> {
	const campos = new Map<string, string[]>();
	for (const parte of texto.split('|')) {
		const i = parte.indexOf('=');
		if (i > 0) campos.set(parte.slice(0, i), [...(campos.get(parte.slice(0, i)) ?? []), parte.slice(i + 1)]);
	}
	return campos;
}

const expandir = (caminho: string) =>
	caminho.replace(/%([^%]+)%/g, (tudo, nome: string) => process.env[nome] ?? (/^(SystemRoot|windir)$/i.test(nome) ? pastas.windows : tudo));

/** Resolve com "Só rede privada". */
export const REDE_PUBLICA = 'Aceita conexões até em redes públicas, como Wi-Fi de rua';

/** Devolve null para as regras do próprio Windows, que não interessam aqui. */
export function avaliarRegra(chave: string, texto: string, existe: (caminho: string) => boolean): Omit<RegraFirewall, 'id'> | null {
	const c = lerRegra(texto);
	const um = (nome: string) => c.get(nome)?.[0] ?? '';
	const doApp = chave.startsWith('PCCleaner-');
	const programa = expandir(um('App'));
	const nome = um('Name') || chave;
	if (
		!doApp &&
		(!programa || nome.startsWith('@') || programa === 'System' || programa.toLowerCase().startsWith(pastas.windows.toLowerCase() + '\\'))
	)
		return null;

	const entrada = um('Dir') === 'In';
	const permite = um('Action') === 'Allow';
	const ativa = um('Active') === 'TRUE';
	const perfis = c.get('Profile') ?? [];
	const portas = [...(c.get('LPort') ?? []), ...(c.get('LPort2_10') ?? [])].join(', ');
	const restrita = c.has('RA4') || c.has('RA6');
	const protocolo = { 6: 'TCP', 17: 'UDP', 1: 'ICMP' }[Number(um('Protocol'))] ?? '';
	const publica = !restrita && (!perfis.length || perfis.includes('Public'));
	const motivos: string[] = [];
	if (programa && /^[a-z]:\\/i.test(programa) && !existe(programa)) motivos.push('O programa não existe mais');
	else if (ativa && permite && entrada) {
		if (publica) motivos.push(REDE_PUBLICA);
		const daCasa = programa.toLowerCase().startsWith(pastas.casa.toLowerCase() + '\\');
		if (daCasa && /\\(temp|downloads|desktop)\\/i.test(programa)) motivos.push('O programa está em uma pasta provisória');
	}
	return { nome, programa, entrada, permite, ativa, portas: portas || 'Todas', protocolo, publica, doApp, motivos };
}

export const nomeDoPrograma = (caminho: string) => path.win32.basename(caminho).replace(/\.exe$/i, '');

/** Lê o log do firewall do Windows e soma as tentativas barradas por origem. */
export function lerBloqueios(log: string, limite = 30): OrigemBloqueada[] {
	const origens = new Map<string, { tentativas: number; portas: Set<string> }>();
	for (const linha of log.split(/\r?\n/)) {
		// data hora ação protocolo origem destino porta-origem porta-destino ... sentido
		const [, , acao, , origem, , , porta] = linha.split(' ');
		if (acao !== 'DROP' || !origem || !/\bRECEIVE\b/.test(linha)) continue;
		const o = origens.get(origem) ?? { tentativas: 0, portas: new Set<string>() };
		o.tentativas++;
		if (porta && porta !== '-') o.portas.add(porta);
		origens.set(origem, o);
	}
	return [...origens]
		.map(([ip, o]) => ({ ip, tentativas: o.tentativas, portas: o.portas.size }))
		.sort((a, b) => b.tentativas - a.tentativas)
		.slice(0, limite);
}
