# Segurança

## Do que o app se protege

| Ameaça                                                                   | Como                                                                                                                                                                                                    | Onde                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Injeção de comando                                                       | Programas são chamados com lista de argumentos, nunca com texto montado. Os scripts recebem os dados em JSON, pela entrada do processo. Um teste analisa cada script atrás de comando montado com texto | `executar.ts`, `testes/scripts`                       |
| Injeção de HTML e JavaScript                                             | O React escreve tudo como texto, o relatório escapa cada campo e a tela não carrega nada de fora                                                                                                        | `index.html`, `relatorio.ts`                          |
| Tela invadida mexendo no PC                                              | Isolamento e sandbox ligados. A tela só manda identificadores; caminhos e comandos vêm da última análise                                                                                                | `main.ts`, `preload.ts`                               |
| Item com `*` ou `[ ]` no nome, que o PowerShell leria como "qualquer um" | Os nomes são tratados ao pé da letra, e só sai o item exato                                                                                                                                             | `comum.ps1`                                           |
| Backup, configuração ou script alterado no disco                         | Tudo que volta do disco é conferido. O backup só devolve de dentro dele para lugares que o app pode mexer. No app instalado, um script alterado não roda                                                | `backup.ts`, `registro-aplicar.ps1`, `integridade.ts` |
| Vírus sem permissão usando o app aberto como administrador               | Os dados dos scripts vão pelo próprio processo, sem arquivo no caminho. Variáveis da conta que carregam código são tiradas. Arquivos de trabalho ficam em uma pasta que só administradores mudam        | `ambiente.ts`, `executar.ts`                          |
| Lista de backup forjada                                                  | Cada linha leva um selo, com chave que só administradores leem. O que mexe no sistema e não tem prova só volta se você marcar que confia                                                                | `selo.ts`, `backup.ts`                                |
| Programa falso com nome conhecido                                        | Como administrador, o app usa o winget original do Windows e não roda programas instalados só na sua conta, como o VS Code e desinstaladores                                                            | `winget.ts`, `vscode.ts`, `desinstalar.ps1`           |
| Instalado fora de Arquivos de Programas                                  | O instalador tira de quem não é administrador a permissão de mudar a pasta                                                                                                                              | `instalador.nsh`                                      |
| Nome com letras invisíveis, que mostra ".jpg" e é ".exe"                 | Aparecem com um sinal no lugar, e o arquivo é acusado                                                                                                                                                   | `formato.ts`, `ameacas.ts`                            |
| Site invadido respondendo sem parar                                      | Toda resposta tem limite de tamanho e é conferida campo por campo                                                                                                                                       | `resposta.ts`                                         |
| Apagar algo importante                                                   | Uma barreira única de caminhos vale para qualquer operação. Links não são seguidos, e a barreira vale também para o lugar aonde um atalho de pasta leva                                                 | `protecao.ts`                                         |
| Atualização trocada no caminho                                           | O catálogo do winget precisa ser o da Microsoft, e o arquivo só instala se o código dele bater com o publicado                                                                                          | `atualizacoes.ts`, `fila-atualizacao.ts`              |
| Vírus no lugar de um arquivo já aceito                                   | O falso positivo vale para o código SHA-256 e para os sinais vistos                                                                                                                                     | `excecoes.ts`                                         |
| Vírus se pondo na lista de falsos positivos, de conhecidos ou do USB     | Cada item leva um selo, com chave cifrada pela conta do Windows, ou a lista toda é cifrada. O que não passou pelo app não vale e vira aviso                                                             | `confianca.ts`, `guardar.ts`, `usb.ts`                |
| Pendrive desconhecido                                                    | Fica desligado no Windows até você permitir. O disco do sistema nunca é travado                                                                                                                         | `usb.ts`, `usb-travar.ps1`                            |
| Biblioteca falsa do Control Center                                       | Só carrega da pasta que exige administrador e com assinatura válida                                                                                                                                     | `sensores.ps1`                                        |
| Versão falsa do app                                                      | Só avisa e abre a página do repositório, com o endereço montado pelo app. Não baixa nem instala nada                                                                                                    | `versao.ts`                                           |
| Alguém com o arquivo de senhas                                           | AES-256-GCM com chave aleatória, protegida por scrypt com 128 MB por tentativa                                                                                                                          | `cofre.ts`                                            |
| Senha vista por outros programas                                         | Janela fora de capturas, cópia fora do histórico do Windows e apagada em 30 segundos, tranca sozinho                                                                                                    | `cofre-e-termica.ts`, `copiar.ps1`                    |

### Injeções que não se aplicam

- **SQL:** não há banco de dados.
- **Prompt:** o app não usa IA. Nada do que ele lê vira instrução para um modelo.
- **Ataque pela rede:** o app não abre portas e não recebe pedidos.

### Senhas e vazamentos

