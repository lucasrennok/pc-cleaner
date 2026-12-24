import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { diaDe } from '../compartilhado/formato.ts';
import type { CopiaAutomatica, NovoEvento } from '../compartilhado/tipos.ts';
import { gravarInteiro, guardado, lerAte, objeto } from './guardar.ts';
import { Esperado, registrarErro, registrarInfo, textoDoErro } from './log.ts';

// Copia o arquivo das senhas para outro disco sempre que ele muda. A cópia sai cifrada, igual ao original, e só abre com a
// senha mestra. Quem escolhe a pasta é a pessoa, em uma janela do Windows: a tela nunca manda um caminho.

const DIA = 86_400_000;
/** Uma por dia de uso. As mais velhas saem. */
export const GUARDAR = 10;
const NOME = /^senhas-\d{4}-\d{2}-\d{2}-([0-9a-f]{8})\.cofre$/;
const MAIOR = 50 * 1024 * 1024;

const guarda = guardado('copia-senhas.json', (b) => {
	const o = objeto(b);
	const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
	return {
		pasta: typeof o.pasta === 'string' && path.isAbsolute(o.pasta) ? o.pasta : null,
		ultima: n(o.ultima),
		/** Desde quando não consegue copiar. */
		falhaDesde: n(o.falhaDesde),
		avisado: o.avisado === true,
		conteudo: typeof o.conteudo === 'string' ? o.conteudo : '',
	};
});

/** Muda quando a senha mestra muda, para uma cópia nunca passar por cima da de outro cofre. */
const donoDe = (texto: string) => {
	const sal = objeto(objeto(JSON.parse(texto)).scrypt).sal;
	if (typeof sal !== 'string') throw new Error('O arquivo de senhas não está inteiro');
	return createHash('sha256').update(sal).digest('hex').slice(0, 8);
};
const raizDe = (p: string) => path.parse(path.resolve(p)).root.toLowerCase();

export function criarCopiaAutomatica(f: {
	arquivo(): string;
	escolherPasta(): Promise<string | null>;
	anotar(e: NovoEvento): void;
	agora?: () => number;
}) {
	const agora = f.agora ?? Date.now;
	let erro = '';

	const doApp = (pasta: string) =>
		fs
			.readdirSync(pasta)
			.filter((n) => NOME.test(n))
			.sort()
			.reverse();

	function copiar(pasta: string) {
		const texto = lerAte(f.arquivo(), MAIOR);
		const dono = donoDe(texto);
		if (!fs.existsSync(pasta)) throw new Esperado('A pasta não está disponível. O disco ou o pendrive está ligado?');
		gravarInteiro(path.join(pasta, `senhas-${diaDe(new Date(agora()))}-${dono}.cofre`), texto);
		for (const n of doApp(pasta)
			.filter((x) => NOME.exec(x)![1] === dono)
			.slice(GUARDAR))
			fs.rmSync(path.join(pasta, n), { force: true });
		return createHash('sha256').update(texto).digest('hex');
	}

	const estado = (): CopiaAutomatica => {
		const g = guarda.ler();
		return {
			pasta: g.pasta,
			ultima: g.ultima,
			erro: g.falhaDesde ? erro || 'A última cópia não deu certo.' : '',
			mesmoDisco: g.pasta !== null && raizDe(g.pasta) === raizDe(f.arquivo()),
		};
	};

	/** Copia se o arquivo mudou desde a última vez. Nunca atrapalha quem está salvando uma senha. */
	function conferir(forcar = false) {
		const g = guarda.ler();
		if (!g.pasta || !fs.existsSync(f.arquivo())) return;
		try {
			const atual = createHash('sha256').update(lerAte(f.arquivo(), MAIOR)).digest('hex');
			if (!forcar && !g.falhaDesde && atual === g.conteudo) return;
			const conteudo = copiar(g.pasta);
			erro = '';
			guarda.gravar({ ...g, ultima: agora(), falhaDesde: null, avisado: false, conteudo });
		} catch (e) {
			erro = textoDoErro(e);
			const falhaDesde = g.falhaDesde ?? agora();
			if (!g.falhaDesde) registrarErro('copiar senhas', e);
			// Um pendrive fora por um dia é normal. Por três, a cópia já não protege ninguém.
			const avisar = !g.avisado && agora() - falhaDesde >= 3 * DIA;
			guarda.gravar({ ...g, falhaDesde, avisado: g.avisado || avisar });
			if (avisar)
				f.anotar({
					tipo: 'app',
					gravidade: 'atencao',
					aba: 'senhas',
					titulo: 'A cópia das senhas está parada há 3 dias',
					detalhe: `${erro} Se o disco daqui falhar, as senhas novas se perdem.`,
				});
		}
	}

	return {
		estado,
		conferir,
		async escolher(): Promise<CopiaAutomatica> {
			const pasta = await f.escolherPasta();
			if (!pasta) return estado();
			const conteudo = copiar(pasta);
			erro = '';
			guarda.gravar({ pasta, ultima: agora(), falhaDesde: null, avisado: false, conteudo });
			registrarInfo('cópia automática das senhas ligada');
			return estado();
		},
		/** As cópias que já existem ficam onde estão. */
		parar() {
			guarda.apagar();
			erro = '';
			return estado();
		},
		/** Depois de trocar a senha mestra, as cópias antigas ainda abririam com a senha velha. */
		trocouSenha(antes: string) {
			conferir(true);
			const g = guarda.ler();
			if (!g.pasta || g.falhaDesde) return;
			for (const n of doApp(g.pasta)) if (NOME.exec(n)![1] === antes) fs.rmSync(path.join(g.pasta, n), { force: true });
		},
		dono: () => (fs.existsSync(f.arquivo()) ? donoDe(lerAte(f.arquivo(), MAIOR)) : ''),
	};
}
