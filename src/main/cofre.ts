import { createCipheriv, createDecipheriv, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CodigoRecuperacao, CofreAntigo, EstadoCofre, OpcoesSenha, Senha, SenhaNova } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { gravarInteiro, lerAte } from './guardar.ts';
import { chaveDaConta, chaveSemSenha, type ContaImportada } from './importar-senhas.ts';
import { Esperado, registrarErro } from './log.ts';

// As senhas ficam cifradas com AES-256-GCM por uma chave aleatória. Essa chave também fica cifrada, por outra
// que o scrypt calcula a partir da senha mestra. Trocar a senha mestra troca só o segundo cadeado.
// A senha mestra nunca é gravada, e não existe outro jeito de abrir.

interface Caixa {
	iv: string;
	marca: string;
	dados: string;
}
interface Arquivo {
	versao: 1;
	gerada: boolean;
	scrypt: { sal: string; N: number; r: number; p: number };
	chave: Caixa;
	itens: Caixa;
}
interface Item extends Omit<Required<SenhaNova>, 'senha'> {
	senha: string;
	mudadaEm: number;
	vazada?: number | null;
	codigos?: CodigoRecuperacao[];
}

/** 128 MB de memória por tentativa: não pesa para quem sabe a senha e atrapalha muito quem tenta adivinhar. */
const FORCA = { N: 2 ** 17, r: 8, p: 1 };
/** Sem I, L, O e U, que confundem no papel. */
const LETRAS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MINIMO = 12;

const b64 = (b: Buffer) => b.toString('base64');
const deB64 = (s: string) => Buffer.from(s, 'base64');

function fechar(chave: Buffer, dados: Buffer, uso: string): Caixa {
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', chave, iv);
	// O uso entra na conta para uma caixa não poder ser trocada pela outra.
	c.setAAD(Buffer.from(uso));
	const cifrado = Buffer.concat([c.update(dados), c.final()]);
	return { iv: b64(iv), marca: b64(c.getAuthTag()), dados: b64(cifrado) };
}

function abrir(chave: Buffer, caixa: Caixa, uso: string): Buffer {
	const d = createDecipheriv('aes-256-gcm', chave, deB64(caixa.iv), { authTagLength: 16 });
	d.setAAD(Buffer.from(uso));
	d.setAuthTag(deB64(caixa.marca));
	return Buffer.concat([d.update(deB64(caixa.dados)), d.final()]);
}

const derivar = (senha: string, s: Arquivo['scrypt']) =>
	new Promise<Buffer>((ok, falha) =>
		scrypt(senha.normalize('NFKC'), deB64(s.sal), 32, { N: s.N, r: s.r, p: s.p, maxmem: 256 * s.N * s.r }, (e, k) =>
			e ? falha(e) : ok(k),
		),
	);

