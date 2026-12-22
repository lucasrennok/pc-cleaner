# Testes

Nenhum teste mexe no PC de quem roda. Os que precisam do Windows usam um de mentira, e os que mudam um Windows de verdade se recusam a rodar fora da máquina descartável do GitHub.

| Tipo                | Comando                | Como funciona                                                                                                  |
| ------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| Unidade e regressão | `npm test`             | Uma pasta temporária faz o papel do disco. Todo defeito corrigido ganha um teste                               |
| Scripts             | `npm run test:scripts` | Roda os `.ps1` reais no PowerShell 7, com registro, serviços, firewall e ventoinha trocados por versões falsas |
| Caos                | `npm run test:caos`    | Sorteia falhas e confere uma regra no fim                                                                      |
| Telas               | `npm run test:telas`   | Abre o app na demonstração e usa como uma pessoa. No Linux: `xvfb-run -a npm run test:telas`                   |
| Mutação             | `npm run test:mutacao` | O Stryker estraga o código e vê se algum teste percebe. Leva uns 10 minutos                                    |
| Windows real        | Só na pipeline         | Lê e muda um Windows do GitHub com o PowerShell 5.1                                                            |

## O cofre de senhas

Os testes atacam o arquivo como um invasor faria: mudam cada parte dele, trocam uma pela outra, encurtam o selo, enfraquecem os números do scrypt e usam cópias falsas. Depois de usar todas as funções, procuram as senhas em texto, base64 e hexadecimal em todos os arquivos do app.

## Engenharia do caos aqui

Em um servidor, o caos derruba máquinas. Em um app local, as falhas são outras:

| O que falha                                                       | O que precisa continuar valendo                                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| Arquivo em uso ou PC desligando durante o backup                  | Cada arquivo existe uma vez, e restaurar devolve todos              |
| Sensor some, notebook ignora o comando ou o Windows recusa        | A ventoinha nunca fica lenta com o PC quente, e tudo volta ao sair  |
| App fecha no meio do modo jogo                                    | O Windows volta a ser o que era na próxima abertura                 |
| Disco cheio ao salvar uma senha                                   | O arquivo antigo ou o novo, nunca um quebrado                       |
| 60 operações disputando as mesmas áreas (deadlock e starvation)   | Todas terminam, nunca duas na mesma área, e ninguém passa na frente |
| Instalador que nunca termina, falha ou some, com a pessoa pulando | A fila chega ao fim, um por vez                                     |

Cada rodada parte de uma semente. Se falhar, a mensagem mostra qual, e dá para repetir igual:

```sh
CAOS_SEMENTE=12345 CAOS_RODADAS=1 npm run test:caos
```

No PowerShell: `$env:CAOS_SEMENTE=12345; $env:CAOS_RODADAS=1; npm run test:caos`.
