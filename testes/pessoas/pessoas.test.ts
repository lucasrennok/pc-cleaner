import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { jaComecou } from '../electron.ts';

// Um grupo de pessoas inventadas usa o app na demonstração, cada uma do seu jeito, clicando e digitando ao acaso.
// Não substitui gente de verdade: acha botão quebrado, janela presa e texto que estoura a tela, mas não diz se o app agrada.
// Precisa de "npm run construir" antes. No Linux, rode com xvfb-run.
//   PESSOAS_ACOES=300      quantas ações cada pessoa faz
//   PESSOAS_SEMENTE=123    repete exatamente o mesmo sorteio
//   PESSOAS_SO=Teclado     só uma delas

const ACOES = Number(process.env.PESSOAS_ACOES ?? 60);
const SEMENTE = Number(process.env.PESSOAS_SEMENTE ?? 1);
const raiz = path.resolve(import.meta.dirname, '../..');
const electron = path.join(raiz, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');

interface Pessoa {
	nome: string;
	/** Abas onde ela passa mais tempo. Vazio: qualquer uma. */
	abas: string[];
	/** De 0 a 1: quanto troca de aba, confirma diálogos e digita. */
	inquieta: number;
	confirma: number;
	/** Espera entre as ações, em ms. */
	calma: number;
	cliqueDuplo?: boolean;
	soTeclado?: boolean;
	textos?: string[];
	janela?: [number, number];
	zoom?: number;
	claro?: boolean;
	/** Abre o app pela primeira vez: passa pelas boas-vindas e fica no modo simples. */
	nova?: boolean;
}
const ESTRANHOS = [
	'<img src=x onerror=alert(1)>',
	'"; DROP TABLE x; --',
	'𝕏'.repeat(300),
	'👩‍👩‍👧‍👦',
	'   ',
	'-1',
	'999999999',
	'\u202Eoãrra',
	'%00..\\..\\',
];
const PESSOAS: Pessoa[] = [
	{ nome: 'Leiga', abas: ['Painel', 'Limpeza', 'Programas', 'Configurações'], inquieta: 0.15, confirma: 0.3, calma: 150, nova: true },
	{
		nome: 'Gamer',
		abas: ['Otimização', 'Temperaturas', 'Dados do PC', 'Inicialização'],
		inquieta: 0.2,
		confirma: 0.8,
		calma: 20,
		cliqueDuplo: true,
	},
	{ nome: 'Viajante', abas: ['USB e pendrives', 'Navegadores', 'Ameaças', 'Vigia', 'Senhas'], inquieta: 0.15, confirma: 0.6, calma: 20 },
	{ nome: 'Desconfiada', abas: ['Segurança', 'Ameaças', 'Integridade', 'Firewall', 'Rede'], inquieta: 0.15, confirma: 0.1, calma: 40 },
	{ nome: 'Programador', abas: ['Extensões', 'Registro', 'Discos', 'Erros', 'Atualizações'], inquieta: 0.25, confirma: 0.9, calma: 10 },
	{ nome: 'Apressado', abas: [], inquieta: 0.6, confirma: 0.7, calma: 0, cliqueDuplo: true },
	{ nome: 'Teclado', abas: [], inquieta: 0.1, confirma: 0.5, calma: 0, soTeclado: true },
	{ nome: 'Baixa visão', abas: [], inquieta: 0.25, confirma: 0.5, calma: 30, janela: [900, 600], zoom: 1.25, claro: true },
	{
		nome: 'Bagunceira',
		abas: ['Senhas', 'Rede', 'Configurações', 'Ameaças', 'Programas'],
		inquieta: 0.2,
		confirma: 0.8,
		calma: 0,
		textos: ESTRANHOS,
	},
];

/** Sorteio que se repete com a mesma semente (mulberry32). */
function sorteio(semente: number) {
	let s = semente >>> 0;
	const r = () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return { chance: (p: number) => r() < p, um: <T>(l: readonly T[]) => l[Math.floor(r() * l.length)]! };
}

/** Mudam ou apagam algo no PC. Só podem ser chamadas de dentro de uma janela de confirmação. */
const PERIGOSAS = new Set([
	'limpar',
	'removerExtensoes',
	'desinstalar',
	'removerInicializacao',
	'limparRegistro',
	'apagarArquivos',
	'restaurarBackup',
	'excluirBackup',
	'excluirVencidos',
	'isolar',
	'fecharProgramas',
	'instalarComponentes',
	'atualizar',
	'iniciarEstresse',
	'cortarInternet',
	'excluirSenha',
	'esqueciSenhaMestra',
	'apagarCofreAntigo',
	'apagarImportado',
	'verPortas',
	'permitirUsb',
	'confirmarExcecao',
]);

interface Alvo {
	i: number;
	nome: string;
	tipo: string;
	dialogo: boolean;
	principal: boolean;
}
/** Tudo o que dá para usar agora. Com uma janela aberta, só o que está nela. Também confere o que não pode acontecer. */
const olhar = (w: Page) =>
	w.evaluate(() => {
		const visivel = (e: Element) => {
			const r = e.getBoundingClientRect();
			return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]');
		};
		const dialogo = [...document.querySelectorAll('dialog[open]')].at(-1);
		document.querySelectorAll('[data-pessoa]').forEach((e) => e.removeAttribute('data-pessoa'));
		const nomeDe = (e: Element) =>
			(e.getAttribute('aria-label') || (e as HTMLInputElement).labels?.[0]?.textContent || e.textContent || e.getAttribute('title') || '')
				.replace(/\s+/g, ' ')
				.trim();
		const alvos = [...(dialogo ?? document).querySelectorAll('button, input, select, textarea, summary')]
			.filter((e) => visivel(e) && !(e as HTMLButtonElement).disabled)
			.map((e, i) => {
				e.setAttribute('data-pessoa', String(i));
				return {
					i,
					nome: nomeDe(e).slice(0, 80),
					tipo: e.tagName === 'INPUT' ? (e as HTMLInputElement).type : e.tagName.toLowerCase(),
					dialogo: !!dialogo,
					principal: /principal|perigo/.test(e.className),
				};
			});
		const m = document.querySelector('main')!;
		return {
			alvos,
			quebrou: document.body.textContent.includes('Esta aba parou de funcionar'),
			semNome: alvos.filter((a) => !a.nome).map((a) => document.querySelector(`[data-pessoa="${a.i}"]`)!.outerHTML.slice(0, 160)),
			largo: [document.documentElement, m, ...(dialogo ? [dialogo] : [])]
				.filter((e) => e.scrollWidth > e.clientWidth + 1)
				.map((e) => {
					const fim = e.getBoundingClientRect().right + 1;
					// Dentro de uma tabela que rola sozinha pode passar, então mostra o que passa e não está em uma.
					const quem = [...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > fim && !x.closest('table'));
					return `${e.tagName} ${e.scrollWidth}>${e.clientWidth} ${quem
						.slice(0, 3)
						.map((x) => x.outerHTML.slice(0, 160))
						.join(' | ')}`;
				}),
			cru: /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date/.exec(m.innerText)?.[0] ?? '',
			aba: document.querySelector('nav [aria-current=page]')?.textContent ?? '',
			tela: document.body.innerHTML.replace(/ data-pessoa="\d+"/g, ''),
		};
	});

