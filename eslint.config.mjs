import js from '@eslint/js';
import semHtmlCru from 'eslint-plugin-no-unsanitized';
import reactHooks from 'eslint-plugin-react-hooks';
import seguranca from 'eslint-plugin-security';
import ts from 'typescript-eslint';

export default ts.config(
	{ ignores: ['dist', 'instalador', 'relatorios', '.stryker-tmp'] },
	js.configs.recommended,
	...ts.configs.recommendedTypeChecked,
	semHtmlCru.configs.recommended,
	{
		languageOptions: {
			parserOptions: { projectService: { allowDefaultProject: ['*.mjs', 'ferramentas/*.mjs'] }, tsconfigRootDir: import.meta.dirname },
		},
		plugins: { security: seguranca },
		rules: {
			// Injeção: nada de montar código, HTML ou expressão regular com texto de fora.
			'no-eval': 'error',
			'no-implied-eval': 'error',
			'no-new-func': 'error',
			'security/detect-child-process': 'off', // Só há spawn com lista de argumentos. A regra do Semgrep cuida do resto.
			'security/detect-eval-with-expression': 'error',
			'security/detect-non-literal-regexp': 'error',
			'security/detect-unsafe-regex': 'off', // Acusa até {3} fixo. O CodeQL procura expressões lentas com mais precisão.
			'security/detect-bidi-characters': 'error',
			'no-restricted-syntax': [
				'error',
				{ selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]', message: 'HTML cru abre espaço para injeção.' },
				{ selector: 'Property[key.name="shell"][value.value=true]', message: 'Rodar pelo terminal abre espaço para injeção de comando.' },
			],
			'no-restricted-imports': [
				'error',
				{ paths: [{ name: 'node:child_process', importNames: ['exec', 'execSync'], message: 'Use spawn com lista de argumentos.' }] },
			],
			eqeqeq: ['error', 'always', { null: 'ignore' }],
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			// As funções passadas para os componentes nunca usam this.
			'@typescript-eslint/unbound-method': 'off',
			// O tipo já diz o que é; o await fica onde muda alguma coisa.
			'@typescript-eslint/require-await': 'off',
			'@typescript-eslint/no-confusing-void-expression': 'off',
			'@typescript-eslint/no-unused-expressions': ['error', { allowTernary: true, allowShortCircuit: true }],
		},
	},
	{
		files: ['src/tela/**'],
		plugins: { 'react-hooks': reactHooks },
		rules: { 'react-hooks/rules-of-hooks': 'error' },
	},
	{
		files: ['**/*.mjs'],
		...ts.configs.disableTypeChecked,
		languageOptions: { ...ts.configs.disableTypeChecked.languageOptions, globals: { process: 'readonly', console: 'readonly' } },
	},
	{
		files: ['testes/**'],
		rules: { '@typescript-eslint/no-floating-promises': 'off', 'no-control-regex': 'off', 'security/detect-non-literal-regexp': 'off' },
	},
);
