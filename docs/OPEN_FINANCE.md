# Open Finance com a Pluggy (planejamento)

Status: **só planejamento, nada implementado.** Este documento descreve como ligar o app à Pluggy
usando o **Meu Pluggy** (uso pessoal, gratuito, não comercial). Os fatos sobre a Pluggy abaixo foram
conferidos na documentação oficial em 30/11/2026 (docs.pluggy.ai); o que a documentação não
responde aparece marcado como **A verificar** e vira tarefa de uma "spike" (teste real) antes de
codar. Fontes lidas estão no fim.

## 0. O que a documentação confirmou, corrigiu ou deixou em aberto

| Ponto da sua lista | Resultado |
|---|---|
| Meu Pluggy gratuito, uso pessoal, não comercial | **Confirmado.** Até **5 conexões**, sem due diligence, não expira com o trial. |
| Atualização ~1x/dia | **Confirmado:** a cada 24 h, automática. |
| Botão "Sincronizar" | **Corrigido.** Itens do Meu Pluggy **não aceitam atualização manual** (`PATCH /items/{id}` não vale para eles). O botão só **puxa o que a Pluggy já tem**; ele não faz o banco atualizar antes. |
| Connect Token no front | **Não se aplica ao Meu Pluggy.** O usuário conecta os bancos no site meu.pluggy.ai; nosso app só lê a API com credenciais do backend. O front não recebe token nenhum (ver seção 7). |
| Autorização | **Novo risco:** a autorização do Meu Pluggy dura **1 ano**. Depois as leituras voltam vazias e o item vai para `LOGIN_ERROR` / `USER_AUTHORIZATION_EXPIRED`; renovar é refazer "Connect Account". |
| SDK | **Não existe SDK oficial em Python** (só Node, .NET, Java). Existe um SDK da comunidade (`pluggy-sdk` no PyPI, gerado do OpenAPI), não oficial. Planejo usar a API REST direta. |
| IDs de transação | **Estáveis** entre sincronizações; só são apagados e recriados quando os dados mudam demais (seção 4). |

**A verificar na spike** (a documentação não diz):
1. Se o Meu Pluggy expõe Nubank (Open Finance) e Inter, e se é **um único `itemId`** com todos os bancos ou um por banco.
2. Se o `providerId` das transações da Pluggy para o Nubank é igual ao **Identificador** do CSV do extrato (se for, a migração CSV → Pluggy fica trivial).
3. Se a conta corrente devolve saída como valor negativo (os exemplos da referência sugerem que sim, mas a doc não afirma).
4. Se as Caixinhas do Nubank aparecem em `/investments` e com quais campos de taxa.
5. Como a fatura **aberta** do Nubank aparece (a doc diz que fatura aberta não vem em `/bills`).

## 1. Arquitetura

Princípio: a Pluggy é **mais uma fonte** que produz o mesmo `ParsedTransaction` dos importers. Tudo
depois disso (regras, categorias, dedup, exclusão dos relatórios, `effective_date`) **não muda**.

```
backend/app/
  providers/
    pluggy.py        # cliente HTTP + conversão para ParsedTransaction (funções puras na conversão)
  services/
    sync.py          # orquestra: buscar -> converter -> deduplicar -> categorizar -> gravar -> SyncLog
  routers/
    sync.py          # POST /sync, GET /sync (histórico), DELETE /sync/{id}
```

- `providers/pluggy.py` tem duas partes: (a) o **cliente** (autenticação, paginação, tratamento de
  429/erros, em português) e (b) **conversores puros** `pluggy_transaction -> ParsedTransaction`,
  testados com fixtures de JSON **anonimizadas**, no mesmo estilo dos importers de CSV.
- Convenção de sinal: continua `saída < 0`. Cartão na Pluggy vem **positivo para compra** e negativo
  para pagamento: o conversor inverte (igual ao CSV do cartão Nubank). Conta corrente: seguir o que
  a spike confirmar.
- `bank_type`, `description`, `external_id`, `raw_data` seguem a regra do dado original intocável:
  `description` = `descriptionRaw` quando existir (senão `description`), `bank_type` = `operationType`
  (ou `paymentData.paymentMethod` quando fizer sentido), `external_id` = `id` da Pluggy.
- Parcelas: `creditCardMetadata.installmentNumber/totalInstallments/purchaseDate` preenchem os campos
  de parcela que já existem. `totalAmount` só vem em conexões diretas.
