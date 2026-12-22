import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';

// Abre o app de verdade na demonstração, com dados inventados, e usa como uma pessoa usaria.
// Precisa de "npm run construir" antes. No Linux, rode com xvfb-run.

const raiz = path.resolve(import.meta.dirname, '../..');
const electron = path.join(raiz, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-telas-'));
let app: ElectronApplication;
let w: Page;
const erros: string[] = [];

before(async () => {
	app = await _electron.launch({
		executablePath: electron,
		args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), raiz, '--demo', '--versao-nova'],
		env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp },
	});
	w = await app.firstWindow();
	w.setDefaultTimeout(20_000);
	w.on('pageerror', (e) => erros.push(String(e)));
	w.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
});
after(async () => {
	await app.close();
	fs.rmSync(temp, { recursive: true, force: true });
});

const botao = (nome: string) => w.getByRole('button', { name: nome, exact: true });
const aba = (nome: string) => w.getByRole('navigation', { name: 'Abas' }).getByRole('button', { name: nome, exact: true }).click();
let codigo = '';

test('na primeira abertura, só aceita a senha mestra depois de anotada', async () => {
	const lugar = w.locator('.codigo', { hasText: '-' });
	await lugar.waitFor();
	codigo = (await lugar.innerText()).trim();
	assert.match(codigo, /^\w{5}(-\w{5}){4}$/);
	await botao('Já anotei').click();
	await w.locator('.codigo-final').fill('ZZZZZ');
	await botao('Criar senha mestra').click();
	await w.getByText('não bate').waitFor();
	await w.locator('.codigo-final').fill(codigo.slice(-5).toLowerCase());
	await botao('Criar senha mestra').click();
	await w.locator('dialog').waitFor({ state: 'detached' });
});

test('todas as abas abrem e analisam sem quebrar', async () => {
	const nomes = await w.getByRole('navigation', { name: 'Abas' }).getByRole('button').allInnerTexts();
	assert.ok(nomes.length >= 18);
	for (const nome of nomes.map((n) => n.trim()).filter((n) => !n.startsWith('Versão') && n !== 'Sair do app')) {
		await aba(nome);
		const analisar = w.getByRole('button', { name: /^Analisar/ });
		if (await analisar.count()) {
			await analisar.first().click();
			await w.waitForTimeout(500);
		}
		assert.equal(await w.getByText('Esta aba parou de funcionar').count(), 0, nome);
	}
});

test('nada é apagado sem confirmar', async () => {
	await aba('Limpeza');
	await w
		.getByRole('checkbox', { name: /^Marcar tudo/ })
		.first()
		.check();
	await botao('Limpar').click();
	await w.locator('dialog').getByText('Tudo vai para um backup').waitFor();
	await botao('Cancelar').click();
	assert.equal(await w.locator('.faixa.certo').count(), 0);
});

test('senhas: guarda, tranca e só abre com a senha mestra', async () => {
	await aba('Senhas');
	await botao('Nova conta').click();
	await w.getByLabel('Nome').fill('<img src=x onerror=alert(1)>');
	await botao('Gerar').click();
	await botao('Salvar conta').click();
	await w.getByText('<img src=x onerror=alert(1)>').first().waitFor();
	assert.equal(await w.locator('main img').count(), 0);
	await botao('Trancar').click();
	await w.getByLabel('Senha mestra').fill('errada');
	await botao('Abrir').click();
	await w.getByText('Senha mestra errada').waitFor();
	await w.getByLabel('Senha mestra').fill(codigo);
	await botao('Abrir').click();
	await botao('Nova conta').waitFor();
});

test('temperaturas: aplica, avisa quem disputa e para tudo', async () => {
	await aba('Temperaturas');
	await w.getByText('Aberto agora e também manda na ventoinha: Control Center').waitFor();
	await w.getByLabel('Sempre no máximo').check();
	await botao('Aplicar').click();
	await botao('Parar tudo').click();
	await w.getByText('Tudo voltou ao automático').waitFor();
});

test('notificações: contam as novas, levam ao lugar e só somem quando a pessoa apaga', async () => {
	const sino = w.getByRole('button', { name: /^Notificações/ });
	const painel = w.getByRole('dialog', { name: 'Notificações' });
	assert.match(await sino.innerText(), /3/);
	await sino.click();
	await painel.getByRole('button', { name: /^Controle remoto: AnyDesk/ }).click();
	await w.getByRole('heading', { name: 'Segurança', exact: true }).waitFor();
	await w.locator('.apontado', { hasText: 'AnyDesk' }).waitFor();
	assert.match(await sino.innerText(), /2/);
	await sino.click();
	await painel.getByRole('button', { name: 'Lidas', exact: true }).click();
	assert.equal(await painel.getByRole('listitem').count(), 2);
	await painel.getByRole('button', { name: /^Apagar notificação: Controle remoto/ }).click();
	await painel.getByText('Controle remoto: AnyDesk').waitFor({ state: 'detached' });
	await w.keyboard.press('Escape');
	await painel.waitFor({ state: 'detached' });
});

