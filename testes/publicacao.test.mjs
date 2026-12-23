import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { escolherVersao, lerCommit, montarNotas, proximaVersao } from '../ferramentas/versao.mjs';

const c = (...t) => t.map(lerCommit);

test('versão: o número segue os commits', () => {
	for (const [atual, commits, esperado] of [
		['0.4.0', ['fix: a'], '0.4.1'],
		['0.4.9', ['fix: a', 'feat(rede): b', 'docs: c'], '0.5.0'],
		['0.4.0', ['feat!: a'], '0.5.0'],
		['1.4.2', ['fix: a\n\nBREAKING CHANGE: b'], '2.0.0'],
		['1.4.2', ['docs: a', 'ci: b', 'Merge branch dev', ''], null],
	])
		assert.equal(proximaVersao(atual, c(...commits)), esperado);
});

test('versão: as notas agrupam, não mencionam ninguém e não aceitam HTML', () => {
	const n = montarNotas(c('feat(senhas): gera senhas', 'fix: trava com @alguem <img src=x>', 'chore: x', 'texto solto'));
	assert.equal(n, '## Novidades\n\n- **senhas:** gera senhas\n\n## Correções\n\n- trava com alguem img src=x');
});

test('rulesets: exigem exatamente os trabalhos que existem na pipeline', () => {
	const nomes = ['ci', 'seguranca'].flatMap((a) =>
		[...fs.readFileSync(`.github/workflows/${a}.yml`, 'utf8').matchAll(/^ {4}name: (.+)$/gm)].map((m) => m[1]),
	);
	const main = JSON.parse(fs.readFileSync('.github/rulesets/main.json', 'utf8'));
	const exigidos = main.rules.find((r) => r.type === 'required_status_checks').parameters.required_status_checks.map((x) => x.context);
	assert.deepEqual([...exigidos].sort(), [...nomes].sort());
});

test('repositório: nenhum dado de PC de verdade nos arquivos', () => {
	const proibido = /C:\\\\?Users\\\\?(?!Ana\b|<)[A-Za-z]|DESKTOP-[A-Z0-9]{7}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
	const achados = fs
		.readdirSync('.', { recursive: true, withFileTypes: true })
		.filter(
			(e) =>
				e.isFile() &&
				!/node_modules|^dist|[\\/]dist|instalador|\.git[\\/]|\.git$|relatorios|\.stryker|reports/.test(e.parentPath) &&
				/\.(ts|tsx|mjs|ps1|md|json|yml|html|sh)$/.test(e.name),
		)
		.map((e) => `${e.parentPath}/${e.name}`)
		.filter((a) => !a.endsWith('publicacao.test.mjs') && proibido.test(fs.readFileSync(a, 'utf8')));
	assert.deepEqual(achados, []);
});

test('o número do package.json vale quando está à frente do publicado', () => {
	const feat = [lerCommit('feat: algo')];
	assert.equal(escolherVersao('0.5.0', feat, '0.7.0'), '0.7.0');
	assert.equal(escolherVersao('0.7.0', feat, '0.8.0'), '0.8.0');
	assert.equal(escolherVersao('0.9.0', feat, '0.10.0'), '0.10.0', 'compara números, e não letras');
	assert.equal(escolherVersao('0.7.0', feat, '0.7.0'), '0.8.0', 'igual ao publicado, os commits decidem');
	assert.equal(escolherVersao('0.8.0', feat, '0.7.9'), '0.9.0', 'nunca volta');
	assert.equal(escolherVersao('0.7.0', feat, '0.8.0-beta'), '0.8.0');
	assert.equal(escolherVersao('0.7.0', [lerCommit('docs: texto')], '0.8.0'), null, 'sem mudança no app, não publica');
});
