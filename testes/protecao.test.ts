import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pastas } from '../src/main/caminhos.ts';
import { motivoProtegido } from '../src/main/protecao.ts';
import { pcFalso } from './apoio.ts';

let pc: ReturnType<typeof pcFalso>;
before(() => (pc = pcFalso()));
after(() => pc.desfazer());

test('barra pastas do sistema e do usuário', () => {
	for (const p of [
		path.parse(pc.raiz).root,
		pc.raiz,
		path.dirname(pastas.casa),
		pastas.casa,
		pastas.local,
		pastas.roaming,
		pastas.windows,
		path.join(pastas.windows, 'System32', 'cmd.exe'),
		path.join(pastas.programas, 'Git'),
		path.join(pastas.casa, 'Documents'),
		path.join(pastas.casa, '.ssh', 'id_ed25519'),
		path.join(pastas.local, 'Microsoft'),
		path.join(pastas.dados, 'backups'),
		path.join(pc.raiz, 'pagefile.sys'),
		path.join(pc.raiz, '$Recycle.Bin', 'x'),
		path.join(pc.raiz, 'System Volume Information'),
		path.join(pastas.local, 'Temp', '..', '..', '..'),
		'relativo/arquivo',
	])
		assert.ok(motivoProtegido(p), `deveria barrar ${p}`);
});

test('libera caches, temporários e arquivos pessoais', () => {
	for (const p of [
		path.join(pastas.local, 'Temp'),
		path.join(pastas.windows, 'Temp'),
		path.join(pastas.local, 'NVIDIA', 'DXCache'),
		path.join(pastas.local, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'),
		path.join(pastas.casa, 'Downloads', 'fedora.iso'),
		path.join(pc.raiz, 'Jogos', 'video.mkv'),
	])
		assert.equal(motivoProtegido(p), null, p);
});
