# Branches, versões e instalador

## Caminho de uma mudança

1. Trabalhe na `dev`, ou em uma branch que saia dela.
2. Ao enviar para a `dev`, rodam os workflows **Qualidade** e **Segurança**.
3. Abra um pull request da `dev` para a `main`. Ele só pode ser aceito com tudo verde.
4. Ao entrar na `main`, o workflow **Nova versão** lê os commits, decide o número, cria a tag e publica a lista do que mudou.
5. Quando quiser o `.exe`, vá em **Actions**, **Gerar instalador**, **Run workflow**.

O app avisa quem usa assim que a versão é publicada. Por isso, vale gerar o instalador logo em seguida.

## Como o número é escolhido

| Commits desde a última versão                           | Exemplo                                           |
| ------------------------------------------------------- | ------------------------------------------------- |
| Algum `feat:`                                           | 0.4.0 vira 0.5.0                                  |
| Só `fix:`, `perf:` ou `refactor:`                       | 0.4.0 vira 0.4.1                                  |
| Mudança que quebra algo (`feat!:` ou `BREAKING CHANGE`) | 0.4.0 vira 0.5.0. Depois da 1.0, 1.4.0 vira 2.0.0 |
| Só `docs:`, `test:`, `ci:`, `build:` ou `chore:`        | Não publica                                       |

O número do `package.json` vale se estiver à frente do publicado. Para escolher o próximo, mude ele com `npm version 0.8.0 --no-git-tag-version`. Se ficar para trás, quem decide são os commits, pela tabela acima.

## Regras das branches

Os arquivos em [`.github/rulesets`](../.github/rulesets) são importados em **Settings**, **Rules**, **Rulesets**, **New ruleset**, **Import a ruleset**.

| Arquivo        | O que faz                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `main.json`    | Só entra por pull request, com os cinco testes verdes. Sem force push e sem apagar                   |
| `dev.json`     | Aceita push direto. Sem force push e sem apagar                                                      |
| `versoes.json` | Uma tag de versão publicada não muda nem some, para ninguém trocar o código de uma versão já baixada |

Importe **depois** do primeiro push, porque a `main` passa a recusar push direto. Em repositório privado, o GitHub só aplica essas regras em planos pagos.