- `effective_date` do cartão: ver seção 6.
- Chamadas HTTP: precisa de um cliente HTTP. `httpx` não está no `pyproject.toml` hoje (só é usado
  indiretamente nos testes do FastAPI). **Pergunta antes de implementar:** posso adicionar `httpx`
  como dependência? A alternativa na biblioteca padrão (`urllib`) é mais verbosa e sem timeouts/retries
  convenientes.
- Endpoints a usar: `POST /auth`, `GET /items/{id}`, `GET /accounts?itemId=`, **`GET /v2/transactions`**
  (cursor), `GET /bills?accountId=`, `GET /investments?itemId=`. O `GET /transactions` antigo está
  **deprecated até 31/12/2026** (e já responde 410 para apps criados depois de 02/06/2026): não usar.

## 2. Modelo de dados

`Account` ganha (migração com `render_as_batch=True`, tudo opcional para não quebrar contas de CSV):

| Campo | Observação |
|---|---|
| `provider` | `csv` (padrão) ou `pluggy`. **Uma fonte por conta** (seção 3). |
| `external_id` | id da conta na Pluggy (`accounts[].id`). Único por `provider`. |
| `item_id` | `itemId` da conexão (Meu Pluggy). |
| `institution` | já existe (`nubank`, `inter`, `other`); passa a ser preenchida pelo nome do conector (`connector.name`), com `other` como fallback. |
| `card_brand` | `creditData.brand` (bandeira). |
| `card_last4` | `number` da conta de crédito (últimos 4 dígitos). |
| `credit_limit`, `available_limit` | `creditData.creditLimit` e `availableCreditLimit`, `Numeric(12,2)`. A Pluggy não tem campo chamado `limit`. |
| `closing_day`, `due_day` | já existem. Fechamento **não vem** do Open Finance (`balanceCloseDate` é sempre nulo), então continua configurado à mão; vencimento pode ser conferido com `balanceDueDate`/`dueDate` da fatura. |
| `last_synced_at`, `sync_cursor` | quando e até onde sincronizou (seção 5). |

- **Tema por cartão derivado da instituição:** hoje o tema é escolhido no seletor
  (`BankThemeProvider`, `data-bank="all|nubank|inter"`). A regra passa a ser
  `account.institution -> data-bank`; instituição desconhecida usa o tema neutro. A Pluggy também
  entrega `connector.primaryColor`/`imageUrl`, mas **não vamos usá-los**: as cores vivem em tokens
  do `index.css` com contraste testado.
- **`BankCardSelector` lista as contas reais** (`GET /accounts`), agrupadas por instituição, mais a
  opção "Todos". Cada conta mostra nome, final do cartão e, quando houver, limite disponível.
  Contas de CSV e da Pluggy aparecem juntas, com um selo discreto da fonte.
- `Transaction` ganha `status` opcional (`posted`/`pending`) só para lançamentos da Pluggy (seção 4)
  e `sync_id` (ligação com o log de sincronização, seção 5).

## 3. Regra de uma fonte por conta

Cada conta tem **uma** fonte por vez (`provider`). Isso elimina a pior fonte de duplicação (a mesma
compra vinda de CSV e de Pluggy com identificadores diferentes).

- Importar CSV numa conta `pluggy`, ou sincronizar uma conta `csv`, é **recusado** com mensagem em
  pt-BR ("Esta conta é sincronizada pela Pluggy; troque a fonte para importar CSV").
- **Migrar uma conta de CSV para Pluggy** (ação explícita, com prévia):
  1. Calcular o **corte**: `cutoff = data do último lançamento importado por CSV` naquela conta
     (usar a maior `date`; para cartão, também a maior `effective_date`).
  2. Buscar da Pluggy a partir de `cutoff - 7 dias` (margem para lançamentos que chegam com data
     passada; a Pluggy avisa que novos lançamentos podem ter datas antigas).
  3. **Descartar** o que já existe: lançamentos da Pluggy com `date <= cutoff` que casem com um
     lançamento do CSV (mesma conta, mesmo valor, mesma data ±1 dia e descrição normalizada
     parecida) **não são gravados**; os restantes entram. Se na spike o `providerId` da Pluggy
     coincidir com o `Identificador` do CSV (Nubank), o casamento vira igualdade exata de `external_id`.
  4. Mostrar a prévia (novos × já existentes × ambíguos); nada é gravado antes de confirmar.
  5. Só então virar `provider = pluggy`, guardar `external_id`/`item_id` e iniciar o cursor.
