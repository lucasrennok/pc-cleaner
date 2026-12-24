import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { jaComecou } from '../electron.ts';

// O que as pessoas mais vêm fazer, do começo ao fim, contando os cliques. Se uma mudança esconder uma função ou puser
// passos a mais, o teste avisa. Precisa de "npm run construir" antes. No Linux, rode com xvfb-run.

const raiz = path.resolve(import.meta.dirname, '../..');
const electron = path.join(raiz, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-cleaner-tarefas-'));
let app: ElectronApplication;
let w: Page;
let cliques = 0;
const tabela: string[] = [];

before(async () => {
	jaComecou(temp);
	app = await _electron.launch({
		executablePath: electron,
		args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), raiz, '--demo'],
		env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp },
	});
	w = await app.firstWindow();
	w.setDefaultTimeout(15_000);
	await w.getByRole('button', { name: 'Fazer depois' }).click();
});
after(async () => {
	await app.close();
	fs.rmSync(temp, { recursive: true, force: true });
	console.log(tabela.join('\n'));
});

const clicar = async (nome: string | RegExp, onde: Page | ReturnType<Page['locator']> = w) => {
	cliques++;
	await onde
		.getByRole('button', { name: nome, ...(typeof nome === 'string' ? { exact: true } : {}) })
		.first()
		.click();
};
const aba = (nome: string) => clicar(nome, w.getByRole('navigation', { name: 'Abas' }));
const marcar = async (nome: string | RegExp) => {
	cliques++;
	await w.getByRole('checkbox', { name: nome }).first().click();
};
const janela = () => w.locator('dialog[open]');
const tarefa = (nome: string, limite: number, fazer: () => Promise<void>) =>
	test(nome, async () => {
		// Toda pessoa começa do Painel.
		await w.getByRole('navigation', { name: 'Abas' }).getByRole('button', { name: 'Painel', exact: true }).click();
		cliques = 0;
		await fazer();
		tabela.push(`${String(cliques).padStart(2)} cliques: ${nome}`);
		assert.ok(cliques <= limite, `levou ${cliques} cliques, e o limite é ${limite}`);
	});

tarefa('liberar espaço limpando os caches', 6, async () => {
	await aba('Limpeza');
	await clicar(/^Analisar/);
	await marcar(/^Marcar tudo em Navegadores/);
	await clicar('Limpar', w.locator('main'));
	await clicar('Limpar com backup', janela());
	await w.locator('.faixa.certo').waitFor();
});
tarefa('desfazer uma limpeza', 3, async () => {
	await aba('Backups');
	await clicar('Restaurar');
	await clicar('Restaurar', janela());
	await w.getByText(/restaurad/).waitFor();
});
tarefa('impedir um programa de abrir com o Windows', 3, async () => {
	await aba('Inicialização');
	await clicar(/^Analisar/);
	await clicar('Desativar');
	await w.getByText(/não abre mais com o Windows/).waitFor();
});
tarefa('ver quem está no meu Wi-Fi e marcar um estranho', 4, async () => {
	await aba('Rede');
	await clicar(/^Procurar aparelhos/);
	await clicar('Não reconheço');
	await clicar('Entendi');
	await w.getByText('Desconhecido', { exact: true }).waitFor();
});
tarefa('deixar o PC pronto para jogar', 2, async () => {
	await aba('Otimização');
	await clicar('Ligar agora');
	await w.getByText('Modo jogo ligado').waitFor();
});
tarefa('ver a temperatura', 1, async () => {
	await aba('Temperaturas');
	await w.getByText('°C').first().waitFor();
});
tarefa('procurar vírus', 2, async () => {
	await aba('Ameaças');
	await clicar(/^Analisar/);
	await w.getByText('instalador-jogo.exe', { exact: true }).waitFor();
});
tarefa('atualizar o que é importante', 5, async () => {
	await aba('Atualizações');
	await clicar(/^(Analisar|Procurar)/);
	await clicar('Marcar as importantes');
	await clicar('Atualizar');
	await clicar('Atualizar', janela());
	await w.getByText(/Atualizando, /).waitFor();
});
tarefa('desinstalar um programa', 4, async () => {
	await aba('Programas');
	await clicar(/^Analisar/);
	await clicar('Desinstalar', w.locator('main'));
	await clicar('Desinstalar', janela());
	await w.locator('.faixa.certo').waitFor();
});
tarefa('permitir um pendrive que ficou travado', 4, async () => {
	await aba('USB e pendrives');
	await clicar(/^Analisar/);
	await clicar('Desbloquear');
	await clicar('Desbloquear e confiar', janela());
	await w.getByText('Travado', { exact: true }).waitFor({ state: 'detached' });
});

tarefa('achar uma extensão estranha no navegador', 3, async () => {
	await aba('Navegadores');
	await clicar(/^Analisar/);
	await w.getByText('Estranha', { exact: true }).waitFor();
	await clicar('Como tirar');
	await janela().getByText('opera://extensions').waitFor();
	await w.keyboard.press('Escape');
});

tarefa('ligar a Vigia', 2, async () => {
	await aba('Vigia');
	await clicar('Ligar vigia');
	await w.getByRole('button', { name: 'Desligar vigia' }).waitFor();
});
tarefa('guardar a primeira senha', 7, async () => {
	await aba('Senhas');
	await clicar('Criar senha mestra');
	const codigo = (await w.locator('.codigo', { hasText: '-' }).innerText()).trim();
	await clicar('Já anotei');
	await w.locator('.codigo-final').fill(codigo.slice(-5));
	await clicar('Criar senha mestra', janela());
	await clicar('Nova conta');
	await w.getByLabel('Nome').fill('E-mail');
	await clicar('Gerar');
	await clicar('Salvar conta');
	await w.getByText('E-mail', { exact: true }).waitFor();
});
tarefa('mudar para o tema claro', 2, async () => {
	await aba('Configurações');
	cliques++;
	await w.getByRole('combobox', { name: /^Tema/ }).selectOption('claro');
	await w.locator(':root[data-tema=claro]').waitFor();
});
