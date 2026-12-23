import type { FerramentasTermicas, PedidoSensor, RespostaSensor } from './termica.ts';

// Um notebook de mentira para a demonstração: esquenta com carga e esfria com a ventoinha.

export function criarHardwareFalso(): Pick<
	FerramentasTermicas,
	'administrador' | 'abrirSensores' | 'limitarProcessador' | 'carregar' | 'disputam'
> {
	let placa = 46;
	let proc = 52;
	let vento = 32;
	let carga = { placa: 0, proc: 0 };
	let teto = 1;
	let i = 0;
	return {
		administrador: true,
		disputam: async () => ['Control Center'],
		abrirSensores: () => ({
			async pedir(p: PedidoSensor): Promise<RespostaSensor> {
				i++;
				const onda = Math.sin(i / 9) * 3 + Math.sin(i / 2.3);
				const forca = p.tetoClock ? 0.7 : 1;
				vento += ((p.ventoinha ?? Math.max(30, (Math.max(placa, proc) - 40) * 1.7)) - vento) * 0.5;
				placa += (44 + onda + carga.placa * 42 * forca - vento * 0.12 - placa) * 0.18;
				proc += (50 + onda + carga.proc * 46 * teto - vento * 0.12 - proc) * 0.22;
				return {
					placa: {
						nome: 'NVIDIA GeForce RTX 3060 Laptop GPU',
						temp: Math.round(placa),
						uso: Math.round(4 + Math.abs(onda) + carga.placa * 90),
						clock: carga.placa ? 1702 : 210,
						clockMaximo: 2100,
						watts: Math.round((14 + carga.placa * 78) * 10) / 10,
						memoriaUsada: 1.4 * 1024 ** 3,
						memoriaTotal: 6 * 1024 ** 3,
						freadaPorCalor: placa > 86,
						limiteFabrica: 93,
					},
					temperaturas: { afterburner: null, clevo: Math.round(proc), zona: null },
					ventoinhas: [
						{ nome: 'Processador', porcento: Math.round(vento), rpm: Math.round(vento * 46) },
						{ nome: 'Placa de vídeo', porcento: Math.round(vento), rpm: Math.round(vento * 44) },
					],
					controle: 'clevo',
					ajuste: 'percentual',
					pc: { fabricante: 'Exemplo', modelo: 'Notebook X15', notebook: true, clevo: true },
					fontes: { nvidia: 'ok', dchu: 'ok', wmi: 'ausente', afterburner: 'ausente' },
					naTomada: true,
					erro: null,
				};
			},
			async fechar() {},
		}),
		async limitarProcessador(p) {
			teto = (p ?? 100) / 100;
		},
		carregar(alvo) {
			carga = { placa: alvo === 'processador' ? 0 : 1, proc: alvo === 'placa' ? 0 : 1 };
			return { parar: () => (carga = { placa: 0, proc: 0 }) };
		},
	};
}
