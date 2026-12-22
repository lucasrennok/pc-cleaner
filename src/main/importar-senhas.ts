// Lê o arquivo de senhas que os navegadores exportam. O app não abre o cofre do navegador por conta própria:
// é assim que os ladrões de senha agem, e os antivírus bloqueiam com razão.

export interface ContaImportada {
	nome: string;
	site: string;
	usuario: string;
	senha: string;
	notas: string;
}

/** CSV com aspas, vírgulas e quebras de linha dentro dos campos (RFC 4180). */
export function lerCsv(texto: string): string[][] {
	const linhas: string[][] = [];
	let linha: string[] = [];
	let campo = '';
	let aspas = false;
	const t = texto.replace(/^\uFEFF/, '');
	const fecharLinha = () => {
		linha.push(campo);
		campo = '';
		if (linha.some((c) => c !== '')) linhas.push(linha);
		linha = [];
	};
	for (let i = 0; i < t.length; i++) {
		const c = t[i]!;
		if (aspas) {
			if (c !== '"') campo += c;
			else if (t[i + 1] === '"') {
				campo += '"';
				i++;
			} else aspas = false;
		} else if (c === '"' && campo === '') aspas = true;
		else if (c === ',') {
			linha.push(campo);
			campo = '';
		} else if (c === '\n' || c === '\r') {
			if (c === '\r' && t[i + 1] === '\n') i++;
			fecharLinha();
		} else campo += c;
	}
	fecharLinha();
	return linhas;
}

/** O endereço sem protocolo, "www." nem caminho, para comparar contas do mesmo site. */
export function siteDe(url: string): string {
	try {
		return (
			new URL(/^[a-z][\w+.-]*:/i.test(url) ? url : `https://${url}`).host.replace(/^www\./, '').toLowerCase() || url.trim().toLowerCase()
		);
	} catch {
		return url.trim().toLowerCase();
	}
}

const COLUNAS: Record<keyof ContaImportada, string[]> = {
	nome: ['name', 'title', 'nome'],
	site: ['url', 'website', 'web site', 'login_uri', 'origin'],
	usuario: ['username', 'login_username', 'user', 'usuário', 'usuario', 'login'],
	senha: ['password', 'login_password', 'senha'],
	notas: ['note', 'notes', 'comments', 'extra', 'notas'],
};

/** Chrome, Edge, Opera, Brave, Firefox e os gerenciadores mais comuns mudam só o nome das colunas. */
export function lerContas(texto: string): { contas: ContaImportada[]; invalidas: number } {
	const [titulos, ...linhas] = lerCsv(texto);
	const t = titulos?.map((x) => x.trim().toLowerCase()) ?? [];
	const coluna = (k: keyof ContaImportada) => t.findIndex((x) => COLUNAS[k].includes(x));
	const onde = { nome: coluna('nome'), site: coluna('site'), usuario: coluna('usuario'), senha: coluna('senha'), notas: coluna('notas') };
	if (onde.senha < 0 || (onde.site < 0 && onde.nome < 0)) throw new Error('Este arquivo não é uma exportação de senhas que o app conheça');
	let invalidas = 0;
	const contas = linhas.flatMap((l) => {
		const v = (i: number, n: number) => (i < 0 ? '' : (l[i] ?? '')).slice(0, n);
		const c = {
			nome: v(onde.nome, 200).trim(),
			site: v(onde.site, 500).trim(),
			usuario: v(onde.usuario, 300).trim(),
			senha: v(onde.senha, 1000),
			notas: v(onde.notas, 5000),
		};
		if (!c.senha || (!c.nome && !c.site)) {
			invalidas++;
			return [];
		}
		return [{ ...c, nome: c.nome || siteDe(c.site) }];
	});
	return { contas, invalidas };
}

/** Mesma conta com a mesma senha: já está guardada. */
export const chaveDaConta = (c: { site: string; nome: string; usuario: string; senha: string }) =>
	JSON.stringify([siteDe(c.site || c.nome), c.usuario.toLowerCase(), c.senha]);
export const chaveSemSenha = (c: { site: string; nome: string; usuario: string }) =>
	JSON.stringify([siteDe(c.site || c.nome), c.usuario.toLowerCase()]);
