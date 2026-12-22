import type { Extensao } from '../compartilhado/tipos.ts';

// Opinião sobre extensões conhecidas do VS Code. O que não está aqui aparece como "avaliar".

type Nota = [Extensao['sugestao'], string];

export const CATALOGO: Record<string, Nota> = {
	'esbenp.prettier-vscode': ['manter', 'Formata o código ao salvar'],
	'dbaeumer.vscode-eslint': ['manter', 'Aponta erros em JavaScript e TypeScript'],
	'editorconfig.editorconfig': ['manter', 'Mantém o mesmo padrão de formatação no projeto'],
	'usernamehw.errorlens': ['manter', 'Mostra o erro na própria linha'],
	'eamodio.gitlens': ['manter', 'Histórico e autoria do Git'],
	'vivaxy.vscode-conventional-commits': ['manter', 'Ajuda a escrever Conventional Commits'],
	'ms-python.python': ['manter', 'Suporte a Python'],
	'ms-python.vscode-pylance': ['manter', 'Autocomplete de Python'],
	'charliermarsh.ruff': ['manter', 'Formata e verifica Python'],
	'ms-vscode.cpptools': ['manter', 'Suporte a C e C++'],
	'dart-code.flutter': ['manter', 'Suporte a Flutter'],
	'dart-code.dart-code': ['manter', 'Suporte a Dart'],
	'ms-azuretools.vscode-containers': ['manter', 'Gerencia containers Docker'],
	'ms-vscode-remote.remote-wsl': ['manter', 'Abre pastas do WSL'],
	'ms-vscode-remote.remote-containers': ['manter', 'Programa dentro de um container'],
	'sonarsource.sonarlint-vscode': ['manter', 'Aponta falhas de qualidade e segurança'],
	'semgrep.semgrep': ['manter', 'Procura falhas de segurança no código'],
	'humao.rest-client': ['manter', 'Testa APIs a partir de um arquivo .http'],
	'aaron-bond.better-comments': ['opcional', 'Colore os comentários por tipo'],
	'pkief.material-icon-theme': ['opcional', 'Ícones dos arquivos'],
	'dracula-theme.theme-dracula': ['opcional', 'Tema de cores'],
	'naumovs.color-highlight': ['opcional', 'O VS Code já mostra as cores em CSS'],
	'christian-kohler.path-intellisense': ['opcional', 'Completa nomes de arquivos'],
	'shd101wyy.markdown-preview-enhanced': ['opcional', 'O VS Code já tem uma prévia de Markdown mais simples'],
	'formulahendry.code-runner': ['opcional', 'Executa comandos definidos no projeto. Evite em repositórios desconhecidos'],
	'ritwickdey.liveserver': ['remover', 'Teve falha crítica divulgada em 2026 (CVE-2025-65717). O Live Preview, da Microsoft, substitui'],
	'visualstudioexptteam.vscodeintellicode': ['remover', 'Abandonada pela Microsoft'],
	'shan.code-settings-sync': ['remover', 'O VS Code já tem sincronização própria'],
	'coenraads.bracket-pair-colorizer': ['remover', 'O VS Code já colore os colchetes'],
	'coenraads.bracket-pair-colorizer-2': ['remover', 'O VS Code já colore os colchetes'],
	'formulahendry.auto-rename-tag': ['remover', 'O VS Code faz isso com a opção "Linked Editing"'],
	'dkundel.vscode-new-file': ['remover', 'O VS Code já cria pastas ao digitar pasta/arquivo'],
	'anseki.vscode-color': ['remover', 'O VS Code já tem seletor de cores'],
	'twxs.cmake': ['remover', 'O CMake Tools já faz o mesmo'],
	'go2sh.cmake-integration-vscode': ['remover', 'O CMake Tools já faz o mesmo'],
};
