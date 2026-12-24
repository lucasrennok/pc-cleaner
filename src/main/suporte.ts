import type { ItemSeguranca } from '../compartilhado/tipos.ts';

// Depois do fim do suporte, o Windows continua funcionando, mas as falhas novas ficam abertas para sempre.

export interface DadosSuporte {
	/** Número da compilação, como 19045. */
	compilacao: number;
	/** Como 22H2. */
	versao: string;
	/** Core é o Home. */
	edicao: string;
	/** ESUEligibility do Windows 10: 3 e 5 querem dizer inscrito. */
	esu: number | null;
}

const fim = (d: string) => new Date(`${d}T23:59:59Z`).getTime();
/** Datas da Microsoft para Home e Pro. Uma versão que não está aqui é mais nova que o app. */
const WINDOWS_11: Record<string, number> = {
	'21H2': fim('2023-10-10'),
	'22H2': fim('2024-10-08'),
	'23H2': fim('2025-11-11'),
	'24H2': fim('2026-10-13'),
	'25H2': fim('2027-10-12'),
	'26H2': fim('2028-10-10'),
};
const FIM_DO_10 = fim('2025-10-14');
const FIM_DO_ESU = fim('2027-10-12');
const AVISAR_ANTES = 90 * 86_400_000;
const dia = (ms: number) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'UTC' });

const EXPLICACAO = 'Sem suporte, o Windows para de receber correções de segurança, e falhas novas ficam abertas.';

export function avaliarSuporte(d: DadosSuporte, agora = Date.now()): ItemSeguranca | null {
	const nome = 'Suporte do Windows';
	const item = (situacao: ItemSeguranca['situacao'], valor: string, explicacao = EXPLICACAO): ItemSeguranca => ({
		nome,
		situacao,
		valor,
		explicacao,
		...(situacao === 'atencao' ? { abrir: 'atualizacao' as const } : {}),
	});
	if (!d.compilacao) return null;
	if (/enterprise|education|server|iot/i.test(d.edicao))
		return item('info', 'Edição de empresa', 'As datas dela são outras. Quem cuida é a empresa ou a escola.');
	if (d.compilacao < 22000) {
		if (agora <= FIM_DO_10) return item('ok', `Windows 10, até ${dia(FIM_DO_10)}`);
		const inscrito = d.esu === 3 || d.esu === 5;
		if (inscrito && agora <= FIM_DO_ESU)
			return item(
				'ok',
				`Windows 10 com correções estendidas (ESU), até ${dia(FIM_DO_ESU)}`,
				'Você está no programa que mantém as correções de segurança.',
			);
		if (agora > FIM_DO_ESU)
			return item(
				'atencao',
				'Windows 10 sem suporte',
				`${EXPLICACAO} O caminho agora é o Windows 11, ou outro sistema se o PC não aceitar.`,
			);
		return item(
			'atencao',
			'Windows 10, sem correções de segurança',
			`O suporte acabou em ${dia(FIM_DO_10)}, e não achei a inscrição no ESU, o programa da Microsoft que mantém as correções até ${dia(FIM_DO_ESU)}. Em Configurações, Windows Update, procure "Inscrever-se agora", ou passe para o Windows 11.`,
		);
	}
	const ate = Object.hasOwn(WINDOWS_11, d.versao) ? WINDOWS_11[d.versao]! : null;
	if (ate === null) return item('ok', `Windows 11 ${d.versao}`.trim());
	if (agora > ate)
		return item(
			'atencao',
			`Windows 11 ${d.versao}, sem suporte desde ${dia(ate)}`,
			`${EXPLICACAO} Instale a versão nova pelo Windows Update.`,
		);
	if (ate - agora < AVISAR_ANTES)
		return item('atencao', `Windows 11 ${d.versao}, só até ${dia(ate)}`, 'Falta pouco. Instale a versão nova pelo Windows Update.');
	return item('ok', `Windows 11 ${d.versao}, até ${dia(ate)}`);
}
