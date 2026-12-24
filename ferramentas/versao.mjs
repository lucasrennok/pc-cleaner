// Lê os commits desde a última versão e decide a próxima, pelo padrão Conventional Commits.
// Uso: node ferramentas/versao.mjs [arquivo-das-notas]. Escreve "versao=..." em GITHUB_OUTPUT, ou nada se não há o que publicar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const TITULOS = {
	quebra: 'Mudanças que exigem atenção',
	feat: 'Novidades',
	fix: 'Correções',
	perf: 'Desempenho',
	refactor: 'Melhorias internas',
	docs: 'Documentação',
};
/** Só estes tipos mudam o app de quem usa. Um commit de teste ou de pipeline não vira versão. */
const PUBLICAM = new Set(['feat', 'fix', 'perf', 'refactor']);

export function lerCommit(texto) {
	const [assunto = '', ...corpo] = texto.split('\n');
	const m = /^([a-z]+)(?:\(([^)]*)\))?(!)?: (.+)$/i.exec(assunto.trim());
	if (!m) return null;
	return { tipo: m[1].toLowerCase(), area: m[2] ?? '', texto: m[4], quebra: !!m[3] || corpo.some((l) => /^BREAKING[ -]CHANGE: /.test(l)) };
}

export function proximaVersao(atual, commits) {
	const [maior, menor, correcao] = atual.split('.').map(Number);
	const c = commits.filter(Boolean);
	if (!c.some((x) => x.quebra || PUBLICAM.has(x.tipo))) return null;
	// Antes da 1.0, uma quebra só sobe o segundo número.
	if (c.some((x) => x.quebra)) return maior ? `${maior + 1}.0.0` : `0.${menor + 1}.0`;
	if (c.some((x) => x.tipo === 'feat')) return `${maior}.${menor + 1}.0`;
	return `${maior}.${menor}.${correcao + 1}`;
}

/** O número do package.json vale se estiver à frente do publicado. Esquecido para trás, quem decide são os commits. */
export function escolherVersao(publicada, commits, doPacote) {
	const calculada = proximaVersao(publicada, commits);
	if (!calculada) return null;
	const numeros = (v) => v.split('.').map(Number);
	const [a, b] = [numeros(doPacote), numeros(publicada)];
	const i = a.findIndex((n, k) => n !== b[k]);
	return /^\d+\.\d+\.\d+$/.test(doPacote) && i >= 0 && a[i] > b[i] ? doPacote : calculada;
}

export function montarNotas(commits) {
	const limpar = (t) => t.replace(/@(?=\w)/g, '').replace(/[<>]/g, '');
	const grupos = Object.keys(TITULOS).map((g) => [g, commits.filter((c) => c && (g === 'quebra' ? c.quebra : !c.quebra && c.tipo === g))]);
	return grupos
		.filter(([, l]) => l.length)
		.map(([g, l]) => `## ${TITULOS[g]}\n\n${l.map((c) => `- ${c.area ? `**${limpar(c.area)}:** ` : ''}${limpar(c.texto)}`).join('\n')}`)
		.join('\n\n');
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();

function principal(arquivo) {
	const ultima = git('tag', '--list', 'v[0-9]*', '--sort=-v:refname', '--merged', 'HEAD').split('\n')[0];
	const commits = git('log', '--no-merges', '--format=%B%x1e', ultima ? `${ultima}..HEAD` : 'HEAD')
		.split('\x1e')
		.map((t) => lerCommit(t.trim()));
	// A primeira versão é a do package.json.
	const doPacote = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
	const versao = ultima ? escolherVersao(ultima.slice(1), commits, doPacote) : doPacote;
	if (!versao) return console.log('Nenhuma mudança no app desde a última versão: nada para publicar.');
	const notas = `${montarNotas(commits)}\n\nO instalador é gerado à parte. Se ele não estiver na lista abaixo, ainda não foi publicado.\n`;
	if (arquivo) fs.writeFileSync(arquivo, notas);
	if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `versao=${versao}\n`);
	console.log(`v${versao}\n\n${notas}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal(process.argv[2]);
