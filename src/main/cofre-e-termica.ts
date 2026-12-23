import { clipboard, dialog, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
	AjusteTermico,
	AlvoEstresse,
	Api,
	Config,
	NovoEvento,
	OpcoesSenha,
	PeriodoTermico,
	ResultadoCopia,
	SenhaNova,
} from '../compartilhado/tipos.ts';
import { diaDe } from '../compartilhado/formato.ts';
import { pastas } from './caminhos.ts';
import { criarCofre, gerarSenha } from './cofre.ts';
import { enviarTexto } from './conversa.ts';
import { criarCopiaAutomatica } from './copia-automatica.ts';
import { lerAte } from './guardar.ts';
import { lerContas } from './importar-senhas.ts';
import { Esperado, registrarErro } from './log.ts';
import { criarTermica, type FerramentasTermicas } from './termica.ts';
import { conferirEmail, emailsVigiados, esquecerEmail, vezesVazada, type Buscar } from './vazamentos.ts';

// As senhas e o controle do hardware andam juntos: a mesma senha mestra abre os dois.

export interface ContextoProtegido {
	config(): Config;
	janela(): BrowserWindow | null;
	notificar(titulo: string, texto: string): void;
	anotar(e: NovoEvento): void;
	hardware: Pick<FerramentasTermicas, 'administrador' | 'abrirSensores' | 'limitarProcessador' | 'carregar' | 'disputam'>;
	/** Copia sem deixar no histórico do Windows. */
	copiarEscondido: boolean;
	/** A demonstração troca a internet por respostas inventadas. */
	buscar?: Buscar;
}

const LIMPAR_EM = 30_000;

