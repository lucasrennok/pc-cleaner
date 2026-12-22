import { useEffect, useRef, useState } from 'react';
import type { PontoTermico } from '../compartilhado/tipos.ts';

const ALTURA = 240;
const MARGEM = { topo: 14, direita: 104, base: 24, esquerda: 38 };
export const SERIES = [
	['placa', 'Placa de vídeo', 'var(--serie-1)'],
	['processador', 'Processador', 'var(--serie-2)'],
] as const;

/** Temperatura ao longo do tempo, com um eixo só e a leitura exata ao passar o mouse. */
export function Grafico({ pontos, limite, longo }: { pontos: PontoTermico[]; limite: number | null; longo: boolean }) {
	const caixa = useRef<HTMLDivElement>(null);
	const [largura, setLargura] = useState(800);
	const [mira, setMira] = useState<number | null>(null);
	useEffect(() => {
		const o = new ResizeObserver(([e]) => setLargura(Math.max(320, e!.contentRect.width)));
		o.observe(caixa.current!);
		return () => o.disconnect();
	}, []);

	const series = SERIES.filter(([k]) => pontos.some((p) => p[k] !== null));
	const valores = pontos.flatMap((p) => [p.placa, p.processador]).filter((v): v is number => v !== null);
	if (pontos.length < 2 || !valores.length)
		return (
			<div className="grafico vazio" ref={caixa}>
				<p>Medindo. O gráfico aparece em alguns segundos.</p>
			</div>
		);

	const minimo = Math.floor((Math.min(...valores) - 3) / 10) * 10;
	const maximo = Math.ceil((Math.max(...valores, limite ?? 0) + 3) / 10) * 10;
	const t0 = pontos[0]!.quando;
	const t1 = pontos.at(-1)!.quando;
	const x = (t: number) => MARGEM.esquerda + ((t - t0) / (t1 - t0 || 1)) * (largura - MARGEM.esquerda - MARGEM.direita);
	const y = (v: number) => MARGEM.topo + (1 - (v - minimo) / (maximo - minimo)) * (ALTURA - MARGEM.topo - MARGEM.base);
	// Sem medida por muito tempo, a linha quebra em vez de inventar o caminho.
	const intervalos = pontos
		.slice(1)
		.map((p, i) => p.quando - pontos[i]!.quando)
		.sort((a, b) => a - b);
	const buraco = Math.max(15_000, (intervalos[Math.floor(intervalos.length / 2)] ?? 0) * 4);
	const linha = (k: 'placa' | 'processador') => {
		let d = '';
		let anterior: number | null = null;
		for (const p of pontos) {
			const v = p[k];
			if (v === null) {
				anterior = null;
				continue;
			}
			d += `${anterior !== null && p.quando - anterior <= buraco ? 'L' : 'M'}${x(p.quando).toFixed(1)} ${y(v).toFixed(1)}`;
			anterior = p.quando;
		}
		return d;
	};
	const hora = (t: number) =>
		new Date(t).toLocaleString(
			'pt-BR',
			longo && t1 - t0 > 86_400_000
				? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }
				: { timeStyle: longo ? 'short' : 'medium' },
		);
	const degraus = Array.from({ length: (maximo - minimo) / 10 + 1 }, (_, i) => minimo + i * 10).filter(
		(_, i, a) => a.length <= 7 || i % 2 === 0,
	);

	const pontas = series.map(([k, nome, cor]) => {
		const p = pontos.findLast((q) => q[k] !== null)!;
		return { nome, cor, x: x(p.quando), y: y(p[k]!), texto: 0 };
	});
	pontas.forEach((p) => (p.texto = p.y));
	// Afasta os nomes quando as linhas terminam juntas.
	if (pontas.length === 2 && Math.abs(pontas[0]!.y - pontas[1]!.y) < 16) {
		const [cima, baixo] = pontas[0]!.y <= pontas[1]!.y ? [pontas[0]!, pontas[1]!] : [pontas[1]!, pontas[0]!];
		const meio = Math.min(ALTURA - MARGEM.base - 10, Math.max(MARGEM.topo + 10, (cima.y + baixo.y) / 2));
		cima.texto = meio - 8;
		baixo.texto = meio + 8;
	}
	const alvo = mira === null ? null : pontos[mira]!;
	const mover = (px: number) => {
		const t = t0 + ((px - MARGEM.esquerda) / (largura - MARGEM.esquerda - MARGEM.direita)) * (t1 - t0);
		let melhor = 0;
		pontos.forEach((p, i) => Math.abs(p.quando - t) < Math.abs(pontos[melhor]!.quando - t) && (melhor = i));
		setMira(melhor);
	};

	return (
		<>
			<div className="grafico" ref={caixa}>
				<svg
					width={largura}
					height={ALTURA}
					role="img"
					aria-label={`Temperaturas de ${hora(t0)} a ${hora(t1)}, entre ${Math.round(Math.min(...valores))} e ${Math.round(Math.max(...valores))} graus`}
					onPointerMove={(e) => mover(e.clientX - e.currentTarget.getBoundingClientRect().left)}
					onPointerLeave={() => setMira(null)}
				>
					{degraus.map((v) => (
						<g key={v}>
							<line x1={MARGEM.esquerda} x2={largura - MARGEM.direita} y1={y(v)} y2={y(v)} className="grade" />
							<text x={MARGEM.esquerda - 8} y={y(v) + 4} textAnchor="end">
								{v}°
							</text>
						</g>
					))}
					<text x={MARGEM.esquerda} y={ALTURA - 5}>
						{hora(t0)}
					</text>
					<text x={largura - MARGEM.direita} y={ALTURA - 5} textAnchor="end">
						{hora(t1)}
					</text>
					{limite !== null && (
						<>
							<line x1={MARGEM.esquerda} x2={largura - MARGEM.direita} y1={y(limite)} y2={y(limite)} className="limite" />
							<text x={MARGEM.esquerda + 6} y={y(limite) - 5}>
								Limite, {limite}°
							</text>
						</>
					)}
					{series.map(([k, , cor]) => (
						<path key={k} d={linha(k)} fill="none" stroke={cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
					))}
					{pontas.map((p) => (
						<g key={p.nome}>
							<circle cx={p.x} cy={p.y} r={4} fill={p.cor} className="anel" />
							<text x={p.x + 10} y={p.texto + 4}>
								{p.nome}
							</text>
						</g>
					))}
					{alvo && (
						<g pointerEvents="none">
							<line x1={x(alvo.quando)} x2={x(alvo.quando)} y1={MARGEM.topo} y2={ALTURA - MARGEM.base} className="mira" />
							{series.map(
								([k, , cor]) =>
									alvo[k] !== null && <circle key={k} cx={x(alvo.quando)} cy={y(alvo[k])} r={4} fill={cor} className="anel" />,
							)}
						</g>
					)}
				</svg>
				{alvo && (
					<div
						className="dica-grafico"
						style={x(alvo.quando) > largura / 2 ? { right: largura - x(alvo.quando) + 12 } : { left: x(alvo.quando) + 12 }}
					>
						<span className="fraco">{hora(alvo.quando)}</span>
						{series.map(([k, nome, cor]) => (
							<span key={k}>
								<i style={{ background: cor }} />
								<strong>{alvo[k] === null ? 'Sem leitura' : `${Math.round(alvo[k])} °C`}</strong> {nome}
							</span>
						))}
					</div>
				)}
			</div>
			{series.length > 1 && (
				<p className="legenda">
					{series.map(([k, nome, cor]) => (
						<span key={k}>
							<i style={{ background: cor }} />
							{nome}
						</span>
					))}
				</p>
			)}
		</>
	);
}
