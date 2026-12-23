import { plural, tamanho } from './formato.ts';
import type {
	AnaliseAmeacas,
	AnaliseAtualizacoes,
	AnaliseNavegadores,
	AnaliseUsb,
	Backup,
	Disco,
	EstadoCofre,
	Excecao,
	ItemLimpeza,
	ItemSeguranca,
} from './tipos.ts';

// "O que faço agora?" no Painel. Junta o que as abas já descobriram e escolhe o que importa mais, em português comum.

export interface ProximaAcao {
	id: string;
	titulo: string;
	porque: string;
	botao: string;
	/** Uma aba, ou algo que o Painel faz na hora. */
	faz: { aba: string } | 'analisar' | 'vigia';
	urgente: boolean;
}
export interface Sabido {
	discos?: Disco[] | undefined;
	limpeza?: ItemLimpeza[] | undefined;
	seguranca?: ItemSeguranca[] | undefined;
	ameacas?: AnaliseAmeacas | undefined;
	excecoes?: Excecao[] | undefined;
	navegadores?: AnaliseNavegadores | undefined;
	usb?: AnaliseUsb | undefined;
	atualizacoes?: AnaliseAtualizacoes | undefined;
	backups?: Backup[] | undefined;
	cofre?: EstadoCofre | null | undefined;
	vigia: boolean;
}

/** Uma defesa desligada, com o que fazer. As outras só aparecem somadas. */
const DEFESAS: Record<string, [string, string]> = {
	Antivírus: ['Ligue ou atualize o antivírus', 'Sem ele, um vírus comum entra sem ninguém barrar.'],
	Firewall: ['Ligue o firewall', 'É ele que barra as conexões que você não pediu.'],
	'Suporte do Windows': ['Seu Windows está sem correções de segurança', 'Falhas novas ficam abertas até você resolver isso.'],
	'Aviso de administrador (UAC)': ['Ligue o aviso de administrador', 'Sem ele, um programa muda o sistema sem perguntar.'],
	'Atualizações do Windows': ['Atualize o Windows', 'Faz mais de 45 dias, e há falhas conhecidas abertas.'],
	'Área de Trabalho Remota': ['Confira a Área de Trabalho Remota', 'Está ligada, e deixa entrar neste PC de longe.'],
};

/** Da mais importante para a menos. */
export function proximasAcoes(s: Sabido, agora = Date.now()): ProximaAcao[] {
	const saida: ProximaAcao[] = [];
	const por = (id: string, titulo: string, porque: string, botao: string, faz: ProximaAcao['faz'], urgente = false) =>
		saida.push({ id, titulo, porque, botao, faz, urgente });

	const intrusas = s.excecoes?.filter((e) => e.situacao === 'intrusa') ?? [];
	if (intrusas.length)
		por(
			'intrusas',
			'Algo tentou se esconder das Ameaças',
			`${plural(intrusas.length, 'arquivo entrou', 'arquivos entraram')} na lista de falsos positivos sem você marcar.`,
			'Ver o que é',
			{ aba: 'ameacas' },
			true,
		);
	const graves = s.ameacas?.itens.filter((i) => i.nivel === 'alto') ?? [];
	if (graves.length)
		por(
			'ameacas',
			plural(graves.length, 'arquivo muito suspeito', 'arquivos muito suspeitos'),
			graves.length === 1 ? `${graves[0]!.nome}. Não abra antes de conferir.` : 'Não abra nenhum deles antes de conferir.',
			'Conferir',
			{ aba: 'ameacas' },
			true,
		);
	const usb = s.usb?.itens.filter((i) => i.ligado && i.situacao !== 'confiavel') ?? [];
	const usbRuim = usb.some((i) => i.motivos.length || i.situacao === 'recusado');
	if (usb.some((i) => i.travado) || usbRuim)
		por(
			'usb',
			usbRuim ? 'Há um aparelho estranho no USB' : 'Um pendrive espera você permitir',
			usbRuim ? 'Se não foi você que ligou, tire da entrada.' : 'Está travado até você dizer que é seu.',
			'Ver',
			{ aba: 'usb' },
			usbRuim,
		);
	const estranhas = s.navegadores?.itens.filter((i) => i.nivel === 'perigo') ?? [];
	if (estranhas.length)
		por(
			'navegadores',
			plural(estranhas.length, 'extensão estranha no navegador', 'extensões estranhas no navegador'),
			'Não veio da loja e pode ler o que você digita nos sites.',
			'Ver',
			{ aba: 'navegadores' },
			true,
		);
	const defesas = s.seguranca?.filter((i) => i.situacao === 'atencao') ?? [];
	for (const [nome, [titulo, porque]] of Object.entries(DEFESAS))
		if (defesas.some((d) => d.nome === nome))
			por(`defesa:${nome}`, titulo, porque, 'Ver como', { aba: 'seguranca' }, nome === 'Antivírus' || nome === 'Firewall');

	const nadaVisto = !s.limpeza && !s.seguranca;
	if (nadaVisto)
		por('analisar', 'Faça a primeira análise', 'Leva poucos minutos e só lê. Nada é apagado nem mudado.', 'Analisar agora', 'analisar');

	const importantes = s.atualizacoes?.itens.filter((i) => i.importante).length ?? 0;
	if (importantes)
		por(
			'atualizacoes',
			plural(importantes, 'atualização importante', 'atualizações importantes'),
			'Fecham falhas que vírus usam para entrar.',
			'Atualizar',
			{ aba: 'atualizacoes' },
		);
	const outras = defesas.filter((d) => !Object.hasOwn(DEFESAS, d.nome)).length;
	if (outras)
		por(
			'defesas',
			plural(outras, 'ponto de segurança para conferir', 'pontos de segurança para conferir'),
			'Pode ser algo que você mesmo mudou.',
			'Conferir',
			{ aba: 'seguranca' },
		);

	const limpavel = s.limpeza?.filter((i) => i.risco === 'seguro' && !i.bloqueio).reduce((t, i) => t + i.bytes, 0) ?? 0;
	const apertado = s.discos?.find((d) => d.livre / d.total < 0.1);
	if (limpavel > 1024 ** 3)
		por(
			'limpeza',
			`Libere ${tamanho(limpavel)}`,
			apertado
				? `O disco ${apertado.letra} está quase cheio, e isso deixa o PC lento.`
				: 'São sobras que os programas criam de novo quando precisam.',
			'Ver o que sai',
			{ aba: 'limpeza' },
		);
	else if (apertado)
		por('disco', `O disco ${apertado.letra} está quase cheio`, 'Veja quais arquivos ocupam mais.', 'Ver arquivos', { aba: 'arquivos' });

	if (s.cofre?.novo)
		por('senhas', 'Guarde as suas senhas', 'Repetir senha é o jeito mais comum de perder uma conta.', 'Começar', { aba: 'senhas' });
	const vencidos = s.backups?.filter((b) => b.venceEm < agora).length ?? 0;
	if (vencidos)
		por(
			'backups',
			plural(vencidos, 'backup passou da validade', 'backups passaram da validade'),
			'O espaço só volta quando eles são excluídos.',
			'Ver backups',
			{
				aba: 'backups',
			},
		);
	if (!s.vigia) por('vigia', 'Ligue a Vigia', 'Ela fica ao lado do relógio e avisa se algo estranho aparecer.', 'Ligar', 'vigia');
	return saida.sort((a, b) => Number(b.urgente) - Number(a.urgente));
}