const resumo: string[] = [];
const abertos: { app: ElectronApplication; temp: string }[] = [];
after(async () => {
	for (const { app, temp } of abertos) {
		await app.close().catch(() => {});
		fs.rmSync(temp, { recursive: true, force: true });
	}
	console.log(resumo.join('\n'));
});

async function abrir(p?: Pessoa) {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-pessoas-'));
	if (!p?.nova) jaComecou(temp);
	const app = await _electron.launch({
		executablePath: electron,
		args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), raiz, '--demo'],
		env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp },
	});
	abertos.push({ app, temp });
	const w = await app.firstWindow();
	w.setDefaultTimeout(15_000);
	// Anota o que a tela pede, e quem escolhe arquivos é ninguém: a pessoa sempre desiste.
	await app.evaluate(({ ipcMain, dialog, shell, BrowserWindow }, o: Pick<Pessoa, 'janela' | 'zoom'>) => {
		type Tratador = (e: unknown, ...a: unknown[]) => Promise<unknown>;
		const m = (ipcMain as unknown as { _invokeHandlers: Map<string, Tratador> })._invokeHandlers;
		const g = globalThis as unknown as { chamadas: string[] };
		g.chamadas = [];
		const antes = m.get('api')!;
		m.set('api', (e, ...a) => (g.chamadas.push(String(a[0])), antes(e, ...a)));
		dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
		dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
		// Nenhuma pasta nem página abre de verdade no computador de quem roda o teste.
		shell.openPath = async () => '';
		shell.openExternal = async () => {};
		shell.showItemInFolder = () => {};
		const j = BrowserWindow.getAllWindows()[0]!;
		if (o.janela) j.setSize(o.janela[0], o.janela[1]);
		if (o.zoom) j.webContents.setZoomFactor(o.zoom);
	}, p ?? {});
	const chamadas = () => app.evaluate(() => (globalThis as unknown as { chamadas: string[] }).chamadas.splice(0));
	return { app, w, chamadas };
}

