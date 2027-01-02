# 0104: módulo de nutrição

- **Issue:** #104
- **Situação:** em andamento (banco e API prontos)
- **Depende de:** #100 (casca de módulos), #101 (de onde vêm o registro no aparelho e a exceção do `AuthGate`) e
  #117 (paleta)
- **Relacionada:** #110 (sessão mais longa em aparelho de confiança)

## Problema

Hoje nada é registrado. Um app de alimentação que peça para procurar o alimento, pesar e preencher macros não
passa do segundo dia. O primeiro objetivo é **criar o hábito**: anotar o que foi comido em poucos segundos, no
iPhone, com uma mão. Exemplo: "arroz, feijão e frango", 12:40, e pronto.

## Proposta

Um módulo em `/nutricao` com:

- **refeição**: horário e texto livre; calorias e proteína opcionais;
- **favoritos** que registram com um toque;
- **repetir o de ontem** e **recentes**, que também registram com um toque e não pedem cadastro;
- **histórico** por dia, com correção e exclusão;
- o que está sendo registrado **guardado no aparelho** até o servidor confirmar.

Metas de uso: **um toque** para o que se repete; até **10 segundos** para um texto novo.

### Fora do escopo

Banco de alimentos, código de barras, foto, cálculo automático de calorias ou macros, plano alimentar, água,
tipo de refeição (café, almoço...), metas de calorias ou proteína, gráficos, notificações, importar de outros apps,
IA, cruzamento com treinos ou saúde, **abrir o app sem o servidor**.

## Telas e fluxo de registro

Três páginas no módulo (barra inferior em 375 px): **Hoje** (`/nutricao`), **Histórico**
(`/nutricao/historico`) e **Favoritos** (`/nutricao/favoritos`).

### Hoje

De cima para baixo, com o que mais se usa ao alcance do polegar:

```
Nutrição
Hoje

[ O que você comeu?                      ] (Salvar)

Ontem, 12:35
  arroz, feijão e frango                  (Repetir)
  ver o dia de ontem

Favoritos
  (café com leite e pão) (iogurte com banana) (marmita)

Recentes
  (omelete) (salada com atum)

Hoje: 2 refeições · 900 kcal · 55 g de proteína (1 de 2 com valores)
  12:40  arroz, feijão e frango
  07:10  café com leite e pão
```

- **Texto novo:** tocar no campo, escrever, tocar em Salvar (ou "concluído" no teclado). O horário é o de agora.
- **Favorito, ontem ou recente:** um toque registra com o horário de agora, sem diálogo.
- Depois de salvar aparece uma faixa: **Salvo · Desfazer · Detalhes**. Ela não bloqueia o próximo registro.
- **Detalhes** abre os campos opcionais: horário, dia, calorias, proteína e "guardar como favorito" (desabilitado
  sem o servidor, porque criar favorito exige conexão).
- Tocar numa refeição da lista abre os mesmos campos, mais **Excluir**.
- Campos com fonte de 16 px (o Safari do iPhone dá zoom abaixo disso) e alvos de toque de 44 px ou mais.
- O teclado **não** abre sozinho ao entrar na tela: favoritos e "ontem" ficam à vista.

### "Ontem"

Sem tipo de refeição, o horário escolhe: entre as refeições de ontem, aparece a de horário **mais próximo do
atual**, se estiver a até 3 horas. Fora disso o cartão some, e "ver o dia de ontem" lista todas, cada uma com
**Repetir**. Repetir copia texto, calorias e proteína; dia e horário são os de agora.

### Recentes

Os últimos 5 textos distintos (sem acento e sem caixa) que não são favoritos nem já aparecem em "Ontem". A API
devolve até 6, com os valores da última vez, e o aparelho tira o de "Ontem" (que depende da hora dele). Saem do
histórico, sem cadastro; são o atalho de quem ainda não criou favorito.

### Favoritos

Lista com texto, calorias e proteína; criar, editar e excluir. Na tela Hoje, os mais usados por último vêm
primeiro. Registrar um favorito **copia** os valores: editar ou excluir o favorito não muda refeições passadas.
Criar e editar favorito exige o servidor; **usar** um favorito, não.

### Histórico

Dias do mais novo para o mais antigo, cada um com o total e as refeições em ordem de horário. Tocar numa refeição
corrige ou exclui.

### Estados

