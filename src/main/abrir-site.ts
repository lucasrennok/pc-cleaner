// Um só lugar abre endereços no navegador.

const REPETIDO = 2500;
/** Página do roteador. É o único endereço sem https que o app abre, e só dentro da rede de casa. */
const DO_ROTEADOR = /^http:\/\/(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})\/$/;

/**
 * Ignora o segundo pedido igual em seguida, porque o navegador demora a aparecer e a pessoa clica de novo.
 * Como administrador, quem abre é o Explorador, com as permissões normais. Sem isso, o navegador tentaria abrir como
 * administrador, o que é inseguro.
 */
export function criarAbridor(f: {
	administrador: boolean;
	abrir(url: string): Promise<void>;
	peloExplorador(url: string): Promise<void>;
	/** Alguns navegadores abrem duas vezes o que vem de fora. O Edge serve de saída, sem mudar o padrão do Windows. */
	noEdge?: () => boolean;
	/** Cada abertura fica no registro, para dar para saber se foi o app que abriu duas vezes. */
	anotar?: (texto: string) => void;
	agora?: () => number;
}) {
	const agora = f.agora ?? Date.now;
	let ultimo = { url: '', quando: -Infinity };
	return async (url: string) => {
		if (!/^(https:\/\/|ms-settings:)[^\s"<>|^`]+$/i.test(url) && !DO_ROTEADOR.test(url)) throw new Error('Endereço inválido');
		if (ultimo.url === url && agora() - ultimo.quando < REPETIDO) {
			f.anotar?.('página repetida ignorada');
			return;
		}
		ultimo = { url, quando: agora() };
		const site = /^https?:/i.test(url);
		// Só o site. O resto do endereço pode ter o que a pessoa pesquisou.
		f.anotar?.(`página aberta uma vez: ${site ? new URL(url).hostname : 'Configurações do Windows'}`);
		const alvo = site && f.noEdge?.() ? `microsoft-edge:${url}` : url;
		await (f.administrador ? f.peloExplorador(alvo) : f.abrir(alvo));
	};
}