- O histórico em CSV **permanece** (nada é apagado). Voltar para CSV é permitido; a conta passa a
  recusar a Pluggy de novo.
- A Pluggy só entrega **até 12 meses** de histórico: meses mais antigos continuam vindo só do CSV.

## 4. Dedup de cartão e conciliação

O que a documentação diz: o `id` da transação é **mantido entre sincronizações**; PENDING → POSTED e
mudanças de id da instituição chegam como **atualização no mesmo id**. Só quando os dados mudam
demais para casar, a Pluggy **apaga o id antigo e cria um novo** (eventos `transactions/deleted` e
`transactions/created`), tipicamente perto do fechamento. Reconectar uma conta cria um **item novo
com ids novos** e a Pluggy **não deduplica entre itens**. Uma transação apagada pode reaparecer
depois.

Como não temos webhook, a conciliação roda **na sincronização**:

1. **Chave principal:** `dedup_hash` por `external_id` (já existe e é o ramo certo para a Pluggy).
   Mesmo id = atualiza o registro existente, **preservando** categoria escolhida e `note` do usuário.
2. **Id novo que parece o mesmo lançamento (recriação):** se um id novo chega e existe, na mesma
   conta, um lançamento da Pluggy **cujo id não aparece mais** na janela buscada, com mesmo valor,
   mesma `purchaseDate`/`date`, mesma parcela e descrição normalizada igual, então **troca o
   `external_id`** do registro antigo pelo novo (em vez de inserir outro). Categoria e nota ficam.
3. **Janela de busca:** buscar sempre `createdAtFrom` (não `dateFrom`), com margem. A doc é explícita:
   lançamentos novos podem ter data passada, então filtrar por data perde coisas.
4. **Lançamentos que sumiram sem substituto:** a Pluggy pode apagar; como pode reaparecer, **não
   apagamos na hora**. Marcamos como `stale` e removemos após N sincronizações seguidas sem ele
   (N = 3 como ponto de partida). Lançamentos editados pelo usuário (nota/categoria) nunca são
   apagados sozinhos: ficam `stale` e aparecem para revisão.
5. **PENDING:** compras da fatura aberta e parcelas futuras vêm como `PENDING`. Proposta: gravar com
   `status = pending` (entram no cálculo do mês), e quando virarem `POSTED` o mesmo id apenas
   atualiza o status. Decisão aberta na seção 8.
6. **Não criar lançamentos a partir de `financeCharges` da fatura** (a doc avisa: contaria duas vezes).
7. **Reconexão/novo item:** exige repetir o procedimento de migração (seção 3), porque os ids mudam.

## 5. Sincronização sem webhook

Webhook exige URL pública HTTPS (responder 2xx em 10 s). Como o app roda local, **não usamos webhook**.

- **Gatilhos:** botão **"Sincronizar"** na tela e uma **sincronização ao iniciar** o backend.
- **Antes de buscar:** `GET /items/{id}` e comparar `lastUpdatedAt` com o do último sync; se não mudou
  e passou pouco tempo, **pular** (a Pluggy atualiza a cada 24 h, então sincronizar a cada
  abertura não traz nada novo). Isso também protege os limites do Open Finance (seção 8).
- **Fluxo:** autenticar (API key vale 2 h, guardar em memória e renovar) -> listar contas do item
  -> para cada conta, `GET /v2/transactions?accountId=&createdAtFrom=<cursor>` seguindo `next` até
  acabar -> converter -> deduplicar/conciliar -> categorizar com as regras existentes -> gravar.
- **Atomicidade:** tudo ou nada por sincronização, como na importação. Falha no meio não avança o cursor.
- **`SyncLog`** no estilo do `ImportLog`: conta, início/fim, `lastUpdatedAt` da Pluggy, criados,
  atualizados, ignorados, status (`ok`, `parcial`, `erro`) e código do erro (sem descrição nem valor).
  Pode ser a mesma tabela do `ImportLog` com `source` (`csv`/`pluggy`) para a tela de histórico
  única; a decisão final fica para a implementação.
- **Desfazer:** apaga os lançamentos **criados** por aquela sincronização (`sync_id`). Atualizações
  em registros existentes não são revertidas (mostramos "N atualizados, não revertidos").
  **Cuidado:** sem proteção, a próxima sincronização recriaria o que foi desfeito. Proposta: o
  desfazer grava os `external_id` removidos numa tabela de **ignorados** que a sincronização
  respeita. Decisão aberta na seção 8.