| Tela | Situação | O que aparece |
|---|---|---|
| Hoje | Nenhum registro ainda | Só o campo, com "Escreva o que comeu. Depois, é um toque para repetir." |
| Hoje | Sem favoritos | A seção some; um link "Criar favorito" fica no fim |
| Hoje | Nada ontem ou nada perto deste horário | O cartão "Ontem" some |
| Hoje | Refeições sem calorias | O total conta as refeições e omite os valores |
| Detalhes | Valor inválido | Mensagem ao lado do campo; nada é gravado |
| Histórico | Vazio | "Nenhuma refeição ainda." com link para Hoje |
| Qualquer | Carregando | Esqueleto; em Hoje, a cópia local aparece na hora |
| Qualquer | Erro ao carregar | Mensagem em pt-BR e **Tentar de novo** |
| Qualquer | Erro na tela | `ErrorBoundary` do módulo; os outros módulos seguem e o rascunho fica |

## Servidor fora do ar

Mesmo comportamento dos treinos ([0101](0101-treinos.md#servidor-fora-do-ar)), com estas peças:

- **No aparelho** (`localStorage`, só por `lib/meal-store.ts`, com versão do formato): refeições ainda não
  confirmadas e a cópia de `GET /nutrition/start-data`.
- Cada toque **grava no aparelho antes** de a refeição aparecer na lista. A tela mostra "salvo no aparelho" ou
  "enviado".
- A fila envia ao registrar, ao abrir o módulo, ao voltar o foco, no evento `online`, a cada 30 s enquanto houver
  pendência e em **Enviar agora**. Tempo limite de 8 s (`REQUEST_TIMEOUT_MS`).
- Em `/nutricao...` a tela continua à vista sem o servidor; nas outras rotas de finanças, nada muda. Um 401 leva
  ao login e **não apaga** rascunhos.
- **Sair** tenta enviar antes; se sobrar, avisa quantas refeições serão apagadas. Só um logout bem-sucedido apaga.
- Gravação local que falha, formato desconhecido e duas abas: como na 0101.

| Resposta do envio | O que a fila faz |
|---|---|
| 200 ou 201 | Guarda a `version` como `base_version`. Se o rascunho ainda está no `device_seq` enviado, remove como enviado; se já mudou, mantém e envia a nova |
| 409 (mudou em outro aparelho) | Para; mostra as duas versões: **manter a deste aparelho** (reenvia com a `version` do servidor como `base_version`) ou **usar a do servidor** |
| Sem resposta, tempo esgotado ou 5xx | Guarda e tenta de novo |
| 401 | Pausa e mantém o rascunho |
| 410 (excluída) | Para; **descartar** ou **salvar de novo** (id novo) |
| 403, 413 ou 422 | Para, mostra a mensagem e mantém o rascunho |

O caso comum de "já mudou": registrar por um favorito e abrir **Detalhes** para pôr as calorias enquanto o primeiro
envio ainda não respondeu.

Como o iOS não tem envio em segundo plano para web apps, um registro feito sem o servidor só sai quando o app for
aberto de novo.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Texto | Obrigatório, 1 a 500 caracteres depois de aparar; sem caractere de controle; nunca vai para log |
| Calorias | Inteiro de 0 a 10000, ou vazio. Zero vale (café puro) e é diferente de vazio |
| Proteína | Gramas, `Numeric(5,1)`, de 0 a 500, ou vazio; texto decimal na API; vírgula ou ponto na tela; duas casas são recusadas |
| Dia | `date` calculada no aparelho em `America/Sao_Paulo`; nunca futura (pelo `get_today` do servidor); a partir de 2000 |
| Horário | `HH:MM`, horário local, sem fuso |
| Depois da meia-noite | Fica no dia novo; dá para trocar para ontem em Detalhes |
| Toque duplo no mesmo favorito | O botão fica desabilitado por 1 s; depois disso são duas refeições, e há Desfazer |
| Desfazer antes de enviar | Remove o rascunho; se o envio já saiu, entra um `DELETE` na fila |
| Total do dia | Soma só o que tem valor e diz quantas refeições entraram ("1 de 2") |
| Favorito repetido | Nome comparado sem acento e caixa: 409 |

## Modelo de dados

Migrações `0016` e `0017`. Chaves UUID, sem recurso exclusivo do SQLite.

| Tabela | Colunas | Restrições |
|---|---|---|
| `meals` | `id` **gerado no aparelho**, `day` (date), `eaten_at` (time), `text`, `kcal` (int, opcional), `protein_g` (`Numeric(5,1)`, opcional), `version`, `device_id` (quem gravou por último), `created_at` | faixas de `kcal`, `protein_g` e `version > 0`; índice em `day` |
| `meal_device_seqs` | `meal_id` (CASCADE), `device_id`, `device_seq`: a maior sequência confirmada de cada aparelho | chave (`meal_id`, `device_id`) |
| `meal_favorites` | `id`, `text`, `text_key`, `kcal`, `protein_g`, `last_used_at`, `version` | `text_key` único |
| `deleted_meals` | `id` da refeição, `deleted_at` | um envio atrasado não ressuscita |

Não há ligação entre refeição e favorito: a refeição guarda cópia dos valores. Para a ordem de uso, ao **criar** uma
refeição (201) o servidor atualiza o `last_used_at` do favorito cujo `text_key` é o texto normalizado dela.

## API

Tudo atrás do portão de acesso. Arquivos próprios (`models/meal.py`, `schemas/meal.py`, `services/meals.py`,
`routers/nutrition.py`); o módulo não importa serviço de finanças nem de treinos.

| Rota | Faz | Respostas |
|---|---|---|
| `GET /nutrition/start-data` | O "hoje" do servidor (`today`), favoritos, recentes, refeições de hoje e de ontem | 200 |
| `GET /nutrition/meals?before=&limit=` | Histórico por dias inteiros (`limit` de dias com refeições, até 31; `before` é uma data, que fica de fora) | 200 |
| `PUT /nutrition/meals/{id}` | Cria ou substitui a refeição | 201, 200, 409, 410, 413, 422 |
| `DELETE /nutrition/meals/{id}` | Exclui e marca, mesmo um id nunca visto | 204 |
| `GET`, `POST /nutrition/favorites`; `PUT`, `DELETE /nutrition/favorites/{id}` | Favoritos; o `PUT` leva `base_version` | 404, 409 (nome repetido ou mudou em outro aparelho), 422 |

Campo desconhecido é 422; o `PUT` usa teto de corpo de 16 KB (`core/body_limit.py`).

### Reenviar sem duplicar nem atropelar

Decisão do dono (#153): quando o mesmo registro é editado no celular e no computador, **o app avisa e deixa escolher
qual versão fica**. O corpo do `PUT` leva a refeição inteira, mais `device_id` (um UUID do aparelho), `device_seq`
(contador do aparelho, que sobe a cada mudança) e `base_version` (a `version` que o aparelho conhecia; 0 para uma
refeição nova). É o mesmo protocolo dos treinos ([0101](0101-treinos.md#reenvio-sem-duplicar)).

| Situação | Resultado |
|---|---|
| Id nunca visto | Cria (201), `version` 1 |
| `device_seq` igual ou menor que o já confirmado **deste aparelho** | Nada muda (200): repetição ou envio atrasado |
| Mesmo conteúdo do guardado | Nada muda (200) e a `version` não sobe, mas a sequência fica confirmada para aquele aparelho |
| Mesmo aparelho, `device_seq` maior | Substitui, mesmo com `base_version` velha (a resposta anterior pode ter se perdido) |
| Outro aparelho, `base_version` igual à atual | Substitui |
| Outro aparelho, `base_version` diferente | 409 com a refeição guardada; nada muda |
| Id em `deleted_meals` | 410 |

O conteúdo é comparado **depois de normalizado** (texto aparado; `"55"` e `"55.0"` são o mesmo valor). Gravar e
excluir passam por um lock no processo, como nos treinos.

Os **favoritos** têm `version`: o `PUT` manda a `base_version` de quando o favorito foi aberto. Se outro aparelho
mudou o favorito nesse meio, responde 409 com o guardado. Repetir o que já está guardado não é conflito.

A sequência é guardada **por aparelho** porque confirmar conteúdo igual precisa invalidar o que aquele aparelho
mandou antes, sem tirar de quem gravou por último o direito de corrigir (#172). A migração `0016` fica como foi
publicada e a `0017` leva ao formato atual, inclusive bancos de prévia que já a aplicaram (#173).

**Limites conhecidos:** duas abas do mesmo navegador dividem o `device_id` e os rascunhos, então não são tratadas
como aparelhos diferentes. **Excluir** não confere versão: excluir num aparelho uma refeição corrigida no outro
apaga sem perguntar.

## Visual

Paleta do app (#117): marinho `#12233D`, névoa `#EEF2F6` e menta `#2EE6C5`, pelos tokens de `src/index.css`.

- **Salvar** e **Repetir** usam `primary` (menta com texto marinho).
- Favoritos e recentes são botões neutros (`secondary`), para a menta marcar só a ação principal.
- A menta nunca é texto nem linha fina no tema claro.
- O destaque do módulo é menta, sem depender do cartão escolhido em finanças: o bloco `[data-module]` passa a valer
  para qualquer módulo que não seja finanças.
- Sem anéis nem gráficos nesta versão.

## Dados que já existem

A migração só cria tabelas; finanças e treinos não mudam. O `downgrade` apaga as tabelas novas (e as refeições).
O backup atual já leva as tabelas novas. A demo ganha favoritos e cerca de três semanas de refeições inventadas,
no mesmo PR do banco. Uma integração futura com IA não recebe dados de nutrição sem opção explícita.

## Testes

- **Backend** (SQLite e Postgres): `test_meals.py` (faixas, zero × vazio, data com `get_today` trocado),
  `test_meals_sync.py` (a tabela de reenvio, `"55"` × `"55.0"` e a exclusão),
  `test_meal_favorites.py` (inclusive o `last_used_at` ao registrar), migração e o teste de rotas
  sem cookie.
- **Front, funções puras:** escolha do "ontem" (janela de 3 h, virada do dia, nada perto), recentes (sem repetir
  favoritos), total parcial, leitura da proteína com vírgula, armazenamento, cada linha da tabela da fila e a edição feita durante o envio.
- **Front, telas:** um toque em favorito, Desfazer, estados vazios e de erro, `AuthGate` em `/nutricao`, aviso ao
  sair.
- **Ponta a ponta** (`e2e/nutricao.spec.ts`, 375 px): criar favorito, registrar com um toque com a API bloqueada
  (`page.route`), liberar, conferir **uma** refeição; texto novo; repetir o de ontem; excluir. Limpa o que criou.
- **No iPhone, à mão:** instalado na Tela de Início, cronometrar favorito e texto novo; teclado; desligar a rede
  privada no meio; reabrir o app e conferir se o rascunho está lá.

## Critérios de aceite

Os da #104:

- [ ] Dada uma refeição, ela é salva com horário e texto, com ou sem calorias e proteína (teste:
  `backend/tests/test_meals.py`).
- [ ] Dado um favorito ou a refeição de ontem, um toque registra (teste: e2e).
- [ ] Reenviar não duplica, e o registro não se perde se o servidor não responder (teste: `test_meals_sync.py`,
  testes da fila e e2e).
- [ ] Passam os testes nos dois bancos, e a demo tem dados inventados (CI).

Desta spec:

- [ ] Dado um app sem nenhum cadastro, o primeiro registro pede só o texto.
- [ ] Dado um texto já registrado, ele volta em "Recentes" sem virar favorito.
- [ ] Dada uma refeição excluída, um envio atrasado não a recria.
- [ ] No iPhone, favorito em um toque e texto novo em até 10 segundos, já com sessão aberta. Sem marcar o aparelho de confiança (#110),
  o primeiro registro depois de 12 h sem uso pede login antes.

## Entrega

| PR | Conteúdo |
|---|---|
| 1. `feat: banco e API de nutrição` | Migração, serviços, rotas, testes, demo, `CLAUDE.md` |
| 2. `refactor(frontend): módulos com uso sem servidor` | `AuthGate`, aviso ao sair, apagar rascunhos e destaque passam a valer por módulo, sem mudar o comportamento dos treinos |
| 3. `feat: registro de refeição` | Módulo no seletor, Hoje, Favoritos, rascunho e fila, e2e |
| 4. `feat: histórico de nutrição` | Histórico, correção e exclusão, ajustes do teste no iPhone. Fecha a #104 |

O módulo só entra em `registry.ts` no PR 3, quando já tem telas. O PR 2 é separado porque mexe em login e em
rascunho de treino.

## Alternativas descartadas

- **Banco de alimentos ou estimativa por IA:** muito trabalho e números com falsa precisão; o hábito vem antes.
- **Tipo de refeição:** é mais um toque por registro, e o horário já diz.
- **Repetir o dia inteiro de ontem com um toque:** grava o que talvez não tenha sido comido.
- **Só um contador por refeição (`revision`):** era a primeira versão desta spec. Uma cópia velha, editada mais
  vezes, vencia sem aviso (#153).
- **Tirar a fila e o armazenamento dos treinos para um código comum:** mexe no que funciona para economizar pouco.
  Vale rever quando um terceiro módulo (estudos) precisar.
- **Guardar as refeições nas tabelas de treinos ou `goals`:** domínios diferentes.

## Decisões do dono

"Repetir o de ontem" copia só a refeição deste horário, não há meta diária, e os demais pontos seguem a
recomendação.

| Pergunta | Recomendação |
|---|---|
| Calorias e proteína à vista no registro, ou atrás de "Detalhes"? | Atrás: o caminho comum fica com um campo só |
| "Repetir o de ontem" é a refeição deste horário ou o dia inteiro? | A deste horário, com a lista de ontem a um toque |
| Separar por café, almoço, jantar? | Não; o horário basta |
| Meta diária de proteína ou calorias? | Não agora; primeiro o hábito de registrar |
| "Recentes" automáticos além dos favoritos? | Sim: funcionam desde o primeiro dia, sem cadastro |
| Fazer a #110 (sessão mais longa) antes do PR 3? | Feita ([0110](0110-aparelho-de-confianca.md)): marcar o aparelho de confiança no login |

Depende de testar no aparelho: se o iOS preserva o armazenamento local depois de dias sem uso.