- Para conferir uma senha, saem do PC só os 5 primeiros caracteres do SHA-1 dela. O Have I Been Pwned devolve centenas de códigos que começam assim, e a comparação é feita aqui.
- O e-mail vai inteiro para o XposedOrNot, porque lá não existe consulta parcial. O app só pergunta os que você digitar. No PC, a lista fica cifrada com a sua conta do Windows (DPAPI), porque a Vigia precisa dela com as senhas trancadas.
- Uma cópia das senhas é aberta com as mesmas travas do cofre: arquivo conferido, senha testada com scrypt e espera depois de cinco erros.
- Como administrador, o app abre links pelo Explorador, para o navegador não herdar essa permissão.
- O app importa senhas de um arquivo que você exporta. Ele não abre o cofre do navegador sozinho, que é o que os ladrões de senha fazem.

## O que ele não resolve

- **O próprio app na procura.** Os scripts do PC Cleaner só ficam fora da lista de suspeitos se o código SHA-256 deles for igual ao de quando o app foi gerado. O nome não basta: um arquivo mudado aparece como perigo.
- **Um rootkit já ativo.** A aba Integridade percebe arquivos trocados, mas algo no núcleo do Windows pode mostrar o arquivo original para quem confere. Contra isso valem o Secure Boot e a verificação do antivírus com o Windows fechado.
- **Um espião bem feito.** A aba Segurança acha programas conhecidos, os lugares onde keyloggers se prendem e quem grava a isca. Um feito sob medida, que cifra o que grava ou age dentro do sistema, pode não aparecer.

- **Um vírus que já roda na sua conta.** Ele pode ver o que você digita e trocar arquivos da sua pasta. Com o app como administrador, isso é mais grave: abra assim só quando precisar.
- **Uma corrida ganha por muito pouco.** Ao limpar como administrador, o app confere a pasta antes de cada arquivo. Um vírus que troque a pasta exatamente entre a conferência e a ação ainda poderia desviar um arquivo. Para limpar só as suas pastas, abra sem administrador.
- **Um vírus mudando as suas escolhas.** Ele pode editar as configurações, porque elas são da sua conta. As listas de confiança são protegidas, mas um vírus feito contra este app poderia pedir ao Windows a chave delas, já que roda na mesma conta. Confira a lista na aba Ameaças de vez em quando.
- **Um teclado falso.** Ele digita em segundos, antes de qualquer aviso. Não ligue o que você achou.
- **O disco roubado.** O app não faz BitLocker. As senhas continuam cifradas, mas os outros arquivos não.
- **Antivírus.** O PC Cleaner procura sinais e avisa. Quem bloqueia vírus na hora é o antivírus, então mantenha um ligado.
- **DDoS grande.** Ele lota a internet antes de chegar ao PC.
- **Instalador sem assinatura.** O certificado é pago. Em troca, dá para conferir a origem com `gh attestation verify`.

## Teste de invasão

`npm run test:invasores` e `testes/telas/invasor.test.ts` repetem cada ataque a cada mudança. Cinco invasores inventados:

| Invasor                  | O que ele tem                                     | O que tenta                                                         |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------------------------- |
| Vírus sem permissão      | Roda na sua conta                                 | Virar administrador usando o app                                    |
| Vizinho ou site invadido | Escolhe o que chega pela rede                     | Nomes e respostas com código, gigantes ou malformadas               |
| Quem tomou a tela        | A janela do app                                   | Rodar código, sair do sandbox e mandar lixo para todas as operações |
| Quem mexe nas listas     | Uma extensão, um pendrive ou os arquivos do app   | Nomes que enganam, forjar confiança e trocar a chave das listas     |
| Ladrão de senhas         | O arquivo do cofre, uma cópia ou um CSV preparado | Abrir, adulterar, adivinhar e trocar as senhas                      |

## Analisadores

| Ferramenta              | Procura                                           | Onde roda             |
| ----------------------- | ------------------------------------------------- | --------------------- |
| Gitleaks                | Segredos em todos os commits                      | Pre-commit e pipeline |
| npm audit e OSV-Scanner | Falhas conhecidas nas dependências                | Pre-push e pipeline   |
| ESLint                  | Erros e código arriscado                          | Pre-commit e pipeline |
| Semgrep                 | Regras gerais e as deste projeto, em `.semgrep`   | Pipeline              |
| CodeQL                  | Caminhos de um dado externo até uma ação perigosa | Pipeline              |
| Trivy e Hadolint        | Imagens e Dockerfile                              | Pipeline              |
| Actionlint e Zizmor     | Erros e brechas nos workflows                     | Pipeline              |
| Dependabot              | Versões novas, uma vez por mês                    | GitHub                |

### O que ficou de fora, e por quê

| Ferramenta         | Motivo                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| OWASP ZAP          | Ataca sites e APIs pela rede. Aqui não há endereço para atacar. O papel dele é feito por `testes/telas`, que tenta furar a tela com o app aberto |
| Schemathesis       | Testa rotas de API, e não há rotas. O caos com sorteio faz o papel do fuzzing                                                                    |
| k6                 | Mede quantos usuários um servidor aguenta. Aqui há um só                                                                                         |
| Restauração mensal | Não há servidor. Restaurar é testado a cada mudança, com falhas sorteadas                                                                        |

## Avisar de uma falha

Veja [SECURITY.md](../SECURITY.md).
