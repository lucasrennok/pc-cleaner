import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { nomesDasAbas } from '../electron.ts';

// Quem abre o app pela primeira vez: boas-vindas, modo simples, próximas ações e busca. Depois, as partes novas da 0.8.
// Precisa de "npm run construir" antes. No Linux, rode com xvfb-run.

const raiz = path.resolve(import.meta.dirname, '../..');
const electron = path.join(raiz, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-novidades-'));
let app: ElectronApplication;
let w: Page;
const erros: string[] = [];

before(async () => {
	app = await _electron.launch({
		executablePath: electron,
		args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), raiz, '--demo'],
		env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp },
	});
	w = await app.firstWindow();
	w.setDefaultTimeout(20_000);
	w.on('pageerror', (e) => erros.push(String(e)));
});
after(async () => {
	await app.close();
	fs.rmSync(temp, { recursive: true, force: true });
});
const botao = (nome: string | RegExp) => w.getByRole('button', { name: nome, ...(typeof nome === 'string' ? { exact: true } : {}) });
const menu = () => w.getByRole('navigation', { name: 'Abas' });
const aba = (nome: string) => menu().getByRole('button', { name: nome, exact: true }).click();
const foto = async (nome: string) => {
	if (process.env.FOTOS) await w.screenshot({ path: path.join(process.env.FOTOS, `n-${nome}.png`) });
};

test('primeira abertura: três passos, do modo até a primeira análise', async () => {
	await w.getByText('Passo 1 de 3').waitFor();
	await foto('1-boas-vindas');
	assert.equal(await w.getByRole('radio', { name: /Simples/ }).isChecked(), true);
	await botao('Continuar').click();
	await w.getByText('Passo 2 de 3').waitFor();
	const lugar = w.locator('.codigo', { hasText: '-' });
	await lugar.waitFor();
	const codigo = (await lugar.innerText()).trim();
	await botao('Já anotei').click();
	await w.locator('.codigo-final').fill(codigo.slice(-5));
	await botao('Criar senha mestra').click();
	await w.getByText('Passo 3 de 3').waitFor();
	await w.locator('dialog').getByRole('button', { name: 'Analisar agora' }).click();
	await w.locator('dialog').waitFor({ state: 'detached' });
	await w.getByText('Algo tentou se esconder das Ameaças').waitFor();
	await foto('2-painel');
});

test('modo simples: poucas abas, e as outras continuam ao alcance', async () => {
	assert.deepEqual(await nomesDasAbas(w), ['Painel', 'Limpeza', 'Programas', 'Senhas', 'Segurança', 'Ameaças', 'Backups', 'Configurações']);
	assert.equal(await w.locator('.proximas li').count(), 3);
	await w.keyboard.press('Control+k');
	const busca = w.getByRole('combobox');
	await busca.fill('meu pen drive');
	await foto('3-busca');
	await w.keyboard.press('Enter');
	await w.getByRole('heading', { name: 'USB e pendrives', exact: true }).waitFor();
	assert.ok((await nomesDasAbas(w)).includes('USB e pendrives'), 'a aba aberta aparece no menu');
	await aba('Painel');
	assert.ok(!(await nomesDasAbas(w)).includes('USB e pendrives'));
});

test('busca: acha pelo problema, com erro de acento, e o Esc fecha', async () => {
	for (const [digitado, esperada] of [
		['pc lento', 'Limpeza'],
		['virus', 'Ameaças'],
		['INTERNET lenta', 'Rede'],
		['esquentando', 'Temperaturas'],
		['desfazer', 'Backups'],
		['backup codes', 'Senhas'],
		['opera', 'Navegadores'],
	] as const) {
		await w.keyboard.press('Control+k');
		await w.getByRole('combobox').fill(digitado);
		assert.match(await w.getByRole('option').first().innerText(), new RegExp(`^${esperada}`), digitado);
		await w.keyboard.press('Escape');
		await w.locator('dialog').waitFor({ state: 'detached' });
	}
	await w.keyboard.press('Control+k');
	await w.getByRole('combobox').fill('xyzxyz');
	await w.getByText('Não achei nada com isso').waitFor();
	await w.keyboard.press('Enter');
	await w.keyboard.press('Escape');
});

test('mostrar tudo: todas as abas, e cada uma explica o que é', async () => {
	await botao('Mostrar tudo').click();
	await botao('Modo simples').waitFor();
	const nomes = await nomesDasAbas(w);
	assert.ok(nomes.length >= 22, String(nomes.length));
	for (const nome of nomes) {
		await aba(nome);
		await botao(/O que é isso\?/).click();
		await w.getByText('Tem risco?').waitFor();
	}
	await foto('4-explicacao');
});

test('falso positivo que apareceu sozinho: não vale, e a pessoa decide', async () => {
	await aba('Ameaças');
	await botao(/^Analisar/).click();
	await w.getByText('Tentaram entrar na lista de falsos positivos').waitFor();
	await w.getByText('svchost32.exe', { exact: true }).waitFor();
	await w.getByText('Há um programa com esse nome em execução agora.').waitFor();
	await foto('5-intruso');
	// Aceitar o que apareceu sozinho pede confirmação.
	await botao('Fui eu').click();
	await w.locator('dialog').getByRole('button', { name: 'Cancelar' }).click();
	await botao('Não é meu, tirar').click();
	await w.getByText('svchost32.exe', { exact: true }).waitFor({ state: 'detached' });
});

