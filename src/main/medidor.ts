import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Api, Medicao, NovoEvento, EstadoMedidor } from '../compartilhado/tipos.ts';
import { pastaOficina } from './ambiente.ts';
import { pastas } from './caminhos.ts';
import { guardado, objeto } from './guardar.ts';
import { Esperado, registrarErro, registrarInfo, textoDoErro } from './log.ts';

// Mede o FPS com o PresentMon, da Intel, que lê os avisos que o próprio Windows dá a cada quadro. Não entra no jogo, então
// não incomoda anti-cheat, e só gasta alguma coisa enquanto mede. O app baixa uma versão fixa e confere o código dela.

export const PRESENTMON = {
	nome: 'PresentMon-2.3.1-x64.exe',
	url: 'https://github.com/GameTechDev/PresentMon/releases/download/v2.3.1/PresentMon-2.3.1-x64.exe',
	codigo: '364e5d98d4d134bd54dd25c22ed2ca2f4883f8bc3ed6502bee0c151e3436d30c',
};
const ESPERA = 10;
const MINIMO_DE_QUADROS = 100;
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** Média, os piores 1% e as travadinhas. Se o jogo tem mais de uma imagem, vale a que mais desenha. */
export function resumir(csv: string): Pick<Medicao, 'media' | 'baixo' | 'travadas' | 'quadros'> | null {
	const [cabecalho = '', ...linhas] = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
	const colunas = cabecalho.split(',').map((c) => c.trim().toLowerCase());
	const tempo = ['msbetweenpresents', 'frametime'].map((c) => colunas.indexOf(c)).find((i) => i >= 0);
	const imagem = colunas.indexOf('swapchainaddress');
	if (tempo === undefined) return null;
	const grupos = new Map<string, number[]>();
	for (const l of linhas) {
		const c = l.split(',');
		const ms = Number(c[tempo]);
		if (!(ms > 0) || ms > 60_000) continue;
		const chave = c[imagem] ?? '';
		const g = grupos.get(chave);
		if (g) g.push(ms);
		else grupos.set(chave, [ms]);
	}
	const tempos = [...grupos.values()].sort((a, b) => b.length - a.length)[0] ?? [];
	if (tempos.length < MINIMO_DE_QUADROS) return null;
	const total = tempos.reduce((s, x) => s + x, 0);
	const ordem = [...tempos].sort((a, b) => b - a);
	const piores = ordem.slice(0, Math.max(1, Math.floor(tempos.length / 100)));
	const meio = ordem[Math.floor(ordem.length / 2)]!;
	const um = (n: number) => Math.round(n * 10) / 10;
	return {
		quadros: tempos.length,
		media: um((tempos.length * 1000) / total),
		baixo: um((piores.length * 1000) / piores.reduce((s, x) => s + x, 0)),
		// Travadinha: um quadro que demorou bem mais que o normal, o bastante para dar para notar.
		travadas: um((tempos.filter((x) => x > meio * 2.5 && x > 20).length * 60_000) / total),
	};
}

const texto = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '');
const guarda = guardado('medicoes.json', (b): Medicao[] =>
	(Array.isArray(b) ? b : []).flatMap((x) => {
		const o = objeto(x);
		const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
		const m: Medicao = {
			id: texto(o.id),
			jogo: texto(o.jogo),
			quando: n(o.quando),
			segundos: n(o.segundos),
			momento: o.momento === 'depois' ? 'depois' : 'antes',
			media: n(o.media),
			baixo: n(o.baixo),
			travadas: n(o.travadas),
			quadros: n(o.quadros),
			modoJogo: o.modoJogo === true,
		};
		return m.id && m.jogo && [m.quando, m.segundos, m.media, m.baixo, m.travadas].every(Number.isFinite) ? [m] : [];
	}),
);

export interface FerramentasMedidor {
	administrador: boolean;
	ligado(): boolean;
	/** Jogos e programas abertos que dá para medir, com o jogo da vez primeiro. */
	abertos(): Promise<{ caminho: string; nome: string }[]>;
	modoJogo(): boolean;
	baixar(url: string): Promise<Buffer>;
	rodar(programa: string, args: string[]): Promise<{ codigo: number; saida: string }>;
	anotar(e: NovoEvento): void;
	notificar(titulo: string, texto: string): void;
	agora?: () => number;
}

