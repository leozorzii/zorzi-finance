# 0064: criar e editar categorias pela interface

- **Issue:** #64
- **Situação:** aceita

## Problema

As categorias só nascem do seed. Faltam Moradia, Transporte (além de por app), Dívidas e Impostos, comuns num
orçamento: esses gastos caem em `Outros`, não têm limite próprio em Metas e, na importação do plano anual
([0063](0063-importar-plano-anual.md)), só podem ficar de fora.

## Proposta

Uma tela `/categorias` (menu de navegação) lista as categorias e deixa:

- **criar** uma categoria **de gasto**, com nome e uma cor do tema;
- **renomear** e **trocar a cor** de qualquer categoria, inclusive as padrão;
- **excluir** só uma categoria criada pela pessoa e que nada usa.

**Fora do escopo:** subcategorias, mudar o tipo (`kind`), criar categoria que não seja de gasto, juntar
categorias ou mover lançamentos em lote, e acrescentar categorias ao seed.

### API

| Rota | Corpo | Resposta |
|---|---|---|
| `GET /categories` | | cada item ganha `is_default` |
| `POST /categories` | `{"name", "color"}` | 201; 409 nome repetido; 422 nome ou cor inválidos |
| `PATCH /categories/{id}` | `{"name"?, "color"?}` | 200; 404; 409; 422 |
| `DELETE /categories/{id}` | | 204; 404; 409 quando é padrão ou está em uso |

Campo desconhecido (como `kind`) é recusado com 422, para não parecer que foi aceito.

### Banco (migração `0013`)

- `categories.seed_key` (único, opcional): o nome original da categoria padrão. **É por ele que o app a
  encontra**, e não mais pelo nome. Mesma ideia de `Rule.seed_key`. Vazio = criada pela pessoa.
- `categories.name_key` (único): o nome em maiúsculas, sem acento e com espaços colapsados, preenchido pelo
  modelo. O índice único vale mesmo com dois pedidos ao mesmo tempo.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| "saude" quando já existe "Saúde", ou " Lazer " | 409 |
| Mudar só a caixa ou o acento do próprio nome | Aceito |
| Nome vazio, com mais de 40 caracteres ou com caractere invisível | 422 |
| Cor fora de `tag-1` a `tag-14` e `neutral` | 422 |
| Renomear "Delivery" e reiniciar | O seed não recria nem desfaz; as regras e as metas continuam apontando para ela |
| Renomear "Delivery" e criar outra "Delivery" | A nova é da pessoa; a padrão continua sendo a renomeada |
| Renomear `Outros`, `Renda`, `Transferência interna`, `A confirmar` ou `Investimento` | A categorização continua usando-as |
| Excluir categoria padrão | 409, mesmo sem uso: o seed a recriaria |
| Excluir categoria com lançamento, regra, meta (mesmo encerrada), gasto fixo ou registro de reaplicação de regras | 409 dizendo onde é usada. Nada é apagado nem recategorizado |
| Regra padrão já excluída que apontava para ela | Não impede: nunca mais roda |
| Usar o id de uma categoria excluída (tela velha) | 4xx, nunca 500 |

A exclusão é a mais conservadora possível: não há "mover os lançamentos para outra". Quem quiser excluir
troca antes as categorias à mão. Uma categoria que já teve meta ou gasto fixo não pode mais ser excluída, porque
o histórico deles continua.

O **tipo não muda** porque `exclude_from_reports`, as metas e o dashboard dependem dele: mudar exigiria
recalcular o histórico. Como só se criam categorias de gasto, nada disso é afetado.

Uma categoria nova **não tem regras**: os lançamentos só entram nela por uma regra criada em Regras ou por
escolha manual.

### Metas do `data/seed.json`

A categoria citada é procurada pelo nome original (`seed_key`) e depois pelo nome atual. Antes, um nome não
encontrado impedia a API de iniciar; como agora a pessoa pode renomear ou excluir a categoria, a meta é
**pulada com um aviso no log** (sem nome nem valor). Citar uma categoria que não é de gasto continua sendo erro.

## Dados que já existem

A migração preenche `name_key` de todas e `seed_key` das que têm o nome de uma categoria padrão (antes dela não
havia como renomear). Nenhum lançamento, regra ou meta muda. Funciona em SQLite e Postgres. O `downgrade` apaga
só as duas colunas; depois dele, o app antigo recriaria uma categoria padrão que tivesse sido renomeada.

## Critérios de aceite

- [ ] Dado um nome novo e uma cor, quando se cria, então a categoria aparece nas transações, nas regras e nas
  metas (`backend/tests/test_categories_api.py`, `frontend/e2e/categories-journey.spec.ts`)
- [ ] Dado um nome existente, sem diferenciar acento nem maiúsculas, quando se cria ou renomeia, então dá erro claro
- [ ] Dada uma categoria padrão renomeada, quando o app reinicia, então o seed não a recria nem desfaz a edição
- [ ] Dada uma categoria em uso, quando se tenta excluir, então nada é apagado nem recategorizado
- [ ] Dado um banco antigo com lançamentos, quando a migração sobe e desce, então eles continuam como estavam
  (`backend/tests/test_migrations.py`)
- [ ] A tela funciona em 375 px, nos temas claro e escuro

## Alternativas descartadas

- **Achar as categorias padrão pelo nome:** renomear faria o seed recriar a original e a categorização perderia
  a categoria de reserva.
- **Excluir movendo os lançamentos para `Outros`:** recategoriza em silêncio e perde a escolha manual.
- **Arquivar categoria:** exigiria filtrar cada lista; fica para quando fizer falta.
- **Pôr Moradia e as outras no seed:** a issue pede a interface, e cada pessoa usa nomes diferentes.
