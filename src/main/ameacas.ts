import path from 'node:path';
import { semDisfarce } from '../compartilhado/formato.ts';
import type { Ameaca, ItemSeguranca } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';

// Sinais que costumam aparecer juntos em programas maliciosos. É triagem, não diagnóstico: quem confirma é o antivírus.

export interface ArquivoBruto {
	caminho: string;
	onde: string[];
	processos: number[];
	bytes: number;
	/** Resposta do Windows: Valid, NotSigned, HashMismatch, NotTrusted, UnknownError... */
	assinatura: string;
	assinante: string;
	/** Pertence ao instalador do Windows, que nem um administrador substitui sem mudar o dono antes. */
	doWindows?: boolean;
}

const DO_WINDOWS =
	/^(svchost|lsass|csrss|winlogon|services|smss|wininit|taskhostw|dwm|spoolsv|explorer|conhost|rundll32|dllhost|sihost|ctfmon|fontdrvhost)\.exe$/i;
const EXTENSAO_DUPLA = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|mp[34]|txt|zip|rar)\s*\.(exe|scr|com|pif|bat|cmd|vbs|js|hta|msi)$/i;
const ROTEIRO = /\.(vbs|vbe|jse|wsf|hta|bat|cmd|ps1)$/i;

const minusculo = (p: string) => p.toLowerCase().replaceAll('/', '\\');
const dentro = (caminho: string, pasta: string) => minusculo(caminho).startsWith(minusculo(pasta) + '\\');
const direto = (caminho: string, pasta: string) => minusculo(path.win32.dirname(minusculo(caminho))) === minusculo(pasta);

/** Devolve o nível e os motivos, ou null quando não há sinais suficientes. */
export function avaliarArquivo(a: ArquivoBruto): Pick<Ameaca, 'nivel' | 'motivos'> | null {
	const nome = path.win32.basename(a.caminho);
	const motivos: string[] = [];
	let pontos = 0;
	const sinal = (quando: boolean, peso: number, texto: string) => {
		if (!quando) return;
		pontos += peso;
		motivos.push(texto);
	};
	// Em programas e drivers, "não sei" costuma ser arquivo em uso ou falta de permissão, e não é sinal de nada.
	// Em scripts, é a resposta do Windows para "não tem como ter assinatura".
	const naoSei = !['Valid', 'NotSigned', 'HashMismatch', 'NotTrusted'].includes(a.assinatura) && !ROTEIRO.test(nome);
	const semAssinatura = a.assinatura !== 'Valid' && !naoSei && !(a.doWindows === true && a.assinatura === 'NotSigned');
	const sozinho = a.onde.some((o) => ['inicializacao', 'tarefa', 'servico'].includes(o));

	sinal(a.assinatura === 'HashMismatch', 5, 'Foi alterado depois de assinado pelo fabricante');
	sinal(a.assinatura === 'NotTrusted', 3, 'A assinatura digital não é confiável');
	sinal(DO_WINDOWS.test(nome) && !dentro(a.caminho, pastas.windows), 5, 'Usa o nome de um programa do Windows fora da pasta dele');
	sinal(semDisfarce(nome) !== nome, 5, 'Tem letras invisíveis no nome, que servem para esconder o que ele é');
	sinal(EXTENSAO_DUPLA.test(nome), 5, 'É um programa disfarçado de documento, foto ou vídeo');
	sinal(semAssinatura && a.onde.includes('driver'), 5, 'Driver sem assinatura válida, com acesso total ao sistema');
	if (semAssinatura) {
		sinal(a.assinatura === 'NotSigned', 1, 'Não tem assinatura digital');
		const pastaDeTemporarios =
			dentro(a.caminho, path.win32.join(pastas.local, 'Temp')) || dentro(a.caminho, path.win32.join(pastas.windows, 'Temp'));
		const solto =
			[pastas.local, pastas.roaming, pastas.programData].some((p) => direto(a.caminho, p)) || /^[a-z]:\\users\\public\\/i.test(a.caminho);
		sinal(pastaDeTemporarios, 2, 'Está em uma pasta temporária');
		sinal(solto, 2, 'Está solto em uma pasta onde programas não costumam ficar');
		sinal(dentro(a.caminho, pastas.baixados), 2, 'Foi baixado há pouco tempo');
		sinal(sozinho, 1, 'Abre sozinho com o Windows');
		sinal(sozinho && ROTEIRO.test(nome), 2, 'É um script, que o Windows executa sem mostrar janela');
	}
	if (pontos < 3) return null;
	return { nivel: pontos >= 5 ? 'alto' : 'medio', motivos };
}

export interface DadosSistema {
	secureBoot: number | null;
	integridadeMemoria: number | null;
	modoTeste: boolean;
	wmi: string[];
}

/** Defesas do Windows contra rootkits, que se escondem abaixo do antivírus. */
export function avaliarSistema(d: DadosSistema): ItemSeguranca[] {
	return [
		{
			nome: 'Inicialização segura (Secure Boot)',
			situacao: d.secureBoot === 1 ? 'ok' : 'atencao',
			valor: d.secureBoot === 1 ? 'Ligada' : 'Desligada ou não disponível',
			explicacao: 'Impede que um rootkit carregue antes do Windows. Liga na BIOS.',
		},
		{
			nome: 'Integridade da memória',
			situacao: d.integridadeMemoria === 1 ? 'ok' : 'info',
			valor: d.integridadeMemoria === 1 ? 'Ligada' : 'Desligada',
			explicacao: 'Barra drivers maliciosos. Fica em Segurança do Windows, Isolamento do núcleo. Pode deixar alguns jogos mais lentos.',
		},
		{
			nome: 'Modo de teste de drivers',
			situacao: d.modoTeste ? 'atencao' : 'ok',
			valor: d.modoTeste ? 'Ligado' : 'Desligado',
			explicacao: 'Ligado, o Windows aceita drivers sem assinatura.',
		},
		{
			nome: 'Tarefas escondidas no WMI',
			situacao: d.wmi.length ? 'atencao' : 'ok',
			valor: d.wmi.join('\n') || 'Nenhuma',
			explicacao: 'Jeito de abrir sozinho que não aparece nas listas comuns.',
		},
	];
}
