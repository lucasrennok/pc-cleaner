# Funcionalidades

Em todas as abas valem três regras: a análise só lê, nada vem marcado, e tudo que apaga algo pede confirmação. As tabelas ordenam por qualquer coluna, clicando no título, e as partes grandes de cada aba recolhem.

Uma operação só espera outra que mexa na mesma coisa. Dá para limpar o registro enquanto um programa atualiza.

## Limpar

| Aba           | O que mostra                                                                                                                   | O que faz                                                  | Volta atrás?                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ----------------------------------------- |
| Limpeza       | Temporários, caches, restos de programas e pastas vazias. Docker, WSL, máquinas virtuais e pacotes do Python, só com o caminho | Move para um backup, ou apaga caches de vez se você marcar | Sim, menos os caches apagados de vez      |
| Programas     | Tamanho e último uso                                                                                                           | Abre o desinstalador do próprio programa                   | Não. O backup guarda só o nome e a versão |
| Inicialização | O mesmo do Gerenciador de Tarefas, com as sobras de programas que já saíram                                                    | Desativa ou remove a sobra                                 | Sim                                       |
| Extensões     | O que cada extensão do VS Code faz, quanto ocupa, alertas de segurança e versão nova                                           | Remove e atualiza                                          | Sim, na mesma versão                      |
| Discos        | Maiores pastas e arquivos de cada disco, e a lista do que não pôde ser lido                                                    | Move arquivos para um backup                               | Sim                                       |
| Registro      | Entradas que apontam para o que não existe mais                                                                                | Remove                                                     | Sim                                       |

## Desempenho

**Otimização**

- _Modo jogo:_ fecha, deixa por último ou pausa o que você escolher, e devolve tudo quando o jogo fecha ou no tempo marcado. Pode ligar sozinho.
- _Quem está pesando agora:_ processador e memória de cada programa, com uma dica do que fazer.
- _Ajustes do Windows:_ gravação do Xbox, Modo de Jogo, plano de energia, apps em segundo plano, transparências, agendamento de GPU e serviços. Cada um vale só no jogo ou de vez, e volta como era.
- _Drivers e DLLs:_ peças com problema, drivers novos no Windows Update, DLLs que os jogos pedem e lembrete do driver da placa de vídeo. O lembrete pode ser pausado por 60 dias ou desligado.
- _Dicas:_ tela abaixo da taxa que aceita, memória em um pente só ou abaixo da velocidade.

**Temperaturas**

- Placa de vídeo, processador, ventoinhas, uso, consumo e clock, com gráfico de 10 minutos a 7 dias e mínima, média e máxima.
- _Ventoinha:_ automática, conforme a temperatura, fixa ou no máximo.
- _Limite:_ ao esquentar, diminui o processador, a placa de vídeo ou acelera a ventoinha. Solta quando esfria.
- _Teste de estresse:_ de 1 a 10 minutos, para sozinho na temperatura escolhida.
- Undervolt não é feito aqui: o app indica o MSI Afterburner.

Ventoinha, limite e teste exigem administrador e a senha mestra.

**Dados do PC**

- _Peças:_ fabricantes e versões, sem números de série, para poder compartilhar.
- _Problemas conhecidos:_ falhas publicadas das peças deste PC, de segurança, físicas, de fábrica ou de programa. Cada uma diz o que afeta, o que fazer e onde ler.

## Proteger

| Aba          | O que faz                                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Senhas       | Guarda contas criptografadas, gera senhas, avisa das fracas, repetidas e vazadas, importa do navegador, salva e abre cópias                                                                                 |
| Segurança    | Mostra controle remoto, vigilância, mineração, filtros de teclado e quem usou câmera e microfone. Confere antivírus, firewall, UAC, acesso remoto, arquivo hosts, proxy, certificados, portas e mais. Só lê |
| Navegadores  | Extensões de cada navegador, o que conseguem ver e quais não vieram da loja. Só lê, e ensina a tirar                                                                                                        |
| USB          | O que está ligado, o que já passou e o que é novo. Trava pendrive novo até você permitir                                                                                                                    |
| Ameaças      | Procura sinais de vírus e rootkits, isola arquivos, marca falso positivo, pede uma verificação ao antivírus e consulta o VirusTotal pelo código do arquivo                                                  |
| Firewall     | Regras de cada programa, com o que merece atenção. Liga, desliga, limita à rede privada, mostra quem foi bloqueado e quem o Windows barrou                                                                  |
| Rede         | Estabilidade, quem usa a internet, sinais de ataque, bloqueio de endereço, corte da internet de um programa e blindagem                                                                                     |
| Atualizações | Windows Update, programas pelo winget e ferramentas sem suporte, como versões antigas do Python e do Java                                                                                                   |
| Notificações | No alto da janela. Lidas e não lidas, ficam até você apagar, e o clique leva ao item                                                                                                                        |
| Vigia        | Repete as verificações de tempos em tempos e avisa                                                                                                                                                          |