const CONSULTAS = /^(eventos|estado|versaoNova|destino|senhasNaTela|filaAtualizacao|historicoTermico|registrarErroDaTela)/;

for (const p of PESSOAS.filter((x) => !process.env.PESSOAS_SO || x.nome === process.env.PESSOAS_SO))
	test(`${p.nome} usa o app: ${ACOES} ações, semente ${SEMENTE}`, { timeout: 60_000 + ACOES * 4000 }, async () => {
		const s = sorteio(SEMENTE * 1000 + PESSOAS.indexOf(p));
		const { w, chamadas } = await abrir(p);
		const erros: string[] = [];
		w.on('pageerror', (e) => erros.push(String(e)));
		w.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
		await (p.nova ? w.getByText('Boas-vindas ao PC Cleaner') : w.locator('.codigo', { hasText: '-' })).waitFor();
		if (p.claro) await w.evaluate(() => (document.documentElement.dataset.tema = 'claro'));
		const diario: string[] = [];
		const vistas = new Set<string>();
		const usados = new Set<string>();
		const falhar = (motivo: string) => assert.fail(`${motivo}\nÚltimas ações:\n  ${diario.slice(-8).join('\n  ')}`);
		let repetidos = 0;

		for (let n = 0; n < ACOES; n++) {
			const v = await olhar(w);
			vistas.add(v.aba.trim());
			if (v.quebrou) falhar(`A aba ${v.aba} quebrou`);
			if (v.semNome.length) falhar(`Sem nome para leitor de tela em ${v.aba}: ${v.semNome[0]}`);
			if (v.largo.length) falhar(`Conteúdo mais largo que a janela em ${v.aba}: ${v.largo.join(', ')}`);
			if (v.cru) falhar(`Texto cru na tela em ${v.aba}: ${v.cru}`);
			if (erros.length) falhar(`Erro na tela: ${erros[0]}`);
			const emDialogo = v.alvos.some((a) => a.dialogo);

			if (!emDialogo && s.chance(p.inquieta)) {
				const nome = s.um(p.abas.length ? p.abas : ABAS);
				diario.push(`foi para ${nome}`);
				const item = w.getByRole('navigation', { name: 'Abas' }).getByRole('button', { name: nome, exact: true });
				if (await item.count()) await item.click();
				// Quem recolheu a parte do menu abre de novo.
				else {
					const tudo = w.getByRole('navigation', { name: 'Abas' }).getByRole('button', { name: 'Mostrar tudo', exact: true });
					if (await tudo.count()) await tudo.click();
					for (const t of ['Limpar', 'Desempenho', 'Proteger']) {
						const secao = w.getByRole('navigation', { name: 'Abas' }).getByRole('button', { name: t, exact: true });
						if ((await secao.count()) && (await secao.getAttribute('aria-expanded')) === 'false') await secao.click();
					}
				}
				await w.waitForTimeout(p.calma);
				continue;
			}
			const alvos = v.alvos.filter((a) => !/^Sair do app$/.test(a.nome));
			if (!alvos.length) falhar(`Nada para usar em ${v.aba}`);
			let alvo: Alvo = s.um(alvos);
			// Em uma confirmação, cada pessoa tem o seu jeito.
			if (emDialogo && s.chance(0.5)) {
				const quer = s.chance(p.confirma);
				alvo = alvos.find((a) => a.tipo === 'button' && a.principal === quer) ?? alvo;
			}
			const e = w.locator(`[data-pessoa="${alvo.i}"]`);
			diario.push(`${v.aba.trim()}: ${alvo.tipo} "${alvo.nome}"${alvo.dialogo ? ' (na janela)' : ''}`);
			usados.add(`${v.aba.trim()}|${alvo.nome}`);
			await chamadas();
			const duplo = p.cliqueDuplo === true && s.chance(0.3);
			// Escolher de novo o que já está escolhido, ou clicar duas vezes para abrir e fechar, não muda nada mesmo.
			const neutro = duplo || (await e.evaluate((x) => x.matches('[aria-current=page], [aria-pressed=true]')).catch(() => true));
			try {
				if (['text', 'search', 'password', 'textarea', 'number'].includes(alvo.tipo)) {
					const texto =
						alvo.tipo === 'number'
							? s.um(['5', '0', '-3', '99999', '7.5', ''])
							: s.um(p.textos ?? ['chrome', 'Conta nova', 'senha errada', '']);
					await e.fill(texto, { timeout: 3000 });
					if (s.chance(0.5)) await e.press('Enter', { timeout: 3000 });
				} else if (alvo.tipo === 'select') {
					const valores = await e.locator('option').evaluateAll((l) => l.map((o) => (o as HTMLOptionElement).value));
					await e.selectOption(s.um(valores), { timeout: 3000 });
				} else if (alvo.tipo === 'range') await e.press(s.um(['ArrowRight', 'ArrowLeft', 'End', 'Home']), { timeout: 3000 });
				else if (p.soTeclado) {
					await e.focus({ timeout: 3000 });
					await w.keyboard.press(alvo.tipo === 'checkbox' || alvo.tipo === 'radio' ? 'Space' : 'Enter');
				} else if (duplo) await e.dblclick({ timeout: 3000 });
				else await e.click({ timeout: 3000 });
			} catch (erro) {
				// A lista de notificações abre por cima, e um clique fora fecha ela. É o normal.
				if (await w.locator('.painel-avisos').count()) {
					await w.keyboard.press('Escape');
					continue;
				}
				const aindaEsta = (await e.count()) > 0 && (await e.isEnabled().catch(() => false));
				if (aindaEsta && /intercepts pointer events/.test(String(erro)))
					falhar(
						`Outra coisa cobre "${alvo.nome}": ${String(erro)
							.split('\n')
							.find((l) => l.includes('intercepts'))}`,
					);
				// Sumiu ou travou enquanto a pessoa mirava, como acontece com gente de verdade.
				continue;
			}
			await w.waitForTimeout(p.calma + 30);
			const feitas = await chamadas();
			const perigosa = feitas.find((c) => PERIGOSAS.has(c));
			if (perigosa && !alvo.dialogo) falhar(`"${alvo.nome}" chamou ${perigosa} sem pedir confirmação`);
			// Botão que não chama nada nem muda a tela parece quebrado. Uma vez pode ser coincidência.
			if (alvo.tipo === 'button' && !neutro && !feitas.some((c) => !CONSULTAS.test(c))) {
				const depois = await olhar(w);
				if (depois.tela === v.tela && depois.aba === v.aba) {
					await w.waitForTimeout(300);
					const fim = await olhar(w);
					if (fim.tela === v.tela) {
						repetidos++;
						resumo.push(`  sem efeito visível: ${diario.at(-1)}`);
					}
				}
			}
		}
		// Nenhuma janela prende a pessoa: Esc fecha, por mais que haja uma sobre a outra.
		for (let n = 0; n < 5 && (await w.locator('dialog[open]').count()); n++) await w.keyboard.press('Escape');
		assert.equal(await w.locator('dialog[open]').count(), 0, 'uma janela não fechou com Esc');
		// Tudo o que ela começou termina.
		await w.waitForFunction(() => !document.querySelector('.faixa .gira'), undefined, { timeout: 30_000 });
		assert.deepEqual(erros, []);
		resumo.push(`${p.nome}: ${ACOES} ações, ${vistas.size} abas, ${usados.size} coisas diferentes usadas, ${repetidos} sem efeito visível`);
	});

const ABAS = [
	'Painel',
	'Limpeza',
	'Programas',
	'Inicialização',
	'Extensões',
	'Discos',
	'Registro',
	'Otimização',
	'Temperaturas',
	'Dados do PC',
	'Senhas',
	'Segurança',
	'Ameaças',
	'Navegadores',
	'USB e pendrives',
	'Integridade',
	'Firewall',
	'Rede',
	'Atualizações',
	'Vigia',
	'Backups',
	'Configurações',
	'Erros',
];
