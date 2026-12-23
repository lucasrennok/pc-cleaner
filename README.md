# PC Cleaner

App de Windows para o dia a dia: mostra o que ocupa espaço, limpa com backup, libera recursos para jogos, acompanha a temperatura, guarda senhas, procura sinais de vírus e confere firewall e rede. Nada é apagado sem você escolher e confirmar.

![Painel do app no tema escuro](recursos/tela-painel.png)

| Limpeza                                                      | Tema claro                                       |
| ------------------------------------------------------------ | ------------------------------------------------ |
| ![Aba Limpeza com itens marcados](recursos/tela-limpeza.png) | ![Painel no tema claro](recursos/tela-claro.png) |

![Aba Temperaturas com o gráfico da placa de vídeo e do processador](recursos/tela-temperaturas.png)

![Aba Otimização com o modo jogo](recursos/tela-otimizacao.png)

![Aba Segurança com controle remoto, câmera e microfone](recursos/tela-seguranca.png)

![Aba USB com um pendrive novo travado](recursos/tela-usb.png)

![Aba Rede com a medida da conexão](recursos/tela-rede.png)

As imagens usam dados inventados.

## O que faz

- **Painel:** o que fazer agora, em até três passos, e o espaço dos discos. Começa no modo simples, só com as abas do dia a dia. **Ctrl K** acha qualquer aba, e **O que é isso?** explica a que está aberta.
- **Limpeza:** temporários, caches do Windows, navegadores, ferramentas de programação e aplicativos, possíveis restos de programas e pastas vazias. Docker, WSL, máquinas virtuais e pacotes grandes do Python aparecem com o tamanho e o caminho para apagar no próprio programa.
- **Programas:** tamanho e último uso de cada um, com o desinstalador ao lado.
- **Inicialização:** ativa, desativa ou remove o que abre com o Windows, e acha as sobras dos programas que já saíram.
- **Extensões:** o que cada extensão do VS Code faz, quanto ocupa, se vale manter, se é segura e se há versão nova.
- **Discos:** maiores pastas e arquivos de todos os discos, e o que não pôde ser lido.
- **Registro:** entradas que apontam para arquivos que não existem mais.
- **Otimização:** modo jogo que fecha ou pausa o que você escolher e devolve tudo depois, plano de energia em uso e o recomendado, ajustes do Windows que podem voltar como eram, drivers, DLLs que faltam e dicas para o seu PC.
- **Temperaturas:** gráfico, mínima, média e máxima, ventoinha, limite de temperatura e teste de estresse.
- **Dados do PC:** peças, fabricantes e versões, sem números de série, e os problemas conhecidos dessas peças, com fonte e solução.
- **Integridade:** compara os arquivos do Windows e os drivers com a última vez, confere a assinatura da Microsoft e avisa se algum mudar sem explicação.
- **Senhas:** gerenciador criptografado, só neste PC. Importa do navegador ou de uma cópia sem duplicar nem trocar as suas, confere vazamentos e guarda códigos de recuperação, para riscar os usados.
- **Segurança:** controle remoto, programas de vigilância, mineração, procura por keylogger com um teste prático, quem usou a câmera e o microfone, e as defesas do Windows. Diz o que é conhecido e o que é suspeita. Só lê.
- **Ameaças:** procura sinais de vírus e rootkits, isola arquivos, aceita falsos positivos, pede uma verificação ao antivírus instalado e consulta o VirusTotal pelo código do arquivo.
- **Navegadores:** as extensões do Chrome, Edge, Brave, Vivaldi, Opera, Opera GX e Firefox, o que cada uma consegue ver e as que não vieram da loja.
- **USB e pendrives:** o que já foi ligado, com o nome que você der. Pendrive novo avisa e, com o app como administrador, fica travado até você desbloquear.
- **Firewall:** regras de cada programa, para limitar à rede privada, liberar na pública ou excluir com backup, endereços bloqueados e quem o Windows barrou.
- **Rede:** estabilidade da internet, quem está usando, quais aparelhos estão na sua rede, com apelido e aviso de quem é novo, cortar e devolver a internet de um programa, sinais de ataque, bloqueio de endereços e blindagem.
- **Atualizações:** Windows Update, programas pelo winget, em uma fila que não trava o app, e versões que perderam o suporte.
- **Vigia:** opcional. Fica ao lado do relógio e avisa de defesas desligadas, programas novos, downloads suspeitos, quedas de internet e sinais de ataque.
- **Notificações:** ficam no alto da janela até você apagar, e o clique leva ao item.
- **Backups:** mostra o que há em cada um, restaura e exclui. Os vencidos esperam a sua decisão.
- **Erros:** o que deu errado, em português, com o texto técnico e o log bruto.
- **Relatório:** salva tudo o que foi analisado em um arquivo HTML.

