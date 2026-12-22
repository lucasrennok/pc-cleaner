# Como contribuir

```sh
npm install
npm run demo
```

A demonstração usa dados inventados e não mexe no PC.

## Antes de enviar

O Git roda isto sozinho, depois do `npm install`:

| Quando      | O que                                                                   |
| ----------- | ----------------------------------------------------------------------- |
| No commit   | ESLint e Prettier nos arquivos mudados, e Gitleaks se estiver instalado |
| Na mensagem | [Conventional Commits](https://www.conventionalcommits.org/pt-br)       |
| No push     | Tipos, regras, testes e `npm audit`                                     |

Mensagens curtas, uma mudança por commit: `feat: mostra a saúde da bateria`. Elas viram a lista de novidades da versão. Não use `@palavra`, porque o GitHub avisa a pessoa com esse nome.

## Regras do código

- Nada apaga ou muda o Windows sem confirmação, backup e um jeito de voltar.
- Caminhos e comandos nunca vêm da tela.
- Todo caminho que o app apaga passa por `protecao.ts`.
- Os scripts em `src/ps` usam só ASCII e funcionam no PowerShell 5.1.
- Nenhum segredo, nome de usuário ou dado de PC no repositório. Os exemplos usam a Ana e endereços de documentação, como `203.0.113.9`.
- Um defeito corrigido vem com um teste que falhava antes.

Enviar uma mudança e publicar uma versão: [docs/publicacao.md](docs/publicacao.md).
