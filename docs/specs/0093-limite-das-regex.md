# 0093: custo limitado nas regras com expressão regular

- **Issue:** #93
- **Situação:** implementada

## Problema

Uma regra com expressão regular podia tomar tempo demais na importação e deixar a API sem responder.

## Proposta

- Na validação, calcular um teto de caminhos do padrão (`services/regex_cost.py`) e recusar o que passar do
  limite. Vale para criar, editar, testar e para as regras já gravadas.
- Uma regex lê só os primeiros 300 caracteres do texto (inclusive para `$`). Os outros operadores leem tudo.
- As rotas de importação viram `def`, para o trabalho sair do loop do servidor.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Padrões comuns: alternativas, `\b`, `^`, `$`, classes, até dois trechos abertos, olhar adiante | aceitos |
| Repetição sobre um grupo que casa de mais de um jeito, três trechos abertos, muitas alternativas em sequência | recusados (422) |
| Referência a um grupo anterior | recusada |
| Regra recusada que já está no banco | ignorada, com aviso na prévia, na reaplicação e na tela Regras |
| Regras padrão e de pessoas conhecidas | aceitas (há teste) |

## Dados que já existem

Nada é apagado. Uma regra que passe do limite continua salva e aparece com o problema na tela Regras.

## Alternativas descartadas

- Pacote `regex` com tempo limite: dependência nova, e um limite por tempo pode dar resultados diferentes na
  prévia e na confirmação.
- Avaliar num processo separado: muito mais código para um app de uma pessoa.

## Em aberto

- O teto é conservador: pode recusar uma regra que na prática seria rápida.
- Ele limita cada comparação, não o tempo total de um arquivo muito grande.
- `re._parser` é interno do Python. O uso está isolado num módulo, e o que ele não conhece é recusado.
