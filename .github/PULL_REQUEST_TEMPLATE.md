## Descrição

<!-- O que muda e por quê. Se seguiu uma spec, coloque o link. -->

Closes #

## Tipo de mudança

- [ ] Correção (`fix`)
- [ ] Funcionalidade (`feat`)
- [ ] Documentação (`docs`)
- [ ] Refatoração, testes, CI ou dependências (`refactor`, `test`, `ci`, `chore`)
- [ ] Quebra compatibilidade (`!` no título): exige migração manual ou muda a API

## Impacto

<!-- Apague as linhas que não se aplicam. -->

- **Backend / API:**
- **Frontend:**
- **Banco (migração, dados já importados):**
- **Infra / CI:**

## Como testei

<!-- Comandos rodados e o que você conferiu na tela. Diga também o que NÃO foi testado. -->

- [ ] Backend: `uv run pytest`, `ruff check`, `ruff format --check`
- [ ] Banco: testes no Postgres e `alembic check` (se mexeu em modelo, consulta ou migração)
- [ ] Frontend: `npm run test`, `lint`, `typecheck`, `build`
- [ ] Ponta a ponta: `npm run e2e` (se mexeu em importação, regras, painel ou navegação)
- [ ] Tela conferida em 375 px, no tema claro e no escuro (se mudou o visual)

## Checklist

- [ ] Li o diff inteiro antes de pedir o merge
- [ ] Há teste que falha sem esta mudança
- [ ] Dinheiro é `Decimal` ou string decimal, nunca `float`
- [ ] **Nenhum dado real:** fixtures anonimizadas, nada de `data/`, CSV pessoal ou `.env`, capturas só do modo demo
- [ ] Documentação atualizada (`README`, `CLAUDE.md`, `docs/ROADMAP.md`), se aplicável
- [ ] `CHANGELOG.md` atualizado em `[Não lançado]`, se quem usa o app percebe a mudança

## Capturas

<!-- Só se o visual mudou: antes e depois, tiradas do modo demo. -->
