# Specs

Uma spec é um texto curto, escrito **antes do código**, que diz o que vai mudar e como saber que deu
certo. Serve para errar barato: trocar um parágrafo custa menos que refazer uma migração.

## Quando escrever

Escreva se a mudança:

- cria ou altera tabela, coluna ou dado já gravado;
- muda como dinheiro, data de caixa ou "o que é gasto" são calculados;
- cria ou muda um endpoint da API;
- lê um formato de arquivo novo ou fala com um serviço externo.

Fora disso (correção pontual, texto, estilo, teste), a issue basta.

## Como

1. Copie [`MODELO.md`](MODELO.md) para `NNNN-nome-curto.md`, em que `NNNN` é o número da issue.
2. Abra a spec no mesmo PR do código, no primeiro commit, ou num PR só dela se houver dúvida a resolver.
3. Mudou de ideia no meio? Atualize a spec no mesmo PR.
4. Depois do merge ela vira registro histórico. Uma decisão nova ganha outra spec, com link para a antiga.

Regras permanentes do projeto ficam no [`CLAUDE.md`](../../CLAUDE.md), não aqui.
