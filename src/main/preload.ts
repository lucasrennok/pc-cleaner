import { contextBridge, ipcRenderer } from 'electron';
import type { Progresso } from '../compartilhado/tipos.ts';

contextBridge.exposeInMainWorld('ponte', {
	chamar: (metodo: string, ...args: unknown[]) => ipcRenderer.invoke('api', metodo, ...args),
	aoIr: (ouvir: () => void) => {
		const f = () => ouvir();
		ipcRenderer.on('ir', f);
		return () => ipcRenderer.off('ir', f);
	},
	aoMudarConfig: (ouvir: () => void) => {
		const f = () => ouvir();
		ipcRenderer.on('config', f);
		return () => ipcRenderer.off('config', f);
	},
	aoProgredir: (ouvir: (p: Progresso) => void) => {
		const f = (_e: unknown, p: Progresso) => ouvir(p);
		ipcRenderer.on('progresso', f);
		return () => ipcRenderer.off('progresso', f);
	},
});
