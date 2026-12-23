import type { ItemSeguranca } from '../compartilhado/tipos.ts';

import { avaliarSuporte, type DadosSuporte } from './suporte.ts';

export interface DadosSeguranca {
	windows: string;
	ultimaAtualizacao: number | null;
	antivirus: { nome: string; ligado: boolean; atualizado: boolean }[];
	firewallDesligado: string[];
	uac: number | null;
	uacAviso: number | null;
	rdpBloqueado: number | null;
	smb1: number | null;
	senhaDeLoginSalva: boolean;
	proxyLigado: boolean;
	proxyAutomatico: boolean;
	hosts: string[];
	depuradores: string[];
	certificados: string[];
	sempreAdmin: string[];
	servicos: string[];
	portas: { porta: number; programa: string }[];
	/** 1 quando a pessoa desligou nas Configurações. */
	autoplayDesligado?: number | null;
	/** Regra do Windows: 255 vale para todo tipo de disco. */
	autorunPolitica?: number | null;
	suporte?: DadosSuporte;
}

const DIA = 86_400_000;
const lista = (itens: string[], vazio: string) => (itens.length ? itens.join('\n') : vazio);

export function avaliar(d: DadosSeguranca, agora = Date.now()): ItemSeguranca[] {
	const item = (nome: string, bom: boolean, valor: string, explicacao: string): ItemSeguranca => ({
		nome,
		situacao: bom ? 'ok' : 'atencao',
		valor,
		explicacao,
	});
	const ativos = d.antivirus.filter((a) => a.ligado);
	const diasAtualizacao = d.ultimaAtualizacao ? Math.floor((agora - d.ultimaAtualizacao) / DIA) : null;
	const suporte = d.suporte ? avaliarSuporte(d.suporte, agora) : null;
	const semAutoplay = d.autoplayDesligado === 1 || d.autorunPolitica === 255;
	const hosts = d.hosts.filter((h) => !/docker\.internal$/i.test(h));
	return [
		item(
			'Antivírus',
			ativos.length > 0 && ativos.every((a) => a.atualizado),
			ativos.length ? [...new Set(ativos.map((a) => `${a.nome}${a.atualizado ? '' : ' (desatualizado)'}`))].join(', ') : 'Nenhum ligado',
			'Precisa haver um ligado e atualizado.',
		),
		item(
			'Firewall',
			d.firewallDesligado.length === 0,
			d.firewallDesligado.length ? `Desligado em: ${d.firewallDesligado.join(', ')}` : 'Ligado',
			'Bloqueia conexões que você não pediu.',
		),
		item(
			'Atualizações do Windows',
			diasAtualizacao !== null && diasAtualizacao <= 45,
			`${d.windows.trim()}${diasAtualizacao === null ? '' : `, última há ${diasAtualizacao} dia(s)`}`,
			'Mais de 45 dias sem atualizar deixa falhas conhecidas abertas.',
		),
		...(suporte ? [suporte] : []),
		item(
			'Aviso de administrador (UAC)',
			d.uac === 1 && d.uacAviso !== 0,
			d.uac === 1 && d.uacAviso !== 0 ? 'Ligado' : 'Desligado',
			'Pergunta antes de um programa mudar o sistema.',
		),
		item(
			'Área de Trabalho Remota',
			d.rdpBloqueado !== 0,
			d.rdpBloqueado !== 0 ? 'Desligada' : 'Ligada',
			'Se não usa para entrar no PC de longe, deixe desligada.',
		),
		item(
			'SMB1',
			d.smb1 !== 1,
			d.smb1 === 1 ? 'Ligado' : 'Desligado',
			'Versão antiga do compartilhamento de arquivos, usada em ataques de ransomware.',
		),
		{
			nome: 'Reprodução automática',
			situacao: semAutoplay ? 'ok' : 'info',
			valor: semAutoplay ? 'Desligada' : 'Ligada',
			explicacao: 'Abre uma pergunta quando um pendrive entra. O Windows não roda mais nada sozinho, mas desligada é mais seguro.',
			...(semAutoplay ? {} : { abrir: 'autoplay' as const }),
		},
		item(
			'Senha de login salva',
			!d.senhaDeLoginSalva,
			d.senhaDeLoginSalva ? 'Está no registro sem proteção' : 'Não',
			'O login automático antigo guarda a senha em texto puro.',
		),
		item(
			'Proxy',
			!d.proxyLigado && !d.proxyAutomatico,
			d.proxyLigado || d.proxyAutomatico ? 'Ligado' : 'Desligado',
			'Um proxy que você não configurou pode estar vendo sua navegação.',
		),
		item(
			'Arquivo hosts',
			hosts.length === 0,
			lista(hosts, 'Sem desvios'),
			'Linhas aqui mudam para onde um site aponta. As do Docker são normais.',
		),
		item(
			'Programas trocados',
			d.depuradores.length === 0,
			lista(d.depuradores, 'Nenhum'),
			'Técnica usada por vírus para abrir outro programa no lugar do original.',
		),
		item(
			'Certificados só seus',
			d.certificados.length === 0,
			lista(d.certificados, 'Nenhum'),
			'Um certificado raiz estranho permite ler conexões protegidas.',
		),
		item(
			'Serviços em pastas incomuns',
			d.servicos.length === 0,
			lista(d.servicos, 'Nenhum'),
			'Serviços do Windows não costumam rodar do AppData nem do Temp.',
		),
		{
			nome: 'Abrem sempre como administrador',
			situacao: d.sempreAdmin.length ? 'info' : 'ok',
			valor: lista(d.sempreAdmin, 'Nenhum'),
			explicacao: 'Têm acesso total ao PC toda vez que abrem.',
		},
		{
			nome: 'Portas abertas para a rede',
			situacao: 'info',
			valor: lista(
				d.portas.map((p) => `${p.porta}  ${p.programa}`),
				'Nenhuma',
			),
			explicacao: 'Programas esperando conexões. 135, 445 e 5040 são do próprio Windows.',
		},
	];
}