### Inicialização

| Botão     | O que acontece                                | Como voltar        |
| --------- | --------------------------------------------- | ------------------ |
| Desativar | Continua na lista, mas não abre com o Windows | Ativar             |
| Ativar    | Volta a abrir com o Windows                   | Desativar          |
| Remover   | Sai da lista. O programa continua instalado   | Restaurar o backup |

### Keyloggers

A aba Segurança olha os drivers do teclado, as bibliotecas que entram em vários programas, quem recebe a senha do Windows, os scripts abertos que leem o teclado e os programas sem janela e sem assinatura que sabem fazer isso.

O **teste da isca** é prático: você digita uma palavra sorteada, e o app procura essa palavra nos arquivos que mudaram nesse tempo. Quem tiver ela guardada está gravando o teclado. Um keylogger que cifra o que grava, ou que só envia pela internet, pode escapar.

### O quanto desconfiar

| Etiqueta                                  | Quer dizer                                                 |
| ----------------------------------------- | ---------------------------------------------------------- |
| Programa conhecido, não é vírus           | Tem uso legítimo, como o AnyDesk. Confira se foi você      |
| Suspeita, vale pesquisar para ter certeza | Faz algo que um invasor faria, mas programas comuns também |
| Típico de invasor                         | Raramente tem motivo bom                                   |

**Eu conheço** tira o item da lista, com uma nota sua. Com assinatura digital, vale enquanto o dono e a pasta forem os mesmos. Sem assinatura, vale só para aquele arquivo exato.

### Integridade

Na primeira vez, o app anota o código SHA-256 de cada arquivo. Depois, compara.

| Grupo                          | O que tem                                                         | Quando avisa                                                  |
| ------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| Arquivos do sistema            | Núcleo do Windows, tela de entrada e todos os drivers             | Assinatura inválida, trocada, ou que deveria ser da Microsoft |
| Arquivos que quase nunca mudam | hosts, perfis do PowerShell, chaves de SSH e os que você escolher | Qualquer mudança, até você clicar em **Eu conheço**           |

- Uma atualização normal troca o arquivo, mas o novo também vem assinado. Por isso ela aparece como **Atualizado**, sem alarme.
- **Eu conheço** vale só para aquele conteúdo exato.
- Um rootkit já ativo pode enganar qualquer programa que rode dentro do Windows. A aba mostra como verificar com o Windows fechado no antivírus deste PC.

### Aparelhos na rede

- Mostra IP, MAC, fabricante, nome, modelo e o tipo provável, que é um palpite.
- **Escanear** olha as portas TCP do aparelho escolhido, só quando você pede. A verificação simples tenta 27 portas comuns, e a completa, todas as 65.535.
- **Não reconheço** deixa o aparelho em vermelho e ensina a bloquear no roteador. O app não derruba ninguém da rede.
- Cada rede tem a sua lista, e ela fica cifrada com a sua conta do Windows.

### Senha mestra esquecida

Ninguém consegue recuperar a senha. **Esqueci a senha mestra** começa um gerenciador vazio, só com o app aberto como administrador e com a palavra APAGAR digitada. O cofre antigo fica guardado por 30 dias, ainda trancado, e volta se você lembrar a senha dele.

### Cópia automática das senhas

- Na aba Senhas, escolha uma pasta em outro disco ou pendrive. A cada mudança o app guarda uma cópia, e ficam as 10 últimas.
- Sem o pendrive, o app tenta de novo sozinho e avisa depois de 3 dias.
- Trocar a senha mestra apaga as cópias que abriam com a antiga.

### Códigos de recuperação