O que cada aba faz, botão por botão, está em [docs/funcionalidades.md](docs/funcionalidades.md).

## Como usar

### Pelo instalador

1. Abra a página de [versões](https://github.com/lucasrennok/pc-cleaner/releases) e escolha a mais recente.
2. Baixe o arquivo `PC-Cleaner-Instalador-<versão>.exe` e abra.

O instalador não é assinado, então o Windows pode mostrar um aviso. Para conferir se o arquivo saiu mesmo deste repositório:

```sh
gh attestation verify PC-Cleaner-Instalador-0.6.0.exe --repo lucasrennok/pc-cleaner
```

Se a versão ainda não tem o `.exe`, ele precisa ser gerado: em **Actions**, **Gerar instalador**, clique em **Run workflow**. Uns minutos depois ele aparece na página da versão e também no fim da página da execução, em **Artifacts**.

### Pelo código, no Windows

Precisa do Windows 10 ou 11 e do Node.js 22.18 ou mais novo.

```sh
npm install
npm start
```

### Em container

Precisa do Docker. Serve para conhecer o app e rodar os testes sem instalar nada. **O container não vê o seu Windows**, então o app abre com dados inventados. Para limpar o PC de verdade, use uma das opções acima.

```sh
docker compose up demo
```

Abra <http://localhost:6080/vnc_lite.html>. Só o seu PC consegue acessar.

| Comando                           | O que faz                                                   |
| --------------------------------- | ----------------------------------------------------------- |
| `docker compose up demo`          | Abre a demonstração no navegador                            |
| `docker compose run --rm testes`  | Roda todos os testes contra um Windows de mentira           |
| `docker compose run --rm analise` | Procura segredos, falhas em dependências e código arriscado |

## Para quem vai mexer no código

| Comando                  | O que faz                                                         |
| ------------------------ | ----------------------------------------------------------------- |
| `npm run demo`           | Abre com dados inventados, sem mexer no PC                        |
| `npm run verificar`      | Tipos, ESLint, formatação e testes                                |
| `npm run test:scripts`   | Scripts do PowerShell em um Windows de mentira. Precisa do `pwsh` |
| `npm run test:caos`      | Sorteia falhas, como disco cheio e PC desligando no meio          |
| `npm run test:telas`     | Usa o app na demonstração, como uma pessoa usaria                 |
| `npm run test:pessoas`   | Nove perfis de pessoa usam o app ao acaso, e as tarefas comuns    |
| `npm run test:invasores` | Repete os ataques do teste de invasão                             |
| `npm run test:mutacao`   | Estraga o código de propósito e vê se os testes percebem          |
| `npm run instalador`     | Gera o `.exe` na pasta `instalador`                               |

Os detalhes estão em [CONTRIBUTING.md](CONTRIBUTING.md), [docs/testes.md](docs/testes.md) e [docs/seguranca.md](docs/seguranca.md).

## Modo jogo

- Reconhece jogos da Steam, Epic, Xbox, Riot, GOG, Ubisoft, EA, Roblox, Minecraft e outros pela pasta. Os demais você marca uma vez.
- Dura até o jogo fechar ou pelo tempo que você escolher.
- O que foi mudado é gravado antes. Se o PC desligar no meio, o app desfaz na próxima abertura.
- Windows, antivírus, anti-cheat e programas de peças nunca são fechados. Um programa que pergunta se quer salvar fica aberto.

## Temperaturas e ventoinha

Mudar a ventoinha, usar o limite e fazer o teste de estresse exigem o app aberto como administrador **e** a senha mestra.

| Leitura ou controle      | De onde vem                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Placa de vídeo           | Driver da NVIDIA (NVML), o contador do Windows que aparece no Gerenciador de Tarefas (também AMD e Intel) ou o sensor do notebook |
| Processador              | MSI Afterburner aberto, notebook com o Control Center 3 instalado, ou, por último, o sensor aproximado do Windows                 |
| Ventoinha                | Depende da marca. Veja a tabela abaixo                                                                                            |
| Limite do processador    | Plano de energia do Windows                                                                                                       |
| Limite da placa de vídeo | Clock máximo, nas placas que aceitam                                                                                              |

O app reconhece sozinho o que dá para controlar:

| PC                               | O que dá para fazer                   | Precisa de                                |
| -------------------------------- | ------------------------------------- | ----------------------------------------- |
| Clevo, Gigabyte G5 e parecidos   | Qualquer velocidade                   | Control Center 3 instalado, mesmo fechado |
| ASUS                             | Qualquer velocidade                   | Driver da ASUS, que já vem no notebook    |
| Dell G e Alienware               | Somar velocidade à que o notebook usa | Nada além do app como administrador       |
| Acer Nitro e Predator            | Qualquer velocidade                   | Nada além do app como administrador       |
| Lenovo Legion, HP OMEN e Victus  | Ligar no máximo ou deixar automático  | Nada além do app como administrador       |
| Placa NVIDIA de mesa             | Qualquer velocidade                   | Driver da NVIDIA                          |
| Outros, e ventoinhas de gabinete | Só ler, quando o PC informa           | O app explica o motivo                    |

Só o caminho do Clevo foi usado em um notebook de verdade. Os outros seguem os comandos de projetos abertos de cada marca, citados em [`src/ps/marcas.ps1`](src/ps/marcas.ps1), e foram testados com notebooks simulados. Se um modelo recusar, o app avisa e devolve o controle.

- Em notebooks Clevo, como o Gigabyte G5, o app fala com o hardware pela mesma biblioteca do Control Center 3 (`InsydeDCHU.dll`). Ele precisa estar instalado, mas não aberto. Ler funciona sem administrador. A biblioteca só é usada da pasta protegida onde o Control Center instala e com assinatura válida.
- Em notebooks com duas placas, a da NVIDIA desliga quando ninguém usa, e aí não há temperatura para ler. O app mostra "Dormindo".
- O app não instala driver próprio. Os que esse tipo de programa costuma usar, como o WinRing0, têm uma [falha conhecida](https://support.microsoft.com/windows/microsoft-defender-antivirus-alert-vulnerabledriver-winnt-winring0-eb057830-d77b-41a2-9a34-015a5d203c42). Por isso ele também não faz undervolt.
- A ventoinha nunca fica abaixo de 30% e vai a 100% acima de 90 °C.
- Se o app fechar, travar ou perder a leitura, a ventoinha e o clock voltam ao automático. Depois de um travamento, o limite do processador volta quando o app abrir de novo.
- Se o notebook ignorar o comando, o app percebe, desiste e diz qual programa aberto deve estar no comando, como o Control Center.
- O teste de estresse para na temperatura escolhida, se um sensor falhar ou ao fim do tempo.

## Senhas

- As contas são cifradas com AES-256-GCM por uma chave aleatória. A senha mestra protege essa chave com scrypt (128 MB por tentativa).
- Na primeira abertura, o app sorteia um código de 125 bits para você anotar. Ele só é aceito depois que você digita o último bloco, e nunca é gravado.
- **Não existe recuperação.** Sem a senha mestra, as contas não abrem.
- Tranca sozinho depois de 10 minutos sem uso, ou ao fechar a janela. Cinco erros seguidos fazem esperar.
- Com as senhas à vista, a janela não aparece em capturas, gravações nem transmissões. Nas outras abas, ou trancado, volta a aparecer.
- A Vigia só confere senhas se você deixou aberto, e isso não segura o cofre aberto.
- Juntar uma cópia soma as contas. Nenhuma senha sua é trocada, e contas idênticas não se repetem.
- A senha copiada não entra no histórico do Windows (Win+V) e some em 30 segundos.
- Isso protege o arquivo. Não protege de um vírus que já esteja no PC enquanto as senhas estão abertas.

A **cópia automática** guarda uma cópia criptografada em outro disco ou pendrive a cada mudança. Ficam as 10 últimas, e só abrem com a senha mestra.

## O que sai para a internet

O app não abre nenhuma porta e não tem servidor, conta nem coleta de dados. Ele só acessa:

| Quem                                                                                 | Quando                                                                     | O que envia                                                               |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| GitHub                                                                               | Ao abrir e a cada 12 horas, para saber se há versão nova. Dá para desligar | Nada além do pedido                                                       |
| `1.1.1.1` e `8.8.8.8`                                                                | Aba Rede e Vigia, para medir a conexão                                     | Ping e uma consulta de DNS                                                |
| Windows Update e winget                                                              | Abas Atualizações e Otimização, e Vigia                                    | O que o Windows já envia                                                  |
| [endoflife.date](https://endoflife.date)                                             | Aba Atualizações e Vigia                                                   | Só o nome da ferramenta, como `python`                                    |
| Loja do VS Code                                                                      | Aba Extensões                                                              | O nome das extensões instaladas                                           |
| Have I Been Pwned (consulta gratuita de senhas)                                      | Quando você confere senhas, e a Vigia com as senhas abertas                | 5 caracteres do código da senha, nunca ela                                |
| XposedOrNot (vazamentos de e-mail, porque no Have I Been Pwned essa consulta é paga) | Quando você confere um e-mail, e a Vigia uma vez por semana                | O e-mail que você digitou                                                 |
| VirusTotal, AbuseIPDB e sites de drivers                                             | Só quando você clica. Abrem no navegador                                   | O código do arquivo ou o IP. Nunca o arquivo                              |
| [RDAP](https://rdap.org) e DNS                                                       | Aba Firewall, para até 10 endereços da internet que o firewall barrou      | O endereço IP de quem tentou entrar                                       |
| GitHub do PresentMon, da Intel                                                       | Só na primeira medição de FPS, se você ligar o medidor                     | Nada além do pedido. O arquivo só é usado se o código dele for o esperado |
| Google                                                                               | Só no botão Pesquisar da aba Segurança                                     | O nome do programa                                                        |

## Como o backup funciona

- Arquivos são **movidos** para `%LOCALAPPDATA%\PC Cleaner\backups`. Os de outros discos vão para `<disco>\.pc-cleaner-backups`, no próprio disco. Por isso, o espaço só é liberado quando o backup é excluído.
- Caches que os programas recriam podem ser apagados sem backup, se você marcar essa opção na confirmação.
- Restaurar nunca passa por cima de um arquivo novo: a cópia antiga continua no backup.
- Extensões voltam na mesma versão. Entradas do registro voltam como eram.
- **Programas desinstalados não voltam pelo backup.** Ele guarda só o nome e a versão, para você instalar de novo.

## Proteções

- Pastas do Windows, `Program Files`, suas pastas pessoais e chaves SSH são barradas em um só lugar do código, [`src/main/protecao.ts`](src/main/protecao.ts), que vale para qualquer operação.
- Cookies, senhas, histórico e favoritos dos navegadores nunca entram na limpeza. O navegador precisa estar fechado.
- Links e atalhos de pasta não são seguidos.
- Drivers, componentes do Windows e antivírus ficam escondidos em Programas, a não ser que você mude isso nas configurações.
- A tela só envia identificadores. Caminhos e comandos vêm sempre da última análise.

## Onde ficam os arquivos

| O quê                          | Onde                                      |
| ------------------------------ | ----------------------------------------- |
| Configurações, backups e erros | `%LOCALAPPDATA%\PC Cleaner`               |
| Notificações                   | `%LOCALAPPDATA%\PC Cleaner\eventos.jsonl` |
| Senhas, cifradas               | `%LOCALAPPDATA%\PC Cleaner\senhas.cofre`  |
| Log                            | `%LOCALAPPDATA%\PC Cleaner\logs.txt`      |
| Relatórios                     | `Documentos\PC Cleaner`                   |

O relatório e o log têm nomes de programas e pastas do seu PC. Cuidado ao compartilhar.

## Código

| Pasta               | Conteúdo                                         |
| ------------------- | ------------------------------------------------ |
| `src/main`          | Análises, backup e proteções (Electron e Node)   |
| `src/ps`            | Scripts do PowerShell que leem e mudam o Windows |
| `src/tela`          | Interface em React                               |
| `src/compartilhado` | Tipos usados pelos dois lados                    |
| `testes`            | Testes automáticos                               |
| `docker`            | Demonstração, testes e analisadores em container |
| `ferramentas`       | Versão automática e analisadores de segurança    |
| `docs`              | Funcionalidades, segurança, testes e publicação  |
| `.github/rulesets`  | Regras de proteção das branches, para importar   |

## Licença

Copyright (C) 2026 lucasrennok

O PC Cleaner é software livre, sob a [GNU GPL versão 3](LICENSE). Você pode usar, estudar, mudar e distribuir. Quem distribuir uma versão, mudada ou não, precisa manter este aviso e a mesma licença, e dar acesso ao código. Ele vem **sem nenhuma garantia**.

As bibliotecas, a fonte e os ícones que vão dentro do app têm licenças próprias, todas compatíveis. O arquivo `LICENCAS-DE-TERCEIROS.txt` é gerado junto com o app e vai no instalador.