test('toda tabela ordena pelo cabeçalho, nos dois sentidos', async () => {
	await aba('Programas');
	const nomes = () => w.locator('tbody tr td:nth-child(2) strong').allInnerTexts();
	await w.getByRole('columnheader', { name: 'Programa' }).getByRole('button').click();
	const crescente = await nomes();
	assert.deepEqual(
		crescente,
		[...crescente].sort((a, b) => a.localeCompare(b, 'pt-BR')),
	);
	await w.getByRole('columnheader', { name: 'Programa' }).getByRole('button').click();
	assert.deepEqual(await nomes(), [...crescente].reverse());
	for (const nome of ['Programas', 'Inicialização', 'Extensões', 'Registro', 'Otimização', 'Segurança', 'Firewall', 'Rede']) {
		await aba(nome);
		const semBotao = await w
			.locator('thead th')
			.evaluateAll((l) => l.filter((h) => h.textContent && !h.querySelector('button, input, .so-leitor')).map((h) => h.textContent));
		assert.deepEqual(semBotao, [], nome);
	}
});

test('atualizações andam em segundo plano sem travar as outras abas, e dá para pular', async () => {
	await aba('Atualizações');
	await botao('Marcar as importantes').click();
	await w.getByRole('checkbox', { name: 'Editor de Vídeo Pro' }).check();
	await w.getByRole('button', { name: 'Atualizar', exact: true }).click();
	await w.locator('dialog').getByRole('button', { name: 'Atualizar', exact: true }).click();
	await w.getByText('Atualizando, 0 de 2 prontos').waitFor();
	await aba('Inicialização');
	assert.equal(await botao('Desativar').first().isEnabled(), true);
	await aba('Atualizações');
	await botao('Pular').click();
	await botao('Parar este e seguir').click();
	await w.getByText('Atualizando, 1 de 2 prontos').waitFor();
});

test('ameaças: falso positivo sai da lista e dá para voltar atrás', async () => {
	await aba('Ameaças');
	await w.getByRole('checkbox', { name: 'instalador-jogo.exe' }).check();
	await botao('É falso positivo').click();
	await botao('Marcar como falso positivo').click();
	await w.getByRole('heading', { name: 'Marcados como falso positivo' }).waitFor();
	await botao('Voltar a avisar').click();
	await w.getByRole('heading', { name: 'Marcados como falso positivo' }).waitFor({ state: 'detached' });
});

test('mostra que há versão nova', async () => {
	await w.getByRole('button', { name: /^Versão 9\.9\.9/ }).waitFor();
});

test('a tela não alcança o Node, não chama o que não deve e não navega para fora', async () => {
	const r = await w.evaluate(async () => {
		const g = globalThis as unknown as {
			require?: unknown;
			process?: unknown;
			ponte: { chamar(m: string, ...a: unknown[]): Promise<{ ok: boolean; erro?: string }> };
		};
		const tentar = async (m: string, ...a: unknown[]) =>
			g.ponte.chamar(m, ...a).then(
				(x) => (x.ok ? 'passou' : x.erro),
				(e: Error) => e.message,
			);
		return {
			node: [typeof g.require, typeof g.process],
			estranhos: [
				await tentar('constructor'),
				await tentar('__proto__'),
				await tentar('naoExiste'),
				await tentar('abrirSiteOficial', 'javascript:alert(1)'),
			],
			fora: await fetch('https://example.com').then(
				() => 'passou',
				() => 'barrado',
			),
		};
	});
	assert.deepEqual(r.node, ['undefined', 'undefined']);
	assert.ok(
		r.estranhos.slice(0, 3).every((e) => /desconhecida/.test(String(e))),
		JSON.stringify(r.estranhos),
	);
	assert.equal(r.fora, 'barrado');
	const antes = w.url();
	await w.evaluate(() => void (location.href = 'https://example.com'));
	await w.waitForTimeout(300);
	assert.equal(w.url(), antes);
});

test('nenhum erro apareceu na tela', () => {
	// A barreira contra endereços de fora escreve um aviso, que é o esperado.
	assert.deepEqual(
		erros.filter((e) => !/Content Security Policy|example\.com/.test(e)),
		[],
	);
});
