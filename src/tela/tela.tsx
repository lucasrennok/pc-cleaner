import '@fontsource-variable/schibsted-grotesk';
import './estilo.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { api } from './api.ts';
import { ProvedorLoja } from './loja.tsx';

const raiz = createRoot(document.getElementById('app')!);
api.estado().then(
	(estado) =>
		raiz.render(
			<ProvedorLoja inicial={estado}>
				<App />
			</ProvedorLoja>,
		),
	(erro: Error) => raiz.render(<p className="vazio">O app não conseguiu abrir: {erro.message}</p>),
);
