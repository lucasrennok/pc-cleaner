// Desenha uma conta pesada em cada ponto da tela para ocupar a placa de vídeo.
const canvas = document.querySelector('canvas')!;
const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance', antialias: false })!;
if (!gl) document.querySelector('p')!.textContent = 'A placa de vídeo não aceitou o teste. Atualize o driver e tente de novo.';

const VERTICES = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const PONTOS = `#version 300 es
precision highp float;
uniform float t; uniform int voltas; out vec4 cor;
void main() {
	vec2 z = (gl_FragCoord.xy / vec2(1920.0, 1080.0) - 0.5) * 3.0;
	vec3 s = vec3(0.0);
	for (int i = 0; i < voltas; i++) {
		z = vec2(sin(z.x * 1.7 + t) - z.y * 0.6, cos(z.y * 1.3 - t * 0.7) + z.x * 0.6);
		s += 0.5 + 0.5 * cos(vec3(0.0, 2.0, 4.0) + dot(z, z) + float(i) * 0.01);
	}
	cor = vec4(s / float(voltas) * vec3(0.4, 0.8, 0.75), 1.0);
}`;

const programa = gl.createProgram();
for (const [tipo, fonte] of [
	[gl.VERTEX_SHADER, VERTICES],
	[gl.FRAGMENT_SHADER, PONTOS],
] as const) {
	const s = gl.createShader(tipo)!;
	gl.shaderSource(s, fonte);
	gl.compileShader(s);
	gl.attachShader(programa, s);
}
gl.linkProgram(programa);
gl.useProgram(programa);
const t = gl.getUniformLocation(programa, 't');
const voltas = gl.getUniformLocation(programa, 'voltas');

// Aumenta a conta até cada quadro levar uns 30 ms: ocupa a placa toda sem travar o Windows.
let n = 40;
let antes = performance.now();
function desenhar(agora: number) {
	const ms = agora - antes;
	antes = agora;
	if (ms < 25) n = Math.min(4000, n + Math.ceil(n * 0.05));
	else if (ms > 45) n = Math.max(20, Math.floor(n * 0.8));
	gl.uniform1f(t, agora / 3000);
	gl.uniform1i(voltas, n);
	gl.drawArrays(gl.TRIANGLES, 0, 3);
	requestAnimationFrame(desenhar);
}
requestAnimationFrame(desenhar);