/** 25 letras de 32 possíveis: 125 bits de acaso, em blocos fáceis de copiar no papel. */
export function criarCodigo(): string {
	const letras = Array.from({ length: 25 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
	return letras.match(/.{5}/g)!.join('-');
}

/** Aceita o código em minúsculas, com ou sem traços. Uma senha escolhida pela pessoa fica como foi digitada. */
export function arrumar(senha: string): string {
	const limpa = senha.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
	return limpa.length === 25 && [...limpa].every((c) => LETRAS.includes(c)) ? limpa.match(/.{5}/g)!.join('-') : senha;
}

export function gerarSenha({ tamanho, numeros, simbolos }: OpcoesSenha): string {
	const n = Math.min(64, Math.max(8, Math.round(Number(tamanho)) || 20));
	const grupos = [
		'abcdefghijkmnopqrstuvwxyz',
		'ABCDEFGHJKLMNPQRSTUVWXYZ',
		...(numeros ? ['23456789'] : []),
		...(simbolos ? ['!@#$%&*-_=+?'] : []),
	];
	const todos = grupos.join('');
	const sortear = (de: string) => de[randomInt(de.length)]!;
	// Uma de cada grupo, porque muitos sites exigem, e depois embaralha.
	const s = [...grupos.map(sortear), ...Array.from({ length: n - grupos.length }, () => sortear(todos))];
	for (let i = s.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[s[i], s[j]] = [s[j]!, s[i]!];
	}
	return s.join('');
}

export function ehFraca(senha: string): boolean {
	const tipos = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((r) => r.test(senha)).length;
	const diferentes = new Set(senha.toLowerCase()).size;
	return senha.length < 10 || diferentes < 6 || (tipos < 3 && senha.length < 16) || /^(.)\1+$|1234|qwert|senha|password|abcd/i.test(senha);
}

/**
 * Cada site mostra de um jeito: um por linha, dois por linha, com número ou traço na frente. "1234 5678" é um código só.
 * Os que já estavam riscados continuam riscados.
 */
export function lerCodigos(bruto: string, antes: CodigoRecuperacao[] = []): CodigoRecuperacao[] {
	const usados = new Set(antes.filter((c) => c.usado).map((c) => c.codigo));
	const codigos = bruto
		.slice(0, 20_000)
		.split(/[\r\n,;\t]| {2,}/)
		.map((l) =>
			l
				.replace(/^\s*(\d{1,2}[.)]\s+|[-*•☐□]\s+)?/, '')
				.trim()
				.slice(0, 100),
		)
		.filter((l) => l.length >= 4);
	return [...new Set(codigos)].slice(0, 50).map((codigo) => ({ codigo, usado: usados.has(codigo) }));
}
const codigosDe = (i: { codigos?: unknown } | null | undefined): CodigoRecuperacao[] =>
	(Array.isArray(i?.codigos) ? i.codigos : []).slice(0, 50).flatMap((c: unknown) => {
		const x = c as Partial<CodigoRecuperacao> | null;
		return typeof x?.codigo === 'string' && x.codigo ? [{ codigo: x.codigo.slice(0, 100), usado: x.usado === true }] : [];
	});

const DIA = 86_400_000;
/** Quanto tempo o cofre esquecido espera a pessoa lembrar a senha. */
export const GUARDAR_ANTIGO = 30 * DIA;
const texto = (v: unknown, limite: number) => (typeof v === 'string' ? v : '').slice(0, limite);
const ehCaixa = (c: unknown): c is Caixa =>
	typeof c === 'object' && c !== null && ['iv', 'marca', 'dados'].every((k) => typeof (c as Record<string, unknown>)[k] === 'string');

function conferirArquivo(bruto: unknown): Arquivo {
	const a = bruto as Arquivo;
	const s = a?.scrypt;
	// Limita os números para um arquivo mexido não enfraquecer a conta nem travar o PC.
	if (
		a?.versao !== 1 ||
		!ehCaixa(a.chave) ||
		!ehCaixa(a.itens) ||
		typeof s?.sal !== 'string' ||
		s.N < 2 ** 15 ||
		s.N > 2 ** 20 ||
		s.r !== 8 ||
		s.p !== 1
	)
		throw new Error('O arquivo não é uma cópia de senhas do PC Cleaner');
	return a;
}

/** 50 MB é muito mais do que qualquer cópia de verdade. */
const MAIOR_COPIA = 50 * 1024 * 1024;

export function criarCofre(
	minutosTrancar: () => number,
	agora: () => number = Date.now,
	forca = FORCA,
	/** Chamado sempre que tranca, por botão ou por falta de uso. */
	aoTrancar: () => void = () => {},
	/** Chamado depois de cada mudança no arquivo. */
	aoGravar: () => void = () => {},
) {
	const arquivo = () => path.join(pastas.dados, 'senhas.cofre');
	let aberto: { chave: Buffer; itens: Item[] } | null = null;
	let codigo: string | null = null;
	let ultimoUso = 0;
	let erros = 0;
	let esperarAte = 0;
	let tentando = false;

	/** Se só a versão anterior sobrou, alguém apagou a principal. Ainda dá para abrir. */
	const existe = () => fs.existsSync(arquivo()) || fs.existsSync(`${arquivo()}.anterior`);
	const lerDe = (onde: string) => conferirArquivo(JSON.parse(fs.readFileSync(onde, 'utf8')));
	/** Um disco com defeito pode estragar o arquivo. A versão de antes da última mudança fica ao lado, também cifrada. */
	function ler(): Arquivo {
		try {
			return lerDe(arquivo());
		} catch (erro) {
			let anterior: Arquivo;
			try {
				anterior = lerDe(`${arquivo()}.anterior`);
			} catch {
				throw new Error('O arquivo das senhas está estragado. Volte uma cópia ou use "Esqueci a senha" para começar de novo.', {
					cause: erro,
				});
			}
			registrarErro('ler senhas, usando a versão anterior', erro);
			if (fs.existsSync(arquivo())) fs.copyFileSync(arquivo(), `${arquivo()}.estragado`);
			gravarInteiro(arquivo(), JSON.stringify(anterior));
			return anterior;
		}
	}

	function trancar() {
		if (!aberto) return;
		aberto.chave.fill(0);
		aberto = null;
		aoTrancar();
	}
	const estaAberto = () => {
		if (aberto && agora() - ultimoUso > minutosTrancar() * 60_000) trancar();
		return aberto !== null;
	};
	/** Toda operação com senhas passa por aqui: tranca sozinho por falta de uso. Só o que a pessoa faz renova o prazo. */
	function exigir(renovar = true) {
		if (!estaAberto()) throw new Error('As senhas estão trancadas. Digite a senha mestra.');
		if (renovar) ultimoUso = agora();
		return aberto!;
	}

	function gravar(a: Arquivo) {
		if (fs.existsSync(arquivo())) {
			fs.rmSync(`${arquivo()}.anterior`, { force: true });
			fs.copyFileSync(arquivo(), `${arquivo()}.anterior`, fs.constants.COPYFILE_EXCL);
		}
		gravarInteiro(arquivo(), JSON.stringify(a));
		aoGravar();
	}
	const cifrarItens = (chave: Buffer, itens: Item[]) => fechar(chave, Buffer.from(JSON.stringify(itens)), 'itens');
	function guardarItens(itens: Item[], renovar = true) {
		const c = exigir(renovar);
		gravar({ ...ler(), itens: cifrarItens(c.chave, itens) });
		c.itens = itens;
	}
	async function cadeado(senha: string, chave: Buffer) {
		const s = { sal: b64(randomBytes(32)), ...forca };
		return { scrypt: s, chave: fechar(await derivar(senha, s), chave, 'chave') };
	}

	/** Guarda só o que ainda não está aqui. Nada do que já existe sai ou muda de senha, e repetir não duplica. */
	function importar(contas: (ContaImportada & { mudadaEm?: number; codigos?: CodigoRecuperacao[] })[]) {
		const { itens } = exigir();
		const porChave = new Map(itens.map((i) => [chaveDaConta(i), i]));
		const conhecidas = new Set(itens.map(chaveSemSenha));
		const novas: Item[] = [];
		const aMais = new Map<string, Partial<Item>>();
		let iguais = 0;
		let comOutraSenha = 0;
		for (const { mudadaEm, ...c } of contas) {
			const k = chaveDaConta(c);
			const igual = porChave.get(k);
			if (igual) {
				iguais++;
				// Uma conta igual só pode ter a mais a anotação e os códigos de recuperação.
				if (itens.includes(igual)) {
					const mais = {
						...(!igual.notas && c.notas ? { notas: c.notas } : {}),
						...(!codigosDe(igual).length && c.codigos?.length ? { codigos: c.codigos } : {}),
					};
					if (Object.keys(mais).length) aMais.set(igual.id, mais);
				}
				continue;
			}
			if (conhecidas.has(chaveSemSenha(c))) comOutraSenha++;
			const nova: Item = { id: randomUUID(), ...c, mudadaEm: mudadaEm ?? agora(), vazada: null };
			porChave.set(k, nova);
			novas.push(nova);
		}
		if (novas.length || aMais.size) guardarItens([...itens.map((i) => ({ ...i, ...aMais.get(i.id) })), ...novas]);
		return { iguais, importadas: novas.length, comOutraSenha };
	}

	/** Tenta a senha em um arquivo. Os erros contam juntos, no arquivo daqui ou em uma cópia. */
	async function abrirChave(a: Arquivo, senha: string): Promise<Buffer> {
		if (agora() < esperarAte) throw new Error(`Muitas tentativas. Espere ${Math.ceil((esperarAte - agora()) / 1000)} segundos.`);
		if (tentando) throw new Error('Ainda conferindo a tentativa anterior');
		tentando = true;
		try {
			const k = await derivar(arrumar(texto(senha, 1000)), a.scrypt);
			try {
				const chave = abrir(k, a.chave, 'chave');
				erros = 0;
				return chave;
			} catch {
				// A partir do quinto erro, a espera dobra: 30 s, 1 min, 2 min... até 1 hora.
				if (++erros >= 5) esperarAte = agora() + Math.min(3600, 30 * 2 ** (erros - 5)) * 1000;
				throw new Esperado('Senha mestra errada');
			} finally {
				k.fill(0);
			}
		} finally {
			tentando = false;
		}
	}
	const lerItens = (chave: Buffer, a: Arquivo) => JSON.parse(abrir(chave, a.itens, 'itens').toString('utf8')) as Item[];

	function lerCopia(origem: string): Arquivo {
		let bruto: unknown;
		try {
			bruto = JSON.parse(lerAte(origem, MAIOR_COPIA));
		} catch {
			throw new Error('O arquivo não é uma cópia de senhas do PC Cleaner');
		}
		return conferirArquivo(bruto);
	}

	// ---------- Cofres de senhas mestras esquecidas ----------
	// Continuam cifrados com a senha antiga, que o app não sabe. Só servem para quem lembrar dela.

	const pastaAntigos = () => path.join(pastas.dados, 'cofres-antigos');
	const NOME_ANTIGO = /^(\d{1,15})\.cofre$/;
	/** Apaga os vencidos e devolve os outros. */
	function antigos(): CofreAntigo[] {
		if (!fs.existsSync(pastaAntigos())) return [];
		return fs
			.readdirSync(pastaAntigos())
			.flatMap((n) => {
				const quando = Number(NOME_ANTIGO.exec(n)?.[1]);
				if (!quando) return [];
				if (agora() - quando > GUARDAR_ANTIGO) {
					fs.rmSync(path.join(pastaAntigos(), n), { force: true });
					return [];
				}
				return [{ id: String(quando), guardadoEm: quando, venceEm: quando + GUARDAR_ANTIGO }];
			})
			.sort((a, b) => b.guardadoEm - a.guardadoEm);
	}
	function arquivoAntigo(id: string) {
		if (!antigos().some((a) => a.id === id)) throw new Esperado('Esse cofre não está mais guardado');
		return path.join(pastaAntigos(), `${id}.cofre`);
	}

	/** Um arquivo estragado não pode esconder a tela que deixa começar de novo. */
	const foiGerada = () => {
		try {
			return ler().gerada;
		} catch {
			return false;
		}
	};
	const estado = (): EstadoCofre => ({
		novo: !existe(),
		aberto: estaAberto(),
		gerada: existe() && foiGerada(),
		espera: Math.max(0, Math.ceil((esperarAte - agora()) / 1000)),
		antigos: antigos(),
	});
	const achar = (id: string) => {
		const i = exigir().itens.find((x) => x.id === id);
		if (!i) throw new Error('Essa conta não existe mais');
		return i;
	};

	return {
		arquivo,
		estado,
		trancar,
		/** Para as partes perigosas do app, que usam a mesma senha. */
		exigir: () => void exigir(),
		criar(): string {
			if (existe()) throw new Error('A senha mestra já existe');
			return (codigo ??= criarCodigo());
		},
		async confirmar(final: string) {
			if (existe() || !codigo) throw new Error('Peça um código novo');
			const dado = Buffer.from(arrumar(final.trim()).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').slice(-5).padEnd(5));
			if (dado.length !== 5 || !timingSafeEqual(dado, Buffer.from(codigo.slice(-5))))
				throw new Error('O último bloco não bate com o código. Confira o papel.');
			const chave = randomBytes(32);
			gravar({ versao: 1, gerada: true, ...(await cadeado(codigo, chave)), itens: cifrarItens(chave, []) });
			codigo = null;
			aberto = { chave, itens: [] };
			ultimoUso = agora();
			return estado();
		},
		async abrir(senha: string) {
			const a = ler();
			const chave = await abrirChave(a, senha);
			aberto = { chave, itens: lerItens(chave, a) };
			ultimoUso = agora();
			return estado();
		},
		async trocar(nova: string, repetida: string) {
			const { chave } = exigir();
			if (nova !== repetida) throw new Error('As duas senhas não são iguais');
			if (nova.length < MINIMO) throw new Error(`Use pelo menos ${MINIMO} letras. Uma frase com 4 palavras soltas funciona bem.`);
			if (ehFraca(nova)) throw new Error('Essa senha é fácil de adivinhar. Tente uma frase com palavras soltas.');
			gravar({ ...ler(), gerada: false, ...(await cadeado(arrumar(nova), chave)) });
			// A cópia anterior ainda abriria com a senha antiga.
			fs.rmSync(`${arquivo()}.anterior`, { force: true });
			return estado();
		},
		/** Sem a senha mestra não há como abrir o cofre. Tira ele do caminho para a pessoa começar outro, vazio. */
		esquecer(guardar: boolean) {
			if (!existe()) throw new Esperado('Ainda não há senha mestra neste PC');
			// Traz de volta a principal, se só a anterior sobrou. Estragadas as duas, não há o que guardar.
			if (!fs.existsSync(arquivo()))
				try {
					ler();
				} catch (erro) {
					registrarErro('trazer o cofre de volta', erro);
				}
			trancar();
			if (guardar && fs.existsSync(arquivo())) {
				fs.mkdirSync(pastaAntigos(), { recursive: true });
				fs.renameSync(arquivo(), path.join(pastaAntigos(), `${agora()}.cofre`));
			} else fs.rmSync(arquivo(), { force: true });
			for (const n of ['anterior', 'estragado']) fs.rmSync(`${arquivo()}.${n}`, { force: true });
			codigo = null;
			return estado();
		},
		apagarAntigo(id: string) {
			fs.rmSync(arquivoAntigo(id));
			return estado();
		},
		arquivoAntigo,
		listar(renovar = true): Senha[] {
			const { itens } = exigir(renovar);
			const contar = (id: string) => {
				const c = codigosDe(itens.find((x) => x.id === id));
				return { total: c.length, livres: c.filter((x) => !x.usado).length };
			};
			return itens
				.map(({ senha, vazada, codigos: _, ...i }) => ({
					...i,
					codigos: contar(i.id),
					vazada: vazada ?? null,
					fraca: ehFraca(senha),
					repetida: itens.filter((x) => x.senha === senha).length - 1,
				}))
				.sort((a, b) => a.nome.localeCompare(b.nome));
		},
		ver: (id: string) => achar(id).senha,
		salvar(s: SenhaNova) {
			const { itens } = exigir();
			const antes = s.id ? achar(s.id) : null;
			const nome = texto(s.nome, 200).trim();
			const senha = texto(s.senha, 1000) || antes?.senha || '';
			if (!nome) throw new Error('Dê um nome para a conta');
			if (!senha) throw new Error('Digite ou gere uma senha');
			const item: Item = {
				id: antes?.id ?? randomUUID(),
				nome,
				usuario: texto(s.usuario, 300).trim(),
				site: texto(s.site, 500).trim(),
				notas: texto(s.notas, 5000),
				senha,
				mudadaEm: antes && antes.senha === senha ? antes.mudadaEm : agora(),
				vazada: antes && antes.senha === senha ? (antes.vazada ?? null) : null,
				...(antes?.codigos ? { codigos: antes.codigos } : {}),
			};
			guardarItens(antes ? itens.map((x) => (x.id === item.id ? item : x)) : [...itens, item]);
		},
		codigos: (id: string) => codigosDe(achar(id)),
		salvarCodigos(id: string, bruto: string) {
			const codigos = lerCodigos(texto(bruto, 20_000), codigosDe(achar(id)));
			guardarItens(exigir().itens.map((x) => (x.id === id ? { ...x, codigos } : x)));
		},
		riscarCodigo(id: string, posicao: number, usado: boolean) {
			const codigos = codigosDe(achar(id));
			if (!codigos[posicao]) throw new Esperado('Esse código não está mais aqui');
			codigos[posicao] = { ...codigos[posicao], usado };
			guardarItens(exigir().itens.map((x) => (x.id === id ? { ...x, codigos } : x)));
			return codigos;
		},
		excluir(id: string) {
			achar(id);
			guardarItens(exigir().itens.filter((x) => x.id !== id));
			// A versão anterior do arquivo ainda teria a conta excluída.
			fs.rmSync(`${arquivo()}.anterior`, { force: true });
		},
		importar,
		/** Pergunta de cada senha se ela já vazou. Se o cofre trancar no meio, para. */
		async conferirVazadas(vezes: (senha: string) => Promise<number>, renovar = true) {
			const resultado = new Map<string, number>();
			for (const senha of new Set(exigir(renovar).itens.map((i) => i.senha))) resultado.set(senha, await vezes(senha));
			const { itens } = exigir(renovar);
			guardarItens(
				itens.map((i) => ({ ...i, vazada: resultado.get(i.senha) ?? i.vazada ?? null })),
				renovar,
			);
			return exigir(renovar)
				.itens.filter((i) => i.vazada)
				.map((i) => i.nome);
		},
		salvarCopia(destino: string) {
			exigir();
			fs.copyFileSync(arquivo(), destino);
		},
		/** Só para um PC sem nenhuma senha guardada: a cópia passa a ser o arquivo daqui. */
		adotarCopia(origem: string) {
			if (existe()) throw new Error('Já há senhas neste PC. Abra as suas e junte a cópia.');
			gravarInteiro(arquivo(), JSON.stringify(lerCopia(origem)));
			codigo = null;
			return estado();
		},
		/** Soma as contas de uma cópia às daqui. Devolve null se a cópia tem outra senha mestra e ela não foi dita. */
		async juntarCopia(origem: string, senha: string | null) {
			const { chave } = exigir();
			const copia = lerCopia(origem);
			let itens: Item[];
			try {
				// Uma cópia feita deste mesmo arquivo abre com a chave que já está aqui.
				itens = lerItens(chave, copia);
			} catch {
				if (senha === null) return null;
				const outra = await abrirChave(copia, senha);
				itens = lerItens(outra, copia);
				outra.fill(0);
			}
			const contas = (Array.isArray(itens) ? itens : []).flatMap((i) => {
				const c = {
					nome: texto(i?.nome, 200).trim(),
					site: texto(i?.site, 500).trim(),
					usuario: texto(i?.usuario, 300).trim(),
					senha: texto(i?.senha, 1000),
					notas: texto(i?.notas, 5000),
					mudadaEm: Number.isFinite(i?.mudadaEm) ? i.mudadaEm : agora(),
					codigos: codigosDe(i),
				};
				return c.nome && c.senha ? [c] : [];
			});
			return importar(contas);
		},
	};
}

export type Cofre = ReturnType<typeof criarCofre>;