export function criarMedidor(f: FerramentasMedidor) {
	const agora = f.agora ?? Date.now;
	const baixado = () => path.join(pastas.dados, 'ferramentas', PRESENTMON.nome);
	let medindo: EstadoMedidor['medindo'] = null;
	let erro = '';
	let candidatos: { caminho: string; nome: string }[] = [];

	/** Devolve o programa em uma pasta que só administradores mudam. Ele roda com os poderes do app. */
	async function preparar(): Promise<string> {
		const oficina = pastaOficina();
		if (!oficina) throw new Esperado('O Windows não deixou criar uma pasta protegida para o medidor. Reinicie o PC e tente de novo.');
		const usar = (conferido: Buffer) => {
			const pasta = fs.mkdtempSync(path.join(oficina, 'fps-'));
			const exe = path.join(pasta, PRESENTMON.nome);
			fs.writeFileSync(exe, conferido, { flag: 'wx' });
			return exe;
		};
		const destino = baixado();
		try {
			const b = fs.readFileSync(destino);
			if (sha256(b) === PRESENTMON.codigo) return usar(b);
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
		}
		const b = await f.baixar(PRESENTMON.url);
		if (sha256(b) !== PRESENTMON.codigo) throw new Error('O PresentMon baixado não é o esperado, então o app não vai usar.');
		fs.mkdirSync(path.dirname(destino), { recursive: true });
		fs.rmSync(destino, { force: true });
		fs.writeFileSync(destino, b, { flag: 'wx' });
		return usar(b);
	}

	const estado = (): EstadoMedidor => ({ medindo, erro, medicoes: guarda.ler() });

	async function medir(alvo: { caminho: string; nome: string }, segundos: number, momento: Medicao['momento'], exe: string) {
		const csv = path.join(path.dirname(exe), 'fps.csv');
		try {
			const { codigo, saida } = await f.rodar(exe, [
				'--process_name',
				path.win32.basename(alvo.caminho),
				'--output_file',
				csv,
				'--no_console_stats',
				'--session_name',
				'PCCleanerFPS',
				'--stop_existing_session',
				'--no_track_input',
				'--no_track_gpu',
				'--no_track_display',
				'--delay',
				String(ESPERA),
				'--timed',
				String(segundos),
				'--terminate_after_timed',
			]);
			const r = fs.existsSync(csv) ? resumir(fs.readFileSync(csv, 'utf8')) : null;
			if (!r) {
				registrarInfo(`medidor de FPS: código ${codigo}, ${saida.trim().slice(0, 500)}`);
				throw new Esperado(`${alvo.nome} quase não desenhou nada. Deixe o jogo aberto na frente, dentro de uma partida, até acabar.`);
			}
			const m: Medicao = { id: randomUUID(), jogo: alvo.nome, quando: agora(), segundos, momento, modoJogo: f.modoJogo(), ...r };
			guarda.gravar([m, ...guarda.ler()].slice(0, 60));
			const resumo = `Média de ${String(m.media).replace('.', ',')} FPS, piores momentos em ${String(m.baixo).replace('.', ',')}.`;
			f.anotar({ tipo: 'jogo', gravidade: 'info', titulo: `FPS medido: ${alvo.nome}`, detalhe: resumo });
			f.notificar(`FPS medido: ${alvo.nome}`, resumo);
		} finally {
			fs.rmSync(path.dirname(exe), { recursive: true, force: true, maxRetries: 3 });
		}
	}

	const op = {
		estadoMedidor: async () => estado(),
		programasParaMedir: async () => (candidatos = await f.abertos()).map(({ nome, caminho }) => ({ nome, caminho })),
		/** Volta na hora. A medição corre enquanto a pessoa joga. */
		medirFps: async (caminho: string, segundos: number, momento: 'antes' | 'depois') => {
			if (!f.ligado()) throw new Esperado('Ligue o medidor de FPS primeiro');
			if (!f.administrador) throw new Esperado('Medir o FPS precisa do app aberto como administrador');
			if (medindo) throw new Esperado('Já há uma medição em andamento');
			const alvo = candidatos.find((c) => c.caminho === caminho);
			if (!alvo) throw new Esperado('Esse programa não está mais aberto. Atualize a lista.');
			const tempo = [30, 60, 120].includes(segundos) ? segundos : 60;
			erro = '';
			const comeca = agora() + ESPERA * 1000;
			medindo = { jogo: alvo.nome, comeca, termina: comeca + tempo * 1000 };
			try {
				const exe = await preparar();
				// Baixar o medidor, na primeira vez, não pode comer os 10 segundos de voltar para o jogo.
				const agoraSim = agora() + ESPERA * 1000;
				medindo = { jogo: alvo.nome, comeca: agoraSim, termina: agoraSim + tempo * 1000 };
				void medir(alvo, tempo, momento === 'depois' ? 'depois' : 'antes', exe)
					.catch((e: unknown) => {
						registrarErro('medir FPS', e);
						erro = textoDoErro(e);
					})
					.finally(() => (medindo = null));
			} catch (e) {
				medindo = null;
				throw e;
			}
			return estado();
		},
		apagarMedicao: async (id: string) => {
			guarda.gravar(guarda.ler().filter((m) => m.id !== id));
			return estado();
		},
	} satisfies Partial<Api>;
	return { op };
}
