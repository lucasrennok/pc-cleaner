import { app, BrowserWindow } from 'electron';
import path from 'node:path';

/**
 * Janela que ocupa a placa de vídeo no teste de estresse. Roda em outro processo, com a placa dedicada
 * forçada, para o app principal continuar leve e conseguir parar o teste a qualquer momento.
 */
export function abrirJanelaDeEstresse() {
	app.setPath('userData', path.join(app.getPath('temp'), 'pc-cleaner-estresse'));
	app.commandLine.appendSwitch('force_high_performance_gpu');
	app.commandLine.appendSwitch('disable-frame-rate-limit');
	app.commandLine.appendSwitch('disable-gpu-vsync');
	const pai = Number(process.argv.find((a) => a.startsWith('--pai='))?.slice(6));
	void app.whenReady().then(() => {
		const j = new BrowserWindow({
			width: 760,
			height: 520,
			title: 'Teste da placa de vídeo',
			autoHideMenuBar: true,
			backgroundColor: '#14222b',
			webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false },
		});
		void j.loadFile(path.join(import.meta.dirname, 'estresse.html'));
	});
	// Se o app principal sumir, ou em 11 minutos de qualquer jeito, o teste acaba.
	const comeco = Date.now();
	setInterval(() => {
		try {
			if (!pai) throw new Error('sem pai');
			process.kill(pai, 0);
		} catch {
			app.exit();
		}
		if (Date.now() - comeco > 11 * 60_000) app.exit();
	}, 1000);
	app.on('window-all-closed', () => app.exit());
}
