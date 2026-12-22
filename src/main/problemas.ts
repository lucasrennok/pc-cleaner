import type { Problema } from '../compartilhado/tipos.ts';
import type { HardwareBruto } from './ficha.ts';

// Problemas publicados das peças deste PC. Só entra o que tem fonte, e cada um diz se está confirmado aqui ou se é
// só possível pelo modelo. Para pôr outro: uma função que olha o PC e devolve o problema, ou null se não vale.

export interface ExtraDoPc {
	secureBoot: boolean;
	certificados: string;
	ultimaAtualizacao: number | null;
	drivers: { arquivo: string; caminho: string; versao: string }[];
	clevo: boolean;
}
type Pc = { h: HardwareBruto; x: ExtraDoPc; agora: number };
type Regra = (pc: Pc) => Problema | null;

const ANO = 365 * 86_400_000;
const lista = <T>(v: T[] | T | null | undefined): T[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const cpu = (h: HardwareBruto) => lista(h.processadores)[0]?.nome ?? '';

/** 11 para "i7-11800H" e "i7-1165G7", 9 para "i5-9300H". Null para o que não é Core i. */
export function geracaoIntel(nome: string): number | null {
	const m = /\bi[3579]-(\d{4,5})/.exec(nome);
	return m ? Number(m[1]!.length === 5 || m[1]!.startsWith('1') ? m[1]!.slice(0, 2) : m[1]![0]) : null;
}
export const ehZen2 = (nome: string) =>
	/Ryzen/i.test(nome) && /\b(3\d{3}(X|XT|WX)?(?![\dA-Z])|4\d{3}\w*|5[357]00U|7[0-9]20U)\b/i.test(nome);

const driver = (pc: Pc, re: RegExp) => lista(pc.x.drivers).find((d) => re.test(d.arquivo));

const REGRAS: Regra[] = [
	({ x, h }) =>
		x.clevo
			? {
					id: 'clevo-boot-guard',
					nome: 'Chaves de proteção da BIOS vazaram (CVE-2025-11577)',
					tipo: 'seguranca',
					situacao: 'conferir',
					peca: `Placa-mãe com base Clevo${/gigabyte/i.test(h.pc.fabricante) ? ', como a do seu Gigabyte' : ''}`,
					resumo:
						'A Clevo publicou por engano as chaves que assinam a BIOS dos notebooks dela. Pesquisadores acharam essas chaves em aparelhos de várias marcas, entre elas a Gigabyte.',
					afeta:
						'Quem já tem acesso físico ou de administrador ao PC poderia gravar uma BIOS falsa que passa como verdadeira. Não dá para explorar só pela internet.',
					solucao: [
						'Baixe BIOS só do site do fabricante, no modelo exato do seu notebook. Nunca de fórum ou de vídeo.',
						'Não deixe programas desconhecidos rodarem como administrador.',
						'Até a publicação do aviso, a Clevo não tinha anunciado correção. Confira de tempos em tempos se saiu uma BIOS nova.',
					],
					fontes: [
						['Aviso do CERT', 'https://kb.cert.org/vuls/id/538470'],
						['Pesquisa da Binarly', 'https://www.binarly.io/blog/clevo-boot-guard-keys-leaked-in-update-package'],
					],
				}
			: null,
	({ x }) => {
		if (!x.secureBoot) return null;
		const ok = /^updated$/i.test(x.certificados);
		return {
			id: 'secure-boot-2026',
			nome: ok
				? 'Certificados do Secure Boot em dia'
				: x.certificados
					? 'Certificados do Secure Boot ainda são os antigos'
					: 'Certificados do Secure Boot sem confirmação',
			tipo: 'seguranca',
			situacao: ok ? 'ok' : x.certificados ? 'resolver' : 'conferir',
			peca: 'Placa-mãe',
			resumo: ok
				? 'Este PC já recebeu os certificados de 2023, que substituem os que venceram em 2026.'
				: `Os certificados de 2011 começaram a vencer em junho de 2026, e o Windows ainda não confirmou os novos neste PC${x.certificados ? ` (situação: ${x.certificados})` : ''}.`,
			afeta: ok
				? 'Nada a fazer.'
				: 'O PC continua ligando e atualizando normalmente, mas deixa de receber correções para a parte que carrega antes do Windows, onde um rootkit se esconderia.',
			solucao: ok
				? []
				: [
						'Instale todas as atualizações do Windows e reinicie.',
						'Veja se há BIOS nova no site do fabricante.',
						'Analise de novo depois: a troca é automática e pode demorar.',
					],
			fontes: [['Perguntas e respostas da Microsoft', 'https://support.microsoft.com/en-gb/help/5068008']],
		};
	},
	({ h, x, agora }) => {
		if (!/windows 10/i.test(h.windows.nome)) return null;
		const acabou = agora > Date.UTC(2027, 9, 13);
		const recente = x.ultimaAtualizacao !== null && agora - x.ultimaAtualizacao < 50 * 86_400_000;
		return {
			id: 'windows-10',
			nome: 'O Windows 10 saiu do suporte',
			tipo: 'seguranca',
			situacao: acabou || !recente ? 'resolver' : 'conferir',
			peca: 'Sistema',
			resumo: `O suporte normal acabou em 14/10/2025. ${acabou ? 'O programa de atualizações estendidas (ESU) também já acabou.' : 'Só recebe correções de segurança quem entrou no programa de atualizações estendidas (ESU), que vai até 12/10/2027.'}`,
			afeta: recente
				? 'Este PC recebeu correção há pouco tempo, então parece estar no programa.'
				: 'Este PC não recebe correção há mais de 50 dias. As falhas novas ficam abertas.',
			solucao: [
				...(acabou ? [] : ['Em Configurações, Atualização e Segurança, Windows Update, procure "Inscrever-se em ESU".']),
				'Veja se o PC aceita o Windows 11 com o app Verificação de Integridade do PC, da Microsoft.',
			],
			fontes: [['Atualizações estendidas, na Microsoft', 'https://www.microsoft.com/windows/extended-security-updates']],
		};
	},
	(pc) => {
		const d = driver(pc, /^RTCore/i);
		return (
			(d && {
				id: 'rtcore',
				nome: 'Driver do MSI Afterburner usado em ataques (CVE-2019-16098)',
				tipo: 'seguranca',
				situacao: 'conferir',
				peca: `${d.arquivo}${d.versao ? `, versão ${d.versao}` : ''}`,
				resumo:
					'O driver do Afterburner dá acesso direto à memória do PC. A falha foi registrada na versão 4.6.2, e o grupo de ransomware BlackByte já usou esse driver para desligar antivírus.',
				afeta: 'Um vírus que já esteja no PC pode usar o driver para ganhar controle total. Sozinho, o driver não infecta ninguém.',
				solucao: [
					'Use a versão mais nova do Afterburner, baixada do site da MSI ou da Guru3D.',
					'Feche o Afterburner quando não estiver usando. Se não usa mais, desinstale.',
				],
				fontes: [['Registro no NVD', 'https://nvd.nist.gov/vuln/detail/CVE-2019-16098']],
			}) ??
			null
		);
	},
	(pc) => {
		const d = driver(pc, /^AMDRyzenMaster/i);
		return (
			(d && {
				id: 'ryzen-master',
				nome: 'Driver do Ryzen Master com falha antiga (CVE-2020-12928)',
				tipo: 'seguranca',
				situacao: 'conferir',
				peca: `${d.arquivo}${d.versao ? `, versão ${d.versao}` : ''}`,
				resumo: 'Versões antigas deixavam qualquer programa ganhar controle total do PC. A AMD corrigiu no Ryzen Master 2.2.0.1543.',
				afeta: 'Um vírus que já esteja no PC poderia usar o driver para virar administrador.',
				solucao: [
					'Atualize o Ryzen Master, ou o programa do notebook que instalou esse driver.',
					'Se o seu processador não é AMD, ele não serve para nada: desinstale quem trouxe.',
				],
				fontes: [['Registro no NVD', 'https://nvd.nist.gov/vuln/detail/CVE-2020-12928']],
			}) ??
			null
		);
	},
	(pc) => {
		const d = driver(pc, /^gdrv/i);
		return (
			(d && {
				id: 'gdrv',
				nome: 'Driver antigo da Gigabyte com falha conhecida',
				tipo: 'seguranca',
				situacao: 'resolver',
				peca: `${d.arquivo}${d.versao ? `, versão ${d.versao}` : ''}`,
				resumo: 'A Microsoft cita este driver como exemplo de driver legítimo que ataques usam para entrar no núcleo do Windows.',
				afeta: 'Um vírus que já esteja no PC pode usar o driver para desligar o antivírus.',
				solucao: ['Atualize ou desinstale os utilitários da Gigabyte, como App Center e Aorus Engine.'],
				fontes: [['Blog de segurança da Microsoft', 'https://www.microsoft.com/en-us/security/blog/?p=90743']],
			}) ??
			null
		);
	},
	({ h }) => {
		const g = geracaoIntel(cpu(h));
		if (g === null || g < 6 || g > 11) return null;
		return {
			id: 'downfall',
			nome: 'Downfall (CVE-2022-40982)',
			tipo: 'fabrica',
			situacao: 'conferir',
			peca: cpu(h),
			resumo: 'Uma falha de projeto nos Intel Core da 6ª à 11ª geração deixa um programa ler dados de outro, como senhas e chaves.',
			afeta: 'O ataque precisa de um programa malicioso já rodando no PC. A correção pode deixar alguns cálculos pesados mais lentos.',
			solucao: ['A correção vem na BIOS e nas atualizações do Windows: mantenha as duas em dia.'],
			fontes: [
				['Página da pesquisa', 'https://downfall.page/'],
				[
					'Orientação da Microsoft',
					'https://support.microsoft.com/en-US/servicing/os/windows/2023/07/kb5029778-how-to-manage-the-vulnerability-associated-with-cve-2022-40982',
				],
			],
		};
	},
	({ h }) =>
		ehZen2(cpu(h))
			? {
					id: 'zenbleed',
					nome: 'Zenbleed (CVE-2023-20593)',
					tipo: 'fabrica',
					situacao: 'conferir',
					peca: cpu(h),
					resumo: 'Uma falha nos AMD Zen 2 deixa um programa ler dados de outro, como senhas e chaves.',
					afeta: 'O ataque precisa de um programa malicioso já rodando no PC.',
					solucao: ['A correção vem em uma BIOS nova. Confira no site do fabricante.'],
					fontes: [['Boletim da AMD', 'https://www.amd.com/en/resources/product-security/bulletin/amd-sb-7008.html']],
				}
			: null,
	({ h }) =>
		/\bi[579]-1[34]\d{3}(K|KF|KS|F)?\b(?![HUPT])/.test(cpu(h))
			? {
					id: 'vmin',
					nome: 'Instabilidade dos Intel de 13ª e 14ª geração',
					tipo: 'fisico',
					situacao: 'resolver',
					peca: cpu(h),
					resumo: 'A Intel confirmou que voltagem alta demais pode danificar aos poucos os modelos de mesa mais fortes dessas gerações.',
					afeta:
						'Jogos que fecham sozinhos, erros de memória de vídeo e telas azuis. O dano que já aconteceu não tem conserto por programa.',
					solucao: [
						'Atualize a BIOS para uma que traga o microcódigo 0x12F ou mais novo.',
						'Use os ajustes padrão da Intel na BIOS.',
						'Se os travamentos continuarem, peça a troca: a Intel estendeu a garantia desses modelos.',
					],
					fontes: [
						[
							'Comunicado da Intel',
							'https://community.intel.com/t5/Processors/Intel-Core-13th-and-14th-Gen-Vmin-Shift-Instabilty-Update-New/m-p/1686948',
						],
					],
				}
			: null,
	({ h }) => {
		const v = lista(h.videos).map((p) => p.nome);
		if (!h.pc.notebook || !v.some((n) => /nvidia/i.test(n)) || !v.some((n) => /intel|amd|radeon/i.test(n) && !/nvidia/i.test(n)))
			return null;
		return {
			id: 'optimus-zero',
			nome: 'A temperatura da placa de vídeo aparece como zero',
			tipo: 'logico',
			situacao: 'ok',
			peca: v.find((n) => /nvidia/i.test(n))!,
			resumo:
				'Em notebooks com duas placas, a da NVIDIA desliga quando ninguém usa. Nessa hora, vários programas mostram 0 °C. A própria NVIDIA lista isso nas notas do driver.',
			afeta: 'Só a leitura. Não é defeito, e o PC Cleaner mostra "Dormindo" no lugar do zero.',
			solucao: ['Nada a fazer. Abra um jogo e a temperatura aparece.'],
			fontes: [['Notas do driver 576.02, item 5.5', 'https://us.download.nvidia.com/Windows/576.02/576.02-win11-win10-release-notes.pdf']],
		};
	},
	({ h }) =>
		/gigabyte/i.test(h.pc.fabricante) && /^G[57]\b/i.test(h.pc.modelo)
			? {
					id: 'g5-calor',
					nome: 'Processador muito quente em jogos',
					tipo: 'fisico',
					situacao: 'conferir',
					peca: `Refrigeração do ${h.pc.modelo}`,
					resumo:
						'Há relatos de donos do Gigabyte G5 com o processador chegando a 98 °C em jogo, com a ventoinha no máximo. É relato de usuário, não um defeito anunciado pela marca.',
					afeta: 'O processador se freia para não queimar, e o FPS cai de repente.',
					solucao: [
						'Faça o teste de estresse na aba Temperaturas para ver se é o seu caso.',
						'Limpe as saídas de ar com ar comprimido e deixe a traseira do notebook levantada.',
						'Se passar de 95 °C com ele limpo, a pasta térmica pode estar seca. Um técnico troca; na garantia, fale com a Gigabyte antes de abrir.',
						'Na aba Temperaturas dá para pôr um limite, que segura o turbo antes de chegar lá.',
					],
					fontes: [
						['Relato de um dono de G5 KF', 'https://linustechtips.com/topic/1596770-gigabyte-g5-kf-overheating-i5-12500h-and-rtx-4060/'],
					],
				}
			: null,
	({ h, agora }) => {
		const quando = h.bios.data ? Date.parse(h.bios.data) : NaN;
		const anos = (agora - quando) / ANO;
		if (!(anos >= 2)) return null;
		return {
			id: 'bios-antiga',
			nome: `A BIOS tem ${Math.floor(anos)} anos`,
			tipo: 'logico',
			situacao: 'conferir',
			peca: `${h.placaMae.fabricante} ${h.placaMae.modelo}`.trim(),
			resumo: `A versão ${h.bios.versao} é de ${h.bios.data!.split('-').reverse().join('/')}. As correções do processador e da placa-mãe chegam por BIOS nova.`,
			afeta: 'Falhas de segurança antigas e problemas de estabilidade que o fabricante pode já ter corrigido.',
			solucao: [
				'Procure o modelo exato no site do fabricante e compare a versão.',
				'Só atualize na tomada, com a bateria carregada, e sem mexer até terminar. Se faltar energia no meio, o PC pode não ligar mais.',
			],
			fontes: [],
		};
	},
	({ h }) => {
		const s = h.bateria?.saude;
		if (!s || s >= 80) return null;
		return {
			id: 'bateria',
			nome: `A bateria guarda ${s}% do que guardava nova`,
			tipo: 'fisico',
			situacao: s < 60 ? 'resolver' : 'conferir',
			peca: 'Bateria',
			resumo: 'Toda bateria perde capacidade com o uso e com o calor.',
			afeta: 'Dura menos fora da tomada. Se estiver estufada, pode forçar o teclado e o touchpad, e aí é perigosa.',
			solucao: [
				'Veja se o notebook está empenado ou se o touchpad subiu. Se sim, pare de usar e leve a um técnico.',
				'Se só dura pouco, troque quando incomodar.',
			],
			fontes: [],
		};
	},
	({ h }) => {
		const d = lista(h.discos).find((x) => x.saude === 'Warning' || x.saude === 'Unhealthy' || (x.desgaste ?? 0) >= 80);
		if (!d) return null;
		return {
			id: 'disco',
			nome: 'Um disco está avisando que pode falhar',
			tipo: 'fisico',
			situacao: 'resolver',
			peca: d.nome,
			resumo:
				d.saude === 'Healthy'
					? `O disco já gastou ${d.desgaste}% da vida útil prevista.`
					: 'O próprio disco informou ao Windows que está com problema.',
			afeta: 'Pode parar de funcionar sem outro aviso, levando o que está nele.',
			solucao: ['Copie hoje o que importa para outro disco ou para a nuvem.', 'Troque o disco.'],
			fontes: [],
		};
	},
];

export function problemasDoPc(h: HardwareBruto, x: ExtraDoPc, agora = Date.now()): Problema[] {
	const peso = { resolver: 0, conferir: 1, ok: 2 };
	return REGRAS.flatMap((r) => r({ h, x, agora }) ?? []).sort((a, b) => peso[a.situacao] - peso[b.situacao]);
}
