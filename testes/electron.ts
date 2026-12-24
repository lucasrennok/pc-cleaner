import type { Page } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

/** Pula as boas-vindas e mostra todas as abas, como em um app que a pessoa já usa. */
export function jaComecou(temp: string, mais: Record<string, unknown> = {}) {
	const pasta = path.join(temp, 'pc-cleaner-demo');
	fs.mkdirSync(pasta, { recursive: true });
	fs.writeFileSync(path.join(pasta, 'config.json'), JSON.stringify({ modo: 'completo', comecou: true, ...mais }));
}

/** Só as abas do menu, sem os botões que estão junto com elas. */
export async function nomesDasAbas(w: Page): Promise<string[]> {
	const nomes = await w.getByRole('navigation', { name: 'Abas' }).getByRole('button').allInnerTexts();
	const outros = ['Sair do app', 'Limpar', 'Desempenho', 'Proteger', 'Modo simples', 'Mostrar tudo'];
	return nomes.map((n) => n.trim()).filter((n) => !/^(Versão|Buscar)/.test(n) && !outros.includes(n));
}