- **Erros em pt-BR:** 429 (limite), `CLIENT_SECRET_EXPIRED`, `LOGIN_ERROR`/`USER_AUTHORIZATION_EXPIRED`
  ("renove a autorização no Meu Pluggy"), item `OUTDATED`, `PARTIAL_SUCCESS` (aviso 423 de limite do
  Open Finance).

## 6. Faturas e investimentos

### Faturas (`/bills`)
- Disponível para conexões Open Finance regulamentadas (Nubank). Campos: `dueDate`, `totalAmount`,
  `minimumPaymentAmount`, `allowsInstallments`, `financeCharges[]`, `payments[]`.
- **Fatura aberta não é devolvida** até fechar ou vencer (depende da instituição); os valores da
  aberta aparecem na conta (`balance`, `balanceDueDate`, `minimumPayment`). Não há objeto "fatura
  aberta" na API.
- **O que substitui:** em transações de Open Finance, `creditCardMetadata.billId` liga a compra à
  fatura; com isso o `effective_date` vem do `dueDate` real da fatura, **em vez de calculado**.
- **O que complementa/continua:** o ciclo (`services/card_cycle.py`) continua sendo o fallback para
  compras ainda sem `billId` (fatura aberta, `PENDING`) e para contas de CSV. Para a fatura aberta,
  `balanceDueDate` da conta permite conferir o vencimento calculado. `closing_day` continua
  necessário (não vem do Open Finance).
- **Projeção de parcelas futuras:** a Pluggy já devolve parcelas futuras como `PENDING`. A projeção
  própria (Fase 3) vira conferência: se a Pluggy já trouxe a parcela, não projetamos duas vezes.
- Pagamento de fatura: `bills[].payments` pode alimentar o `transfer_pair_id` entre conta e cartão
  (item já no ROADMAP da Fase 1), a confirmar na spike.

### Investimentos (`/investments`) e a Fase 4 (CDI)
- Campos úteis: `type`/`subtype`, `balance` (**líquido** de taxas e impostos), `amount` (**bruto**),
  `rate`/`rateType` (ex.: 100 e `CDI`, remuneração **contratada**), `fixedAnnualRate`, `issuer`,
  `dueDate`, `status`. Em Open Finance, `amountProfit`, `annualRate`, `lastMonthRate` e
  `lastTwelveMonthsRate` vêm **nulos**.
- Caixinhas/cofrinhos do Nubank "devem aparecer em investimentos configurados como CDB". **A verificar:**
  se trazem `rate`/`rateType`.
- **Complementa, não substitui, a Fase 4:** o cálculo de CDI, IR regressivo por aporte e IOF continua
  nosso (estimativa por aporte, bruto e líquido). A Pluggy entrega o **saldo real** (`amount`/
  `balance`) para **conferir** nossa estimativa e para o saldo atual, e os aportes via
  `/investments/{id}/transactions`. O percentual do CDI configurado pode ser preenchido por `rate`.
- Os movimentos "Aplicação RDB"/"Resgate RDB" da conta continuam marcados como investimento fora dos
  gastos, como hoje.

## 7. Segurança

- `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` ficam **só em `backend/.env`** (já fora do git); nunca
  no front, em log, em URL ou em resposta de API. O `client secret` começa com `pluggy_sk_`, **expira
  em 180 dias** (gerar outro no dashboard.pluggy.ai e atualizar o `.env`; aviso quando faltar pouco,
  pelo erro `CLIENT_SECRET_EXPIRED`). Credenciais lidas por `pydantic-settings`.
- A **API key** (2 h) vive só em memória do processo.
- **O front não recebe nada da Pluggy.** Com o Meu Pluggy não há widget nem Connect Token: o usuário
  conecta os bancos em meu.pluggy.ai. Se um dia o app usar o widget (Pluggy Connect, fora do Meu
  Pluggy), o front recebe **só** o Connect Token (30 min, restrito a um item, lê só `GET /items/{id}`
  e `GET /accounts?itemId=`), emitido pelo backend.
- **Privacidade dos dados:** `paymentData` traz documento (CPF/CNPJ), agência e conta de terceiros.
  `raw_data` guarda a linha original para depuração; propomos **mascarar documentos** nesse JSON
  antes de gravar. Logs nunca incluem descrição, valor nem documento (regra já existente).
