import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_PADRAO, DESTAQUES, TAMANHOS, type Config, type TarefaVigia } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { gravarInteiro } from './guardar.ts';
import { registrarErro } from './log.ts';

const arquivo = () => path.join(pastas.dados, 'config.json');

const inteiro = (valor: unknown, minimo: number, maximo: number, padrao: number) =>
	typeof valor === 'number' && Number.isFinite(valor) ? Math.min(maximo, Math.max(minimo, Math.round(valor))) : padrao;

/** Aceita qualquer coisa e devolve sempre uma configuração válida. */
export function validarConfig(bruta: unknown): Config {
	const c = (typeof bruta === 'object' && bruta !== null ? bruta : {}) as Partial<Record<keyof Config, unknown>>;
	const p = CONFIG_PADRAO;
	const vigiar = (typeof c.vigiar === 'object' && c.vigiar !== null ? c.vigiar : {}) as Partial<Record<TarefaVigia, unknown>>;
	// Quem já usava o app antes de existir o modo simples continua vendo tudo.
	const jaUsava = Object.keys(c).length > 0;
	return {
		modo: c.modo === 'simples' || c.modo === 'completo' ? c.modo : jaUsava ? 'completo' : 'simples',
		comecou: typeof c.comecou === 'boolean' ? c.comecou : jaUsava,
		tema: c.tema === 'claro' || c.tema === 'sistema' || c.tema === 'contraste' ? c.tema : 'escuro',
		destaque: DESTAQUES.find((d) => d === c.destaque) ?? p.destaque,
		tamanho: TAMANHOS.find((t) => t === c.tamanho) ?? p.tamanho,
		discos: Array.isArray(c.discos) ? c.discos.filter((d): d is string => typeof d === 'string' && /^[A-Z]:$/.test(d)) : [],
		diasBackup: inteiro(c.diasBackup, 1, 365, p.diasBackup),
		apagarVencidos: c.apagarVencidos === true,
		diasTemporarios: inteiro(c.diasTemporarios, 1, 365, p.diasTemporarios),
		diasSemUso: inteiro(c.diasSemUso, 30, 1825, p.diasSemUso),
		minimoArquivoMB: inteiro(c.minimoArquivoMB, 50, 102400, p.minimoArquivoMB),
		mostrarProtegidos: c.mostrarProtegidos === true,
		pontoRestauracao: c.pontoRestauracao !== false,
		ficarNaBandeja: c.ficarNaBandeja !== false,
		procurarVersoes: c.procurarVersoes !== false,
		navegador: c.navegador === 'edge' ? 'edge' : 'padrao',
		medidorFps: c.medidorFps === true,
		placaForteSempre: c.placaForteSempre === true,
		vigia: c.vigia === true,
		ritmo: c.ritmo === 'economico' || c.ritmo === 'continuo' ? c.ritmo : 'normal',
		vigiar: Object.fromEntries(Object.keys(p.vigiar).map((k) => [k, vigiar[k as TarefaVigia] !== false])) as Config['vigiar'],
		notificar: c.notificar !== false,
		iniciarComWindows: c.iniciarComWindows === true,
		bloquearAtaques: c.bloquearAtaques === true,
		detectarJogos: c.detectarJogos === true,
		modoJogoSozinho: c.modoJogoSozinho === true,
		minutosJogo: inteiro(c.minutosJogo, 0, 480, p.minutosJogo),
		minutosTrancar: inteiro(c.minutosTrancar, 1, 120, p.minutosTrancar),
		travarPendrive: c.travarPendrive !== false,
	};
}

export function lerConfig(): Config {
	try {
		return validarConfig(JSON.parse(fs.readFileSync(arquivo(), 'utf8')));
	} catch (erro) {
		if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') registrarErro('ler configurações', erro);
		return { ...CONFIG_PADRAO };
	}
}

export function gravarConfig(mudancas: Partial<Config>): Config {
	const nova = validarConfig({ ...lerConfig(), ...mudancas });
	gravarInteiro(arquivo(), JSON.stringify(nova, null, '\t'));
	return nova;
}
