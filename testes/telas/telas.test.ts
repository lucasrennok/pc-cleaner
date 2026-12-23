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
const foto = async (nome: string) => {
	if (process.env.FOTOS) await w.screenshot({ path: path.join(process.env.FOTOS, `${nome}.png`) });
};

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
	for (const nome of nomes
		.map((n) => n.trim())
		.filter((n) => !n.startsWith('Versão') && !['Sair do app', 'Limpar', 'Desempenho', 'Proteger'].includes(n))) {
		await aba(nome);
		const analisar = w.getByRole('button', { name: /^Analisar/ });
		if (await analisar.count()) {
			await analisar.first().click();
			await w.waitForTimeout(500);
		}
		assert.equal(await w.getByText('Esta aba parou de funcionar').count(), 0, nome);
	}
});

test('integridade: separa os grupos e "Eu conheço" tira da lista', async () => {
	await aba('Integridade');
	await botao('Verificar arquivos').click();
	const conferir = w.locator('details', { hasText: 'Para conferir' }).first();
	await conferir.getByText('Sinal de adulteração').waitFor();
	await w.getByText('Agende no Microsoft Defender').waitFor();
	await conferir.locator('.linha', { hasText: 'hosts' }).getByRole('button', { name: 'Eu conheço' }).click();
	await botao('Sim, está certo').click();
	await conferir.locator('.linha', { hasText: 'hosts' }).waitFor({ state: 'detached' });
	await foto('integridade');
});

test('aparelhos: apelido, portas só quando pede e desconhecido em vermelho', async () => {
	await aba('Rede');
	await w.getByRole('button', { name: /^Procurar (aparelhos|de novo)/ }).click();
	const camera = w.getByRole('row', { name: /192\.168\.0\.47/ });
	await camera.waitFor();
	assert.equal(await camera.getByText('554').count(), 0);
	await camera.getByRole('button', { name: 'Escanear' }).click();
	await foto('escanear');
	await botao('Verificação completa').click();
	await camera.getByText('34567').waitFor();
	await camera.getByText('Câmera', { exact: true }).waitFor();
	await camera.getByRole('button', { name: 'Apelido de 192.168.0.47' }).click();
	await w.getByLabel('Como você chama esse aparelho').fill('Câmera da garagem');
	await botao('Salvar').click();
	await w.getByText('Câmera da garagem').waitFor();
	await camera.getByRole('button', { name: 'Não reconheço' }).click();
	await botao('Entendi').click();
	await w.locator('tr.estranho', { hasText: 'Câmera da garagem' }).waitFor();
	await foto('aparelhos');
});

test('otimização: medidor desligado por padrão, placa por jogo e ganho pequeno sinalizado', async () => {
	await aba('Otimização');
	assert.equal(await botao('Escolher o jogo aberto').count(), 0);
	await w.getByLabel('Usar o medidor').click();
	await w.getByText('Melhorou').waitFor();
	const corrida = w.locator('.linha', { hasText: 'corrida.exe' });
	await corrida.getByRole('button', { name: 'Usar a placa forte' }).click();
	await corrida.getByText('Placa forte', { exact: true }).waitFor();
	assert.ok((await w.getByText('Ganho pequeno').count()) >= 2);
	await foto('fps');
});

test('firewall: separa rede de casa e internet, e os detalhes dizem quem é', async () => {
	await aba('Firewall');
	await w.getByRole('heading', { name: /Da sua rede/ }).waitFor();
	const barradas = w.locator('details', { hasText: 'Tentativas barradas' });
	const roteador = barradas.getByRole('row', { name: /192\.168\.0\.1 / }).first();
	await roteador.getByText('Seu roteador').waitFor();
	assert.equal(await roteador.getByRole('button', { name: 'Bloquear' }).count(), 0, 'bloquear o roteador cortaria a internet');
	await roteador.getByRole('button', { name: 'Detalhes' }).click();
	await w.getByText('02:00:5E:10:00:01').waitFor();
	const varredura = barradas.getByRole('row', { name: /203\.0\.113\.40/ }).first();
	await varredura.getByText('Varredura de 96 portas').waitFor();
	await varredura.getByRole('button', { name: 'Detalhes' }).click();
	await w.getByText('Provedor de Exemplo', { exact: true }).waitFor();
});

test('nada é apagado sem confirmar', async () => {
	await aba('Limpeza');
	await w
		.getByRole('checkbox', { name: /^Marcar tudo/ })
		.first()
		.check();
	await w.getByRole('status').getByRole('button', { name: 'Limpar', exact: true }).click();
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

// No Linux o Electron não sabe dizer se a janela está escondida, então o teste anota o último pedido.
const escondida = () =>
	app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows()[0] as unknown as { pedido?: boolean }).pedido ?? false);
/** A tela avisa o processo principal logo depois de desenhar. */
const ateEsconder = async (sim: boolean) => {
	for (let i = 0; i < 40 && (await escondida()) !== sim; i++) await w.waitForTimeout(50);
	assert.equal(await escondida(), sim);
};