- Não versionar respostas reais da Pluggy; fixtures sempre anonimizadas.
- IP allowlist da Pluggy (`CLIENT_IP_NOT_ALLOWED`) pode bloquear o `/auth` se estiver ativa; avisar
  em pt-BR.
- Antes de qualquer deploy: autenticação do app, HTTPS e backup (já na Fase 7); o `.env` de produção
  tem credenciais próprias.

## 8. Riscos, limites e decisões em aberto

**Limites e riscos (da documentação):**
- **Não comercial, até 5 conexões.** Usar o Meu Pluggy para um produto de terceiros viola o uso; ao
  publicar o app num domínio próprio, ele continua **pessoal** (só o dono).
- **Autorização de 1 ano**: sem renovar, o item quebra e as leituras vêm vazias. Mostrar a data
  (`consentExpiresAt`) na tela e avisar antes de vencer.
- **Sem atualização manual** e atualização **a cada 24 h**: o dado nunca é em tempo real.
- **Fatura aberta sem valor** em `/bills` (Open Finance); depende do `balance`/`balanceDueDate` da
  conta e do ciclo calculado.
- **Limites do Open Finance por CPF e instituição:** faturas 30/mês (1 busca por dia), lista de
  cartões 4/mês, transações recentes 240/mês (a cada atualização). Estourar gera `PARTIAL_SUCCESS`
  (aviso 423) e pode **bloquear atualizações até o mês seguinte**. Por isso o sync **não pode ficar
  em loop** e deve respeitar `lastUpdatedAt`. Evitar criar vários itens para a mesma conta.
- **Rate limit da API:** 360/min por endpoint (`PATCH /items` 20/min); 429 traz `Retry-After: 60`.
- **Histórico de até 12 meses.**
- **Sem SDK oficial em Python:** manter o cliente fino e coberto por testes com respostas anonimizadas;
  mudanças na API (como o fim do `GET /transactions`) exigem acompanhar o changelog.
- **Valores da documentação que não confirmei:** ver "A verificar" na seção 0.
- Depender de terceiro: se a Pluggy sair do ar ou mudar o Meu Pluggy, o CSV continua funcionando
  (por isso as contas de CSV **não são removidas**).

**Decisões para você (com recomendação):**
1. Adicionar `httpx` como dependência do backend? Recomendo **sim**.
2. Lançamentos `PENDING`: gravar com `status = pending` (recomendado) ou só importar `POSTED`?
3. Desfazer uma sincronização: apagar e registrar os ids numa lista de **ignorados** (recomendado) ou
   apagar e deixar a próxima sincronização recriar?
4. Histórico de sincronização: tabela própria `SyncLog` ou `ImportLog` com `source`? Recomendo a
   **mesma tabela** com `source`, para uma tela de histórico só.
5. Primeiro passo: uma **spike manual** (script descartável, fora do app, com suas credenciais) para
   responder os 5 pontos "A verificar" antes de modelar.

## Fontes consultadas (docs.pluggy.ai, 30/11/2026)

- Meu Pluggy: `/en/docs/guides/meu-pluggy-personal-use`
- Autenticação e Connect Token: `/en/docs/reference/authentication`
- Ciclo de vida e atualização de itens: `/en/docs/connections/item-lifecycle`, `/en/docs/connections/item`,
  `/en/reference/items/items-update`
- Webhooks: `/en/docs/reference/webhooks`; limites: `/en/docs/developer-tools/rate-limits`
- Contas, transações, faturas, investimentos, empréstimos: `/en/reference/account/accounts-list`,
  `/en/reference/transaction/transactions-list-by-cursor`, `/en/reference/bill/bills-list`,
  `/en/reference/investment/investments-list`, `/en/docs/products/*`
- Open Finance: `/en/docs/open-finance/overview`, `.../institutions-coverage`, `.../rate-limits`,
  `.../considerations-faq`; conectores: `/en/docs/connections/connectors-coverage`, `.../consents`
- Ferramentas: MCP `https://mcp.pluggy.ai/mcp` (`claude mcp add --transport http pluggy-docs
  https://mcp.pluggy.ai/mcp`) e Agent Skills (`npx skills add pluggyai/agent-skills`; não instalados
  neste planejamento: a leitura foi feita direto nas páginas da documentação).
