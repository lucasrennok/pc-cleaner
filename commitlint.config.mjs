export default {
	extends: ['@commitlint/config-conventional'],
	rules: {
		'subject-case': [0],
		'body-max-line-length': [0],
		'footer-max-line-length': [0],
		// Uma palavra com arroba avisaria um desconhecido no GitHub.
		'sem-mencao': [2, 'always'],
	},
	plugins: [
		{
			rules: {
				'sem-mencao': ({ raw }) => [
					!/(^|\s)@[a-z\d]/i.test(raw ?? ''),
					'não use @palavra na mensagem: o GitHub avisa a pessoa com esse nome',
				],
			},
		},
	],
};