test('a janela só some das capturas com as senhas à vista', async () => {
	await app.evaluate(({ BrowserWindow }) => {
		const j = BrowserWindow.getAllWindows()[0] as Electron.BrowserWindow & { pedido?: boolean };
		const antes = j.setContentProtection.bind(j);
		j.setContentProtection = (sim) => antes((j.pedido = sim));
	});
	await aba('Rede');
	await aba('Senhas');
	await ateEsconder(true);
	// Outra aba, com o cofre ainda aberto: não há senha nenhuma na tela.
	await aba('Rede');
	await ateEsconder(false);
	await aba('Senhas');
	await ateEsconder(true);
	await botao('Trancar').click();
	await ateEsconder(false);
	await aba('Painel');
	await w.waitForTimeout(300);
	assert.equal(await escondida(), false);
	await aba('Senhas');
	assert.equal(await escondida(), false);
	await w.getByLabel('Senha mestra').fill(codigo);
	await botao('Abrir').click();
	await ateEsconder(true);
});

test('juntar uma cópia soma as contas sem trocar as daqui', async () => {
	const copia = path.join(temp, 'copia.cofre');
	await app.evaluate(({ dialog }, arquivo) => {
		dialog.showSaveDialog = async () => ({ canceled: false, filePath: arquivo });
		dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [arquivo] });
	}, copia);
	await aba('Senhas');
	await botao('Salvar cópia').click();
	await w.getByText('Cópia salva').waitFor();
	await botao('Nova conta').click();
	await w.getByLabel('Nome').fill('Conta de depois');
	await botao('Gerar').click();
	await botao('Salvar conta').click();
	await w.getByText('Conta de depois').first().waitFor();
	await botao('Escolher arquivo').click();
	await w.getByText('Nenhuma conta nova na cópia').waitFor();
	await w.getByText('1 já estava aqui igual e não foi repetida').waitFor();
	assert.equal(await w.getByRole('button', { name: /^Editar / }).count(), 2);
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
	assert.equal(await botao('Remover').first().isEnabled(), true);
	await aba('Atualizações');
	await botao('Pular').click();
	await botao('Parar este e seguir').click();
	await w.getByText('Atualizando, 1 de 2 prontos').waitFor();
});

test('ameaças: falso positivo sai da lista e dá para voltar atrás', async () => {
	await aba('Ameaças');
	await w.getByRole('checkbox', { name: 'instalador-jogo.exe' }).check();
	await botao('É falso positivo').click();
	await w.getByLabel('Por que você confia?').fill('Baixei do site oficial');
	await botao('Marcar como falso positivo').click();
	await w.getByRole('heading', { name: 'Marcados como falso positivo' }).waitFor();
	await w.getByText('Sua nota: Baixei do site oficial').waitFor();
	await botao('Voltar a avisar').click();
	await w.getByRole('heading', { name: 'Marcados como falso positivo' }).waitFor({ state: 'detached' });
});

test('listas grandes recolhem, e a escolha fica guardada ao trocar de aba', async () => {
	await aba('Segurança');
	const secao = w.locator('details', { has: w.getByRole('heading', { name: 'Câmera e microfone' }) });
	await secao.getByText('Discord').first().waitFor();
	await secao.locator('summary').click();
	assert.equal(await secao.getByText('Permissões da câmera').isVisible(), false);
	await aba('Limpeza');
	await botao('Recolher Navegadores').click();
	assert.equal(await w.getByText('Google Chrome', { exact: true }).isVisible(), false);
	await aba('Segurança');
	assert.equal(await secao.getByText('Permissões da câmera').isVisible(), false);
	await secao.locator('summary').click();
	await aba('Limpeza');
	await botao('Mostrar Navegadores').click();
	await w.getByText('Google Chrome', { exact: true }).waitFor();
});

test('segurança: diz o que é conhecido e o que é suspeita, aceita com uma nota e faz o teste da isca', async () => {
	await aba('Segurança');
	const linha = (nome: string) => w.locator('.linha', { has: w.locator('strong', { hasText: nome }) });
	await linha('AnyDesk').getByText('Programa conhecido, não é vírus').waitFor();
	await linha('atalhos').getByText('Suspeita, vale pesquisar para ter certeza').waitFor();
	await linha('AnyDesk').getByRole('button', { name: 'Eu conheço' }).click();
	await w.getByLabel('Por que você confia?').fill('Uso com a família');
	await botao('É falso positivo').click();
	await w.getByText('Uso com a família').waitFor();
	await botao('Voltar a avisar').click();
	await linha('AnyDesk').getByRole('button', { name: 'Eu conheço' }).waitFor();
	await botao('Começar').click();
	const palavra = await w.locator('.isca code').innerText();
	assert.equal(await botao('Procurar quem gravou').isEnabled(), false);
	await w.getByLabel('Palavra do teste').fill(palavra);
	await botao('Procurar quem gravou').click();
	await w.getByText('Ninguém gravou a palavra em 184 arquivos mudados').waitFor();
});