export function criarProtegidos(ctx: ContextoProtegido) {
	/** A aba Senhas está na tela. Fora dela não há nada para esconder, mesmo com o cofre aberto. */
	let naAba = false;
	let criando = false;
	/** Com senhas na tela, a janela some de capturas, gravações e transmissões. */
	const ajustarCaptura = () => ctx.janela()?.setContentProtection(criando || (naAba && cofre.estado().aberto));
	const cofre = criarCofre(
		() => ctx.config().minutosTrancar,
		undefined,
		undefined,
		() => ajustarCaptura(),
		// Depois, para salvar uma senha nunca esperar por um pendrive lento.
		() => setImmediate(() => copias.conferir()),
	);
	const copias = criarCopiaAutomatica({
		arquivo: cofre.arquivo,
		escolherPasta: async () => {
			const opcoes = {
				title: 'Escolher onde guardar a cópia das senhas',
				properties: ['openDirectory' as const, 'createDirectory' as const],
			};
			const j = ctx.janela();
			const { filePaths } = j ? await dialog.showOpenDialog(j, opcoes) : await dialog.showOpenDialog(opcoes);
			return filePaths[0] ?? null;
		},
		anotar: ctx.anotar,
	});
	const termica = criarTermica({ ...ctx.hardware, exigirSenha: cofre.exigir, notificar: ctx.notificar, anotar: ctx.anotar });
	let limpar: NodeJS.Timeout | null = null;
	let copiada = '';
	let importado: { arquivo: string; ino: bigint } | null = null;
	const vezes = (senha: string) => vezesVazada(senha, ctx.buscar);

	async function limparCopia() {
		if (limpar) clearTimeout(limpar);
		limpar = null;
		// Se a pessoa já copiou outra coisa, não mexe.
		if (copiada && (await clipboard.readText()) === copiada) clipboard.clear();
		copiada = '';
	}
	async function copiar(texto: string) {
		if (ctx.copiarEscondido) await enviarTexto('copiar', texto);
		else await clipboard.writeText(texto);
		if (limpar) clearTimeout(limpar);
		copiada = texto;
		limpar = setTimeout(() => void limparCopia(), LIMPAR_EM);
	}

	/** O caminho fica aqui: a tela nunca escolhe qual arquivo ler. */
	let copia: string | null = null;
	async function juntar(senha: string | null): Promise<ResultadoCopia> {
		const r = await cofre.juntarCopia(copia!, senha);
		if (!r) return { situacao: 'senha', arquivo: copia! };
		const arquivo = copia!;
		copia = null;
		return { situacao: 'junta', arquivo, ...r };
	}

	const op = {
		estadoCofre: async () => {
			// Também é por aqui que o tempo sem uso tranca e libera a captura.
			return cofre.estado();
		},
		criarSenhaMestra: async () => {
			const codigo = cofre.criar();
			criando = true;
			ajustarCaptura();
			return codigo;
		},
		/** A tela diz se há senhas, ou o código da primeira vez, à vista. */
		senhasNaTela: async (oque: 'aba' | 'codigo', sim: boolean) => {
			if (oque === 'aba') naAba = sim === true;
			else criando = sim === true;
			ajustarCaptura();
		},
		confirmarSenhaMestra: async (final: string) => {
			const e = await cofre.confirmar(String(final));
			ajustarCaptura();
			return e;
		},
		abrirCofre: async (senha: string) => {
			const e = await cofre.abrir(String(senha));
			ajustarCaptura();
			return e;
		},
		trancarCofre: async () => {
			cofre.trancar();
			return cofre.estado();
		},
		trocarSenhaMestra: async (nova: string, repetida: string) => {
			const antes = copias.dono();
			const e = await cofre.trocar(String(nova), String(repetida));
			copias.trocouSenha(antes);
			return e;
		},
		copiaAutomatica: async () => copias.estado(),
		ligarCopiaAutomatica: async () => {
			cofre.exigir();
			return copias.escolher();
		},
		desligarCopiaAutomatica: async () => {
			cofre.exigir();
			return copias.parar();
		},
		esqueciSenhaMestra: async (confirmacao: string, guardar: boolean) => {
			// O botão some sem administrador, mas quem decide é aqui.
			if (!ctx.hardware.administrador) throw new Esperado('Começar de novo precisa do app aberto como administrador');
			if (String(confirmacao).trim().toUpperCase() !== 'APAGAR') throw new Esperado('Digite APAGAR para confirmar');
			const e = cofre.esquecer(guardar !== false);
			ctx.anotar({
				tipo: 'app',
				gravidade: 'atencao',
				aba: 'senhas',
				titulo: 'O gerenciador de senhas foi zerado',
				detalhe:
					guardar !== false
						? 'O cofre antigo continua trancado por 30 dias, na aba Senhas, para o caso de você lembrar a senha.'
						: 'O cofre antigo foi apagado de vez.',
			});
			return e;
		},
		recuperarCofreAntigo: async (id: string, senha: string) => {
			const r = await cofre.juntarCopia(cofre.arquivoAntigo(String(id)), String(senha));
			// As contas já estão no cofre de agora, então o antigo não serve para mais nada.
			if (r) cofre.apagarAntigo(String(id));
			return r?.importadas ?? 0;
		},
		apagarCofreAntigo: async (id: string) => {
			cofre.exigir();
			return cofre.apagarAntigo(String(id));
		},
		senhas: async () => cofre.listar(),
		verSenha: async (id: string) => cofre.ver(String(id)),
		copiarSenha: async (id: string) => copiar(cofre.ver(String(id))),
		salvarSenha: async (s: SenhaNova) => cofre.salvar(s),
		excluirSenha: async (id: string) => cofre.excluir(String(id)),
		verCodigos: async (id: string) => cofre.codigos(String(id)),
		salvarCodigos: async (id: string, texto: string) => cofre.salvarCodigos(String(id), String(texto)),
		riscarCodigo: async (id: string, posicao: number, usado: boolean) => cofre.riscarCodigo(String(id), Number(posicao), usado === true),
		copiarCodigo: async (id: string, posicao: number) => {
			const c = cofre.codigos(String(id))[Number(posicao)];
			if (!c) throw new Esperado('Esse código não está mais aqui');
			await copiar(c.codigo);
		},
		gerarSenha: async (o: OpcoesSenha) => gerarSenha(o),
		salvarCopiaCofre: async () => {
			cofre.exigir();
			const opcoes = {
				title: 'Salvar cópia das senhas',
				defaultPath: path.join(pastas.documentos, `senhas-${diaDe(new Date())}.cofre`),
				filters: [{ name: 'Senhas do PC Cleaner', extensions: ['cofre'] }],
			};
			const j = ctx.janela();
			const { filePath } = j ? await dialog.showSaveDialog(j, opcoes) : await dialog.showSaveDialog(opcoes);
			if (!filePath) return null;
			cofre.salvarCopia(filePath);
			return filePath;
		},
		usarCopiaCofre: async () => {
			const opcoes = {
				title: 'Abrir cópia das senhas',
				properties: ['openFile' as const],
				filters: [{ name: 'Senhas do PC Cleaner', extensions: ['cofre'] }],
			};
			const j = ctx.janela();
			const { filePaths } = j ? await dialog.showOpenDialog(j, opcoes) : await dialog.showOpenDialog(opcoes);
			const arquivo = filePaths[0];
			if (!arquivo) return null;
			if (cofre.estado().novo) return { situacao: 'adotada' as const, estado: cofre.adotarCopia(arquivo) };
			copia = arquivo;
			return juntar(null);
		},
		juntarCopiaCofre: async (senha: string) => {
			if (!copia) throw new Esperado('Escolha o arquivo de novo');
			return juntar(String(senha));
		},
		importarSenhas: async () => {
			cofre.exigir();
			const opcoes = {
				title: 'Escolher o arquivo de senhas do navegador',
				properties: ['openFile' as const],
				filters: [{ name: 'Senhas exportadas', extensions: ['csv'] }],
			};
			const j = ctx.janela();
			const { filePaths } = j ? await dialog.showOpenDialog(j, opcoes) : await dialog.showOpenDialog(opcoes);
			const arquivo = filePaths[0];
			if (!arquivo) return null;
			const { contas, invalidas } = lerContas(lerAte(arquivo, 20 * 1024 * 1024));
			const r = cofre.importar(contas);
			importado = { arquivo, ino: fs.lstatSync(arquivo, { bigint: true }).ino };
			return { arquivo, invalidas, ...r };
		},
		apagarImportado: async () => {
			if (!importado) throw new Esperado('Não há arquivo importado para apagar');
			// Escreve por cima antes de apagar. Em SSD não é garantia, mas não custa.
			const d = fs.openSync(importado.arquivo, 'r+');
			try {
				// Tem de ser o mesmo arquivo. Um atalho posto no lugar levaria a apagar outro.
				if (fs.fstatSync(d, { bigint: true }).ino !== importado.ino)
					throw new Esperado('O arquivo mudou desde a importação. Apague pelo Explorador.');
				fs.writeSync(d, Buffer.alloc(fs.fstatSync(d).size));
				fs.fsyncSync(d);
			} finally {
				fs.closeSync(d);
			}
			fs.rmSync(importado.arquivo);
			importado = null;
		},
		conferirSenhas: async () => (await cofre.conferirVazadas(vezes)).length,
		conferirSenhaSolta: async (senha: string) => {
			if (!senha) throw new Esperado('Digite a senha');
			return vezes(String(senha));
		},
		emailsVigiados: async () => emailsVigiados(),
		conferirEmail: async (email: string) => (await conferirEmail(email, ctx.buscar)).item,
		esquecerEmail: async (email: string) => esquecerEmail(String(email)),
		estadoTermico: async () => termica.olhar(),
		historicoTermico: async (p: PeriodoTermico) => termica.historico(p),
		ajustarTermica: (a: AjusteTermico) => termica.ajustar(a),
		pararTermica: () => termica.parar(),
		testarVentoinha: () => termica.testarVentoinha(),
		iniciarEstresse: async (alvo: AlvoEstresse, minutos: number, corte: number) => termica.iniciarEstresse(alvo, minutos, corte),
		pararEstresse: async () => termica.pararEstresse(),
	} satisfies Partial<Api>;

	return {
		op,
		termica,
		trancar: cofre.trancar,
		/** O pendrive pode ter voltado. */
		conferirCopia: () => copias.conferir(),
		/** Para a vigia: e-mails sempre, e senhas só se a pessoa já deixou aberto. Devolve só o que é novo. */
		async procurarVazamentos() {
			const achados: { titulo: string; detalhe: string; alvo: string }[] = [];
			for (const { email } of emailsVigiados())
				for (const v of (await conferirEmail(email, ctx.buscar)).novos)
					achados.push({
						titulo: `Seu e-mail apareceu em um vazamento: ${v.onde}`,
						detalhe: `${email}. Vazou: ${v.dados.join(', ') || 'não informado'}.${v.senha ? ' Troque a senha desse site.' : ''}`,
						alvo: v.onde,
					});
			if (cofre.estado().aberto) {
				const antes = new Set(
					cofre
						.listar(false)
						.filter((s) => s.vazada)
						.map((s) => s.nome),
				);
				for (const nome of (await cofre.conferirVazadas(vezes, false)).filter((n) => !antes.has(n)))
					achados.push({ titulo: `A senha de ${nome} já vazou`, detalhe: 'Troque por uma nova, gerada pelo app.', alvo: nome });
			}
			return achados;
		},
		/** Hardware ou teste em uso: o app precisa continuar aberto. */
		ocupado: () => {
			const e = termica.estado();
			return e.valendo || e.estresse !== null;
		},
		async encerrar() {
			await limparCopia();
			cofre.trancar();
			await termica.encerrar().catch((erro) => registrarErro('devolver o hardware ao normal', erro));
		},
	};
}