test('USB: pendrive travado só abre depois de confirmar, e dá para dar nome', async () => {
	await aba('USB e pendrives');
	await botao(/^Analisar/).click();
	await w.getByText('Pendrive de Exemplo 32 GB', { exact: true }).first().waitFor();
	await foto('6-usb');
	await botao('Desbloquear').click();
	await w.locator('dialog').getByText('Foi você que ligou').waitFor();
	await w.locator('dialog').getByRole('button', { name: 'Desbloquear e confiar' }).click();
	await w.getByText('Travado', { exact: true }).waitFor({ state: 'detached' });
	await botao('Dar um nome a Pendrive de Exemplo 32 GB').click();
	await w.getByLabel('Como você chama este aparelho').fill('Pendrive da faculdade');
	await botao('Salvar').click();
	await w.getByText('Pendrive da faculdade', { exact: true }).first().waitFor();
	assert.equal(await w.getByText('Suspeito', { exact: true }).count(), 1);
});

test('navegadores: a estranha vem primeiro, e o app ensina a tirar', async () => {
	await aba('Navegadores');
	const analisar = botao(/^Analisar/);
	await analisar.click();
	await w.getByText('Cupons Grátis Turbo').waitFor();
	assert.match(await w.locator('main .linha').first().innerText(), /Cupons Grátis Turbo\s+Estranha/);
	await foto('7-navegadores');
	await botao('Como tirar').first().click();
	await w.locator('dialog').getByText('opera://extensions').waitFor();
	await botao('Entendi').click();
});

test('códigos de recuperação: guarda, risca e continua riscado depois de editar', async () => {
	await w.evaluate(() =>
		(globalThis as unknown as { ponte: { chamar(m: string, ...a: unknown[]): Promise<unknown> } }).ponte.chamar('salvarSenha', {
			nome: 'E-mail',
			usuario: 'ana@exemplo.com',
			site: '',
			notas: '',
			senha: 'uma-senha-qualquer-77',
		}),
	);
	await aba('Senhas');
	await botao('Códigos de recuperação').click();
	await botao('Guardar códigos').click();
	await w.getByLabel('De qual conta').selectOption({ index: 1 });
	await w.getByLabel(/Cole os códigos/).fill('1. 1234 5678\n2. 8765 4321\n\n- abcd-efgh');
	await botao('Salvar códigos').click();
	await w.getByText('3 livres').waitFor();
	assert.equal(await w.getByText('1234 5678').count(), 0, 'só aparecem quando a pessoa pede');
	await botao('Mostrar códigos').click();
	await w.getByLabel('Já usei o código 1').click();
	await w.getByText('2 livres').waitFor();
	await foto('8-codigos');
	await botao('Editar códigos de E-mail').click();
	const caixa = w.getByLabel(/Cole os códigos/);
	assert.equal(await caixa.inputValue(), '1234 5678\n8765 4321\nabcd-efgh');
	await caixa.fill(`${await caixa.inputValue()}\nnovo-1111`);
	await botao('Salvar códigos').click();
	await w.getByText('3 livres').waitFor();
});

/** Contraste entre duas cores, como o WCAG calcula. */
const contraste = (a: number[], b: number[]) => {
	const luz = (c: number[]) => {
		const [r, g, z] = c.slice(0, 3).map((v) => {
			const x = v / 255;
			return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * z!;
	};
	const [x, y] = [luz(a), luz(b)];
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
test('temas e cores: todo texto continua legível em qualquer combinação', async () => {
	await aba('Configurações');
	const ruins: string[] = [];
	for (const tema of ['escuro', 'claro', 'contraste'])
		for (const cor of ['verde', 'azul', 'roxo', 'rosa', 'laranja']) {
			await w.locator('label.campo', { hasText: 'Cores do app' }).locator('select').selectOption(tema);
			await w.getByRole('radio', { name: cor, exact: true }).click();
			await w.waitForFunction(([t, c]) => document.documentElement.dataset.tema === t && document.documentElement.dataset.destaque === c, [
				tema,
				cor,
			] as const);
			const cores = await w.evaluate(() => {
				const e = document.createElement('i');
				document.body.append(e);
				const tela = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
				const ler = (nome: string) => {
					e.style.color = `var(--${nome})`;
					tela.fillStyle = getComputedStyle(e).color;
					tela.fillRect(0, 0, 1, 1);
					return [...tela.getImageData(0, 0, 1, 1).data];
				};
				const r = Object.fromEntries(
					['fundo', 'lateral', 'painel', 'texto', 'fraco', 'destaque', 'sobre-destaque', 'destaque-suave', 'atencao', 'perigo'].map((n) => [
						n,
						ler(n),
					]),
				);
				e.remove();
				return r;
			});
			for (const [frente, fundo] of [
				['texto', 'fundo'],
				['texto', 'painel'],
				['texto', 'destaque-suave'],
				['fraco', 'fundo'],
				['fraco', 'painel'],
				['fraco', 'lateral'],
				['sobre-destaque', 'destaque'],
				['destaque', 'fundo'],
				['atencao', 'fundo'],
				['perigo', 'fundo'],
				['perigo', 'painel'],
			] as const) {
				const c = contraste(cores[frente]!, cores[fundo]!);
				if (c < 4.5) ruins.push(`${tema}, ${cor}: ${frente} em ${fundo} = ${c.toFixed(2)}`);
			}
			if (cor === 'azul') await foto(`9-${tema}`);
		}
	assert.deepEqual(ruins, []);
});

test('nenhum erro apareceu na tela', () => assert.deepEqual(erros, []));