test('inicialização: desativar mantém na lista, ativar volta, e remover pede confirmação', async () => {
	await aba('Inicialização');
	const steam = w.getByRole('row', { name: /Steam/ });
	await steam.getByRole('button', { name: 'Desativar' }).click();
	await steam.getByText('Desativado').waitFor();
	await steam.getByRole('button', { name: 'Ativar' }).click();
	await steam.getByText('Ativado').waitFor();
	await steam.getByRole('button', { name: 'Remover' }).click();
	await botao('Remover com backup').click();
	await steam.waitFor({ state: 'detached' });
});

test('rede: cortar a internet de um programa tem volta na mesma aba', async () => {
	await aba('Rede');
	await w
		.getByRole('row', { name: /Discord/ })
		.getByRole('button', { name: 'Cortar internet' })
		.click();
	await w.locator('dialog').getByRole('button', { name: 'Cortar internet' }).click();
	await botao('Voltar internet').click();
	await w.getByText('Discord voltou a ter internet').waitFor();
	await botao('Voltar internet').waitFor({ state: 'detached' });
});

test('firewall: liberar na rede pública e excluir pedem confirmação', async () => {
	await aba('Firewall');
	const steam = w.getByRole('row', { name: /Steam/ });
	await steam.getByRole('button', { name: 'Liberar na rede pública' }).click();
	await w.getByText('Você quer mesmo liberar na rede pública?').waitFor();
	await botao('Cancelar').click();
	await steam.getByRole('button', { name: 'Excluir regra Steam' }).click();
	await botao('Excluir com backup').click();
	await steam.waitFor({ state: 'detached' });
});

test('otimização: mostra o plano de energia em uso e troca pelo recomendado', async () => {
	await aba('Otimização');
	await w.getByText('Em uso agora: Equilibrado').waitFor();
	await botao('Usar agora').click();
	await w.getByText('Em uso agora: Alto desempenho').waitFor();
	await botao('Voltar como era').first().click();
	await w.getByText('Em uso agora: Equilibrado').waitFor();
});

test('senha esquecida: só com APAGAR digitado, e o cofre antigo volta com a senha dele', async () => {
	await aba('Senhas');
	if (await botao('Trancar').count()) await botao('Trancar').click();
	await botao('Esqueci a senha mestra').click();
	assert.ok(await botao('Gerar senha nova').isDisabled());
	await foto('esqueci');
	await w.getByLabel(/Digite APAGAR/).fill('apagar');
	await botao('Gerar senha nova').click();
	const lugar = w.locator('.codigo', { hasText: '-' });
	await lugar.waitFor();
	const novo = (await lugar.innerText()).trim();
	assert.notEqual(novo, codigo);
	await botao('Já anotei').click();
	await w.locator('.codigo-final').fill(novo.slice(-5));
	await botao('Criar senha mestra').last().click();
	await w.getByText('Cofre antigo, trancado desde').waitFor();
	await botao('Recuperar contas').click();
	await w.getByLabel('Senha mestra antiga', { exact: true }).fill(codigo);
	await botao('Recuperar').click();
	await w.getByText('contas recuperadas do cofre antigo').waitFor();
	assert.equal(await w.getByText('Cofre antigo, trancado desde').count(), 0);
});

test('mostra que há versão nova', async () => {
	await w.getByRole('button', { name: /^Versão 9\.9\.9/ }).waitFor();
});

test('menu: cada parte recolhe, guarda a escolha e não esconde a aba aberta', async () => {
	const menu = w.getByRole('navigation', { name: 'Abas' });
	const item = (nome: string) => menu.getByRole('button', { name: nome, exact: true });
	await aba('Rede');
	await item('Proteger').click();
	assert.deepEqual([await item('Firewall').count(), await item('Rede').count(), await item('Limpeza').count()], [0, 1, 1]);
	await item('Limpar').click();
	await foto('menu');
	await w.reload();
	await item('Proteger').waitFor();
	assert.deepEqual([await item('Rede').count(), await item('Limpeza').count(), await item('Otimização').count()], [0, 0, 1]);
	await item('Proteger').click();
	await item('Limpar').click();
	await item('Firewall').waitFor();
});

test('backups: o que mexe no sistema e não tem prova pede para conferir antes', async () => {
	await aba('Backups');
	await w.locator('section').filter({ hasText: 'Limpeza de 4 itens' }).getByRole('button', { name: 'Restaurar' }).first().click();
	const caixa = w.locator('dialog').getByRole('checkbox', { name: /confio/ });
	await caixa.waitFor();
	assert.equal(await caixa.isChecked(), false);
	await foto('confiar');
	await w.locator('dialog').getByRole('button', { name: 'Cancelar' }).click();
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