- São os que o site dá para entrar sem o celular. Cole a lista, e marque cada um que usar: ele fica riscado.
- Ficam no mesmo cofre das senhas e vão junto nas cópias.
- Os números que mudam a cada 30 segundos não ficam aqui. Se ficassem, quem abrisse o cofre teria as duas chaves. Use um app no celular, como Google Authenticator, Microsoft Authenticator, 2FAS ou Ente Auth.

### Extensões do navegador

| Etiqueta   | Quer dizer                                                                     |
| ---------- | ------------------------------------------------------------------------------ |
| Estranha   | Não veio da loja e lê o que você faz nos sites, ou foi imposta por um programa |
| Confira    | Não veio da loja, mas pode pouco                                               |
| Pode muito | Veio da loja e vê todos os sites. É comum em bloqueador de anúncio             |
| Pode pouco | Veio da loja e pede pouco                                                      |

O app não lê histórico, senhas nem favoritos. Com a Vigia ligada, avisa quando aparece uma extensão nova.

### USB e pendrives

| O que foi ligado | Sem administrador | Com administrador                            |
| ---------------- | ----------------- | -------------------------------------------- |
| Pendrive novo    | Avisa             | Avisa e trava até você clicar em Desbloquear |
| Teclado ou mouse | Avisa             | Avisa. Nunca trava                           |
| Celular          | Avisa             | Avisa. Nunca trava                           |
| Já confiável     | Nada              | Nada                                         |

- O aviso e a trava precisam da Vigia ligada. O que já estava ligado na primeira vez conta como seu.
- Teclado que também se diz pendrive ou placa de rede, ou feito com placa programável, aparece como suspeito. É assim que funciona um pendrive que digita comandos sozinho.
- Um teclado falso digita em segundos. O aviso ajuda a perceber, mas não impede.
- O Windows pode abrir o pendrive por um instante antes da trava. Por isso o app também confere se a reprodução automática está desligada.
- Ao sair do app, tudo o que ele travou é solto.

### Suporte do Windows

A aba Segurança diz até quando a sua versão recebe correções. No Windows 10, elas acabaram em 14/10/2025, e só continuam, até 12/10/2027, para quem se inscreveu no ESU. O app confere a inscrição.

### Criptografia do disco

O PC Cleaner não faz BitLocker. As desvantagens pesaram: quem perde a chave de recuperação perde os arquivos, e o disco pode ficar mais lento. Se quiser criptografar o disco, há outras opções no mercado.

### Modo simples, busca e temas

- O **modo simples** mostra só as abas do dia a dia. As outras continuam na busca. Quem já usava o app continua com tudo à vista.
- **Ctrl K** procura pelo que você quer fazer, como "senha" ou "pendrive".
- Temas claro, escuro, igual ao do Windows e alto contraste, com cinco cores de destaque.

### Ponto de restauração

- Antes de mexer no registro ou em um ajuste do sistema, o app pede um ponto ao Windows, além do backup dele. Precisa de administrador e da Proteção do Sistema ligada. O Windows cria no máximo um por dia.

### Tamanho do texto

- De 90% a 150% nas Configurações, ou com Ctrl e as teclas + e -. Ctrl 0 volta ao normal.

### Medidor de FPS

- Vem desligado. Usa o PresentMon, da Intel, que lê os avisos do Windows e não entra no jogo.
- Mostra a média, a média dos piores 1% e as travadinhas por minuto, antes e depois de um ajuste.
- Diferença menor que 4% conta como nenhuma, porque duas medições iguais já variam isso.

### Firewall

- **Excluir** uma regra guarda um backup. Se ela permitia conexões, o Windows costuma perguntar de novo quando o programa precisar.
- **Liberar na rede pública** pede confirmação.
- **Cortar internet**, na aba Rede, cria regras do app. **Voltar internet**, na mesma aba, tira só essas.

### Tentativas barradas

A lista vem do registro do firewall do Windows, separada em **Da sua rede** e **Da internet**. Tudo ali já foi barrado.

| O que mostra                                                    | De onde vem                                              |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| Quantas vezes, primeira e última vez, portas e o que parece ser | Registro do firewall                                     |
| MAC                                                             | Tabela de vizinhos do Windows, só para a sua rede        |
| Fabricante da placa de rede                                     | Tabela dentro do app, sem perguntar a nenhum site        |
| Nome e modelo                                                   | O que o aparelho responde na rede (DNS, NetBIOS e UPnP)  |
| Dono e país do endereço                                         | Cadastro público de endereços (RDAP), só para a internet |

