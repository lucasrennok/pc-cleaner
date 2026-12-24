import fs from 'node:fs';
import path from 'node:path';
import type { Guia } from '../compartilhado/tipos.ts';
import { pastas } from './caminhos.ts';
import { subpastas } from './disco.ts';

// Coisas grandes que o app não apaga: mexer nos arquivos por fora estragaria o programa dono deles.

type Candidato = Omit<Guia, 'id' | 'bytes'>;

/** Pacotes de Python que passam de centenas de MB. */
const PESADOS = [
	'torch',
	'tensorflow',
	'jaxlib',
	'cv2',
	'onnxruntime',
	'cupy',
	'xgboost',
	'paddle',
	'scipy',
	'pyspark',
	'llvmlite',
	'transformers',
	'nvidia',
];
const PIP: Record<string, string> = {
	cv2: 'opencv-python',
	cupy: 'cupy-cuda12x',
	paddle: 'paddlepaddle',
	torch: 'torch torchvision torchaudio',
};

export function candidatos(): Candidato[] {
	const { local: L, casa } = pastas;
	const r: Candidato[] = [];
	const se = (c: Candidato) => fs.existsSync(c.caminho) && r.push(c);

	for (const c of [path.join(L, 'Docker', 'wsl', 'disk', 'docker_data.vhdx'), path.join(L, 'Docker', 'wsl', 'data', 'ext4.vhdx')])
		se({
			nome: 'Dados do Docker',
			caminho: c,
			explicacao: 'Imagens, containers, volumes e cache de build. O arquivo cresce sozinho, mas não encolhe quando você apaga imagens.',
			passos: [
				'Para apagar só o que não usa, rode o comando abaixo. Ele não mexe nos volumes, onde ficam os bancos de dados.',
				'Para zerar tudo e recuperar o espaço, abra o Docker Desktop, clique em ? ou nos três pontinhos do rodapé, depois em Troubleshoot e Clean / Purge data.',
				'O segundo caminho apaga também os volumes, e não tem volta.',
			],
			comando: 'docker system prune -a',
		});

	const wsl = [
		...subpastas(path.join(L, 'Packages')).map((p) => path.join(p, 'LocalState', 'ext4.vhdx')),
		...subpastas(path.join(L, 'wsl')).map((p) => path.join(p, 'ext4.vhdx')),
	];
	for (const c of wsl)
		se({
			nome: 'Linux do WSL',
			caminho: c,
			explicacao: 'Todo o disco de uma distribuição Linux, com os arquivos que você criou nela.',
			passos: [
				'Rode o comando abaixo para ver o nome de cada distribuição.',
				'Se não usa mais, copie o que importa e rode wsl --unregister com o nome dela. Isso apaga tudo o que há dentro, sem volta.',
			],
			comando: 'wsl --list --verbose',
		});

	for (const base of [path.join(casa, 'VirtualBox VMs'), path.join(casa, 'Documents', 'Virtual Machines')])
		for (const c of subpastas(base))
			se({
				nome: `Máquina virtual ${path.basename(c)}`,
				caminho: c,
				explicacao: 'Um computador inteiro dentro do seu, com os arquivos dele.',
				passos: [
					'Abra o VirtualBox ou o VMware.',
					'Clique com o botão direito na máquina, depois em Remover e Apagar todos os arquivos.',
					'Não tem volta.',
				],
				comando: null,
			});

	const pythons = [
		...subpastas(path.join(L, 'Programs', 'Python')),
		...subpastas(pastas.programas).filter((p) => /^python3\d+$/i.test(path.basename(p))),
	];
	for (const p of pythons)
		for (const pacote of PESADOS) {
			const nome = Object.hasOwn(PIP, pacote) ? PIP[pacote]! : pacote;
			se({
				nome: `${pacote} no ${path.basename(p)}`,
				caminho: path.join(p, 'Lib', 'site-packages', pacote),
				explicacao: 'Pacote grande do Python. Projetos que usam ele param até você instalar de novo.',
				passos: ['Rode o comando abaixo. O Python continua instalado.', 'Para voltar, use pip install com o mesmo nome.'],
				comando: `& "${path.join(p, 'python.exe')}" -m pip uninstall ${nome}`,
			});
		}

	se({
		nome: 'Modelos do Hugging Face',
		caminho: path.join(casa, '.cache', 'huggingface'),
		explicacao: 'Modelos de IA baixados por projetos em Python. São baixados de novo se precisar.',
		passos: ['Rode o comando abaixo e marque o que apagar.'],
		comando: 'hf cache rm',
	});
	se({
		nome: 'Modelos do Ollama',
		caminho: path.join(casa, '.ollama', 'models'),
		explicacao: 'Modelos de IA que rodam no seu PC.',
		passos: ['Rode o comando abaixo para ver a lista.', 'Apague cada um com ollama rm e o nome do modelo.'],
		comando: 'ollama list',
	});
	for (const c of ['anaconda3', 'miniconda3', 'miniforge3'].map((n) => path.join(casa, n, 'pkgs')))
		se({
			nome: 'Pacotes baixados do Conda',
			caminho: c,
			explicacao: 'Cópias dos instaladores. Os seus ambientes continuam funcionando.',
			passos: ['Rode o comando abaixo no Anaconda Prompt.'],
			comando: 'conda clean --all',
		});
	se({
		nome: 'Celulares virtuais do Android',
		caminho: path.join(casa, '.android', 'avd'),
		explicacao: 'Aparelhos do emulador, com os apps que você instalou neles.',
		passos: ['Abra o Android Studio, depois Device Manager.', 'No menu do aparelho, escolha Delete.'],
		comando: null,
	});
	se({
		nome: 'Versão anterior do Windows',
		caminho: path.join(path.dirname(pastas.windows), 'Windows.old'),
		explicacao: 'Serve só para desfazer uma atualização grande.',
		passos: [
			'Abra Configurações, Sistema, Armazenamento e Arquivos temporários.',
			'Marque Instalações anteriores do Windows e clique em Remover.',
		],
		comando: null,
	});
	return r;
}

/** Abaixo disso não compensa o trabalho. */
export const MINIMO_GUIA = 200 * 1024 ** 2;
