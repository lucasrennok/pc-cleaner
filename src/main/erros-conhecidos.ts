// O que cada erro técnico quer dizer, e o que fazer. A ordem importa: o primeiro que bater vale.

interface Explicacao {
	titulo: string;
	dica: string;
	codigo: string;
}

const CONHECIDOS: [RegExp, string, string][] = [
	[
		/0x80072ee7|0x8024402c|0x80072eed|\bENOTFOUND\b|\bEAI_AGAIN\b/i,
		'Sem internet, ou o DNS não respondeu',
		'Confira a conexão na aba Rede e tente de novo',
	],
	[
		/0x80072ee2|0x8024401c|0x80244022|\bETIMEDOUT\b|UND_ERR_(CONNECT|HEADERS|BODY)_TIMEOUT|TimeoutError/i,
		'O servidor demorou demais para responder',
		'Pode ser a sua internet ou o site fora do ar. Tente de novo mais tarde',
	],
	[
		/0x80072f8f|\bCERT_\w+|SELF_SIGNED_CERT|UNABLE_TO_(VERIFY|GET_ISSUER)/i,
		'A conexão segura falhou',
		'Confira a data e a hora do PC. Um antivírus que filtra a internet também causa isso',
	],
	[
		/0x80072efd|0x80072efe|0x8024401f|0x80244019|\bECONNREFUSED\b|\bECONNRESET\b|\bENETUNREACH\b|UND_ERR_SOCKET/i,
		'A conexão caiu ou foi recusada',
		'Tente de novo em alguns minutos',
	],
	[
		/0x8a150011|-1978335215/i,
		'O arquivo baixado não é o esperado, e por isso não foi instalado',
		'O código dele não bate com o publicado no catálogo. Tente outro dia; se repetir, baixe do site oficial',
	],
	[/0x8a15002b|-1978335189/i, 'O winget não achou uma atualização que sirva para este PC', 'Atualize pelo próprio programa'],
	[
		/0x8a150101|0x8a150103|-1978334975|-1978334973/i,
		'O programa está aberto ou em uso',
		'Feche o programa, inclusive ao lado do relógio, e tente de novo',
	],
	[/0x8a150102|-1978334974|0x80070652|\b1618\b/i, 'Outra instalação está em andamento', 'Espere ela terminar e tente de novo'],
	[/0x8a150109|0x8a15010a|-1978334967|-1978334966|\b3010\b/i, 'O Windows precisa reiniciar para terminar', 'Reinicie o PC quando puder'],
	[/0x8a15010c|-1978334964|0x800704c7|\b1602\b/i, 'A instalação foi cancelada', 'Alguém fechou a janela ou negou a permissão do Windows'],
	[/0x80070422/i, 'O serviço do Windows Update está desligado', 'Ligue em Serviços, ou na aba Otimização se foi o modo jogo que pausou'],
	[/0x80240016/i, 'O Windows Update já está instalando algo', 'Espere terminar e tente de novo'],
	[/\bENOSPC\b|0x80070070|0x8a150105/i, 'O disco está cheio', 'Libere espaço na aba Limpeza e tente de novo'],
	[/\bEBUSY\b|0x80070020/i, 'O arquivo está em uso', 'Feche o programa que usa ele e tente de novo'],
	[
		/\bEACCES\b|\bEPERM\b|0x80070005|UnauthorizedAccess|Acesso negado|Access is denied/i,
		'O Windows não deu permissão',
		'Abra o app como administrador e tente de novo',
	],
	[
		/spawn \S*winget\S* ENOENT/i,
		'O winget não está neste PC',
		'Ele vem no Instalador de Aplicativo, na Microsoft Store. Instale ou atualize por lá',
	],
	[/spawn .*powershell\S* ENOENT/i, 'O PowerShell do Windows não foi encontrado', 'Abra o Prompt como administrador e rode sfc /scannow'],
	[/spawn .* ENOENT/i, 'Um programa que o app usa não foi encontrado', 'Veja o caminho no texto técnico e reinstale esse programa'],
	[/fetch failed/i, 'Não consegui falar com o site', 'Confira a internet e tente de novo'],
];

export function explicar(bruto: string): Explicacao | null {
	// As linhas de onde o erro aconteceu têm números que podem coincidir com um código, como main.mjs:12:1618.
	const texto = bruto.replace(/^\s+at .*$/gm, '');
	for (const [re, titulo, dica] of CONHECIDOS) {
		const m = re.exec(texto);
		if (m) return { titulo, dica, codigo: /^(0x|E[A-Z]+$|-?\d+$)/.test(m[0]) ? m[0] : '' };
	}
	return null;
}