- O endereço na rede pode mudar de aparelho. O nome é de quem está usando ele **agora**.
- Celulares costumam inventar um MAC em cada Wi-Fi, e aí não dá para saber o fabricante.
- Um endereço que parece da internet, mas é um da sua rede escrito ao contrário, aparece com esse aviso.

### Links que abrem duas vezes

Cada página aberta fica anotada em `logs.txt`. Se lá aparece uma vez e o navegador abriu duas, a repetição é do navegador. Em **Configurações > Abrir páginas em**, dá para usar o Edge só no app.

### Atualizações em fila

- Os programas marcados entram em uma fila e atualizam um por vez, mesmo com a janela fechada.
- Cada um mostra se está baixando ou instalando, há quanto tempo, e o log.
- **Ver origem** mostra quem publica, o endereço do arquivo e o código que ele precisa ter. O winget recusa um arquivo com código diferente, e o app se recusa a atualizar se o catálogo não for o da Microsoft.
- **Pular** para o programa e segue para o próximo. Se ainda estava baixando, nada mudou. Se já instalava, o app confere o que ficou e, se o programa sumiu, instala de novo a versão antiga.
- Um instalador aberto como administrador pode continuar na tela depois de pulado. Feche pela janela dele.

### Falso positivo

A exceção vale para o conteúdo exato do arquivo e para os sinais que você viu. Se o arquivo for trocado, ou se surgir outro sinal, ele volta para a lista. Por isso, um rootkit não se esconde atrás de um nome já aceito.

Só vale o que você marcou no app. Se um programa escrever na lista por conta própria, o item é recusado e aparece como suspeito, com o caminho e se há um programa com esse nome em execução. Os itens de antes da versão 0.8 pedem a sua confirmação uma vez.

### Endereços bloqueados

Quem a Vigia ou você barrar aparece na aba Firewall. **Liberar** solta. **Foi engano** solta e impede que a Vigia barre de novo. O endereço continua na lista por 30 dias, para dar para bloquear outra vez.

### O que a Vigia percebe

- Firewall ou antivírus desligado, DNS fixo trocado, arquivo hosts ou proxy mudado e administrador novo.
- Programa que passa a aceitar conexões de fora.
- Programa, serviço ou tarefa nova, e o que passa a abrir com o Windows. Um programa antigo que some e volta em uma atualização não conta como novo.
- Programa baixado com sinais suspeitos.
- Controle remoto, mineração, filtro de teclado novo, e programa que usa a câmera ou o microfone pela primeira vez.
- E-mail em vazamento novo, uma vez por semana.
- Internet instável e sinais de ataque. Se você ligar, bloqueia a origem por 1 hora.
- Atualização importante pendente.
- Pendrive, teclado ou outro aparelho novo no USB, e extensão nova no navegador.
- Algo que tentou entrar sozinho na lista de falsos positivos.
- Disco que avisou que vai falhar, SSD com 80% ou mais da vida útil gasta e erros de leitura aumentando.

As verificações diárias e semanais lembram quando rodaram, mesmo que o app feche. Aparelhos novos só são procurados nas redes onde você já procurou, para o app não sair perguntando no Wi-Fi da faculdade ou do trabalho.

## Segundo plano

| O que está ligado                      | Ao fechar a janela                                       |
| -------------------------------------- | -------------------------------------------------------- |
| Só ficar ao lado do relógio (o padrão) | Continua aberto, sem verificar nada                      |
| Nada, com essa opção desligada         | O app fecha                                              |
| Vigia, com as partes que quiser        | Continua verificando no ritmo escolhido                  |
| Perceber jogos                         | Continua olhando só a janela da frente                   |
| Ventoinha ou limite valendo            | Continua, porque precisa medir. Ao sair, volta ao normal |

Para sair de vez, use **Sair do app** no menu, ou clique com o botão direito no ícone ao lado do relógio. A opção de fechar junto com a janela está em Configurações.

## Versão nova

Quando sai uma versão, aparece um aviso no menu e um ponto no ícone do app, na barra de tarefas e ao lado do relógio. O app só abre a página: quem baixa e instala é você.
