# Como contribuir

As regras de código, dinheiro, datas e privacidade estão no [`CLAUDE.md`](CLAUDE.md) e valem para pessoas
e para agentes. Para instalar e rodar, veja o [README](README.md#como-rodar).

## Fluxo

**issue → spec (se precisar) → branch → PR → merge → changelog**

1. **Issue:** descreva o problema e os critérios de aceite.
2. **Spec:** obrigatória quando mexe em banco, regra de dinheiro, API ou formato de arquivo. Veja
   [`docs/specs/`](docs/specs/README.md).
3. **Branch:** saia da `main` atualizada.
4. **PR:** pequeno, com um assunto só. Preencha o modelo e feche a issue com `Closes #N`.
5. **Merge:** só com o CI verde e a branch atualizada com a `main`.

## Branches

`tipo/descricao-curta`, em minúsculas, sem acento e com hífens: `feat/fixed-expenses`, `fix/chart-caption`.

Tipos: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

## Commits e título do PR

[Conventional Commits](https://www.conventionalcommits.org/pt-br/), com o assunto em minúscula e sem ponto
final:

```
feat(backend): importar extrato do Banco Inter
fix: não contar pagamento de fatura duas vezes
feat!: trocar o formato do CSV do relatório
```

O escopo é opcional (`backend`, `frontend`, `deps`). O `!` avisa que algo deixa de ser compatível. O título
do PR segue a mesma regra, porque vira a mensagem do merge.

## Regras da `main`

- Nada entra sem PR, nem do dono do projeto. Não há aprovação obrigatória, porque há um mantenedor só.
- O check **CI Success** precisa estar verde. Ele reúne todos os outros.
- A branch precisa estar atualizada. Dois PRs verdes podem quebrar juntos, por exemplo se cada um criar a
  sua migração a partir da mesma anterior.
- Sem force push e sem apagar a `main`.
- O merge é por *merge commit*: os commits do PR são preservados, então cada um deve fazer sentido sozinho.

## Dados reais

O repositório é público e o app lida com extratos bancários. Nunca versione `data/`, CSV pessoal, banco ou
`.env`. Fixtures são inventadas ou anonimizadas, e capturas de tela saem só do modo demo. Encontrou algo
real no repositório? Siga o [`SECURITY.md`](SECURITY.md).
