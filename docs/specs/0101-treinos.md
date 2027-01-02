# 0101: módulo de treinos

- **Issue:** #101
- **Situação:** implementada (falta medir o registro no iPhone)
- **Depende de:** #100 (casca de módulos e instalação na Tela de Início), #94 (rota sob demanda e erro isolado) e
  #95 (uso pela rede privada)
- **Relacionada:** #110 (sessão mais longa em aparelho de confiança, com spec própria)
- **Atualizada em 01/01/2027:** [evolução de carga, recordes e sugestão de carga](#novo-escopo-carga-e-recordes)

## Problema

Não há onde registrar treino, então não há histórico: na hora de escolher a carga, o jeito é lembrar. O registro
só vai acontecer se levar poucos segundos, no celular, com uma mão.

Além de musculação, a semana pode ter atividade esportiva (por exemplo, futevôlei), que não tem séries nem carga.

## Proposta

Um módulo em `/treinos` com:

- **fichas** (Treino A, Treino B...) e **atividades** (um esporte);
- uma **divisão semanal** editável: o que está previsto para cada dia;
- registro de **séries** (repetições e carga) já preenchidas com a última vez;
- registro de **atividade** (duração e esforço percebido);
- **histórico** por dia e por exercício;
- o que está sendo registrado **guardado no aparelho** até o servidor confirmar.

Meta de uso: até **10 segundos** por registro comum.

### Fora do escopo

Biblioteca pronta de exercícios, vídeos, GPS, planos automáticos, gráficos de volume, séries por semana, sequência
de semanas, cronômetro de descanso, notificações, tela "Hoje" juntando módulos, cruzamento com outros módulos, IA, importar dados de outros
apps, editar ou excluir um treino antigo sem o servidor, **abrir o app sem o servidor** (fica para depois).

### Divisão semanal de exemplo

O app **começa vazio**: nada disto fica no código nem no seed do app real. É um ponto de partida para quem quiser
copiar na tela, e é o que a demo usa.

| Dia | Previsto | Tipo |
|---|---|---|
| Segunda | Treino A (empurrar) | musculação |
| Terça | Treino B (pernas) | musculação |
| Quarta | descanso | |
| Quinta | Treino C (puxar) | musculação |
| Sexta | descanso | |
| Sábado | Futevôlei | atividade |
| Domingo | descanso | |

A divisão é uma **sugestão, não uma trava**: dá para registrar qualquer ficha ou atividade em qualquer dia.

## Telas e fluxo de registro

Quatro páginas no módulo (barra inferior em 375 px): **Hoje** (`/treinos`), **Histórico**
(`/treinos/historico`), **Fichas** (`/treinos/fichas`) e **Semana** (`/treinos/semana`).

### Hoje

De cima para baixo:

1. Aviso de estado, quando houver (sem servidor, treino não enviado, treino antigo em aberto).
2. **Card de anéis** com a lista do dia (ver [Visual](#visual)).
3. Botão principal: **Começar Treino A**, **Registrar Futevôlei** ou, em dia de descanso, **Treinar mesmo assim**.
4. "Outro treino": as outras fichas e atividades, mais **treino livre** e **atividade avulsa**.

### Registrar musculação

Os exercícios da ficha aparecem na ordem dela. O atual fica aberto e os outros, recolhidos. Cada série é uma
linha:

```
Supino reto
1   10 reps   40 kg    ✓ enviada
2   [−] 10 [+]   [−] 40 [+] kg    ( Confirmar )
    última vez: 10 × 40 kg
```

- A série vem preenchida; **um toque em Confirmar** a registra e abre a próxima.
- `−`/`+` mudam 1 repetição ou 2,5 kg. Tocar no número abre o teclado decimal; vírgula ou ponto.
- Tocar numa série confirmada permite corrigir ou remover.
- **+ série** e **+ exercício** (um já cadastrado) valem só para o treino do dia; a ficha não muda.
- Não é preciso "encerrar": o treino existe desde a primeira série. **Concluir** é opcional e abre o esforço
  percebido e a anotação.
- Alvos de toque de pelo menos 44 px, com o botão Confirmar no alcance do polegar.

### Registrar atividade

Uma tela só: duração (atalhos 30, 45, 60, 90 min, ou digitar), esforço de 1 a 10 (opcional), anotação (opcional)
e **Salvar**. A duração e o atalho já vêm marcados com o valor da última vez. Caminho comum: três toques.

### Registrar outro dia

Um seletor de data, fechado por padrão, mostrando "Hoje". Aceita datas passadas, nunca futuras.

### Fichas

Lista, criação e edição: nome, tipo (musculação ou atividade) e, na musculação, os exercícios em ordem com número
de séries e repetições-alvo (opcional). O exercício é criado ali mesmo, digitando o nome. Criar e editar ficha
exige o servidor.

### Semana

Sete linhas, de segunda a domingo, cada uma com um seletor: descanso, uma ficha ou uma atividade.

### Histórico

Treinos do mais novo para o mais antigo, agrupados por semana. Abrir um treino permite corrigir ou excluir.
Tocar num exercício mostra o histórico dele: dia e séries (`10 × 40 kg`), do mais novo para o mais antigo.

### Estados vazios, carregando e erro

| Tela | Situação | O que aparece |
|---|---|---|
| Hoje | Nenhuma ficha | "Crie sua primeira ficha ou registre uma atividade." com os dois botões |
| Hoje | Sem divisão semanal | Fichas listadas para escolher e o link "Montar a semana" |
| Hoje | Dia de descanso | "Descanso hoje." e **Treinar mesmo assim** |
| Registro | Exercício nunca feito | Campos vazios; Confirmar desabilitado até ter repetições |
| Registro | Ficha sem exercícios | **+ exercício** e o link para editar a ficha |
| Registro | Valor inválido | Mensagem ao lado do campo; nada é registrado |
| Histórico | Nada registrado | "Nenhum treino ainda." com link para Hoje |
| Qualquer | Carregando | Esqueleto; em Hoje, a cópia local aparece na hora e é atualizada depois |
| Qualquer | Erro ao carregar | Mensagem em pt-BR e **Tentar de novo** |
| Qualquer | Erro na tela | `ErrorBoundary` do módulo: finanças continuam funcionando e o rascunho fica |

## Novo escopo: carga e recordes

Decisão de 01/01/2027, depois da primeira versão. Entram **evolução de carga**, **recordes** e **sugestão de aumento
de carga**. Continuam fora: volume e séries por semana, sequência de semanas e cronômetro de descanso. Primeiro só
no demo, com dados inventados ([0131](0131-navegacao-e-telas-mock.md)).

Além de musculação e futevôlei, a pessoa quer registrar **corrida ou caminhada**, com **distância e ritmo**.

### Corrida e caminhada

| Campo | Regra |
|---|---|
| Duração | Como nas outras atividades: obrigatória, de 1 a 600 min |
| Distância | Quilômetros, opcional, maior que zero, com vírgula |
| Ritmo | **Calculado**, nunca digitado: duração ÷ distância, em `min:ss /km` |
| Sem distância | Sem ritmo; o registro vale do mesmo jeito |
| Esforço | Opcional, de 1 a 10 |

As outras atividades não ganham distância. O registro de verdade só com duração e esforço já funciona; guardar a
distância pede um campo novo no banco e na API, num PR de backend, depois.

### Recordes

| Situação | Resultado esperado |
|---|---|
| Exercício com carga | A maior carga já registrada, com as repetições e o dia |
| Peso do corpo | O maior número de repetições numa série |
| Empate | Fica o mais antigo |
| Exercício com séries com e sem carga | A unidade é o quilo: série sem carga não entra no recorde nem na evolução |
| Treino excluído ou corrigido | O recorde é recalculado; nada é gravado |

### Evolução de carga

Por exercício: a maior carga de cada dia em que ele foi feito, nos últimos 12 dias (peso do corpo: o maior número
de repetições). Com menos de dois dias, mostra o valor sem linha. Desenhada em SVG, como os anéis, sem dependência
nova.

A tela Hoje só recebe os dois últimos treinos de cada exercício (`start-data`). A evolução sai do histórico do
exercício (`GET /workouts/exercises/{id}/history`). Os recordes pedem o histórico inteiro: na versão real, a API
passa a devolvê-los (PR de backend, depois).

### Sugestão de aumento de carga

Confirmada em 01/01/2027. Por enquanto aparece só no demo.

Sugere **+2,5 kg** (o mesmo passo do botão `+`) quando, nos **dois** últimos treinos que têm o exercício:

- foram feitas pelo menos as séries previstas na ficha;
- as séries previstas atingiram as repetições-alvo;
- essas séries usaram a mesma carga, igual nos dois treinos.

| Situação | Resultado esperado |
|---|---|
| Ficha sem repetições-alvo, treino livre ou exercício avulso | Sem sugestão |
| Peso do corpo | Sem sugestão |
| Menos de dois treinos com o exercício | Sem sugestão |
| Cargas diferentes entre as séries ou entre os treinos | Sem sugestão |
| Soma passaria de 1000 kg | Sem sugestão |
| Há sugestão | Aparece ao lado da série ("Sugestão: 40 kg"), com **Usar** |

A série continua vindo preenchida com a última vez. A sugestão **nunca preenche nem grava sozinha**.

## Progresso: treinos como jogo

Decisão de 01/01/2027 (#141). Seção nova, **Progresso**, em `/treinos/progresso`. Por enquanto só no demo, com
dados inventados e as duas travas da [0131](0131-navegacao-e-telas-mock.md); sem elas, Treinos continua com quatro
seções. Nada é gravado e nada chama a API. Todos os limites abaixo são **invenção nossa**, ajustáveis.

### Nível e trilhas

| Regra | Valor |
|---|---|
| XP | 100 por treino ou atividade; +20 se completou todas as séries previstas |
| Teto | só os 5 primeiros registros de cada semana (segunda a domingo) dão XP |
| Nível | 1 + XP ÷ 600 |
| Trilhas | um grupo muscular por exercício (Peito, Costas, Pernas, Ombros, Braços, Core) e uma por esporte |
| Nível da trilha | 1 + sessões ÷ 8 |

Não há XP por carga ou recorde, sequência de dias, séries por semana nem cronômetro.

### Rank (híbrido)

Em supino, agachamento, levantamento terra e desenvolvimento, o rank é relativo ao peso corporal: 1RM estimada
(Epley, `carga × (1 + repetições ÷ 30)`, só séries completas de 1 a 10) dividida pelo peso.

| Levantamento | Ferro | Bronze | Prata | Ouro | Platina |
|---|---|---|---|---|---|
| Supino | começo | 0,75 | 1,00 | 1,25 | 1,50 |
| Agachamento | começo | 1,00 | 1,25 | 1,50 | 1,75 |
| Terra | começo | 1,25 | 1,50 | 1,75 | 2,00 |
| Desenvolvimento | começo | 0,50 | 0,65 | 0,80 | 0,95 |

- O rank só é reavaliado quando há uma **nova melhor 1RM estimada**.
- O divisor é o **maior peso registrado desde a última promoção**: emagrecer não promove, nem engordar e emagrecer.
- O rank **não cai**.
- Sem peso informado, não há rank.

Nos outros exercícios vale a **marca pessoal**: a melhor 1RM contra a base (o melhor das 3 primeiras sessões);
com peso do corpo, o recorde de repetições. Não há sexo nem idade: a tabela é meta pessoal, não comparação com
outras pessoas.

### Peso corporal

Um campo em Progresso. No mock ele vive só na memória e avisa que não salva. A versão real pede backend; quando
Saúde existir, o peso passa a vir de lá.

### Esportes e conquistas

Corrida e caminhada: maiores distâncias (marcos de 3, 5, 10 e 21 km) e melhor ritmo. Futevôlei: sessões e horas,
sem placar nem rank. Conquistas são acumuladas, sem prazo e sem dias seguidos.

## Servidor fora do ar

### O que fica no aparelho

Em `localStorage` (pouco texto, gravação simples), só por um módulo, `lib/training-store.ts`, com um número de
versão do formato:

- **rascunhos**: treinos ainda não confirmados pelo servidor;
- **cópia para registrar**: a resposta de `GET /workouts/start-data` (fichas, exercícios, semana, última vez);
- **`device_id` e `device_seq`**: um UUID gerado no primeiro uso e um contador **único do aparelho** (não por
  treino), que sobe a cada mudança. Os dois são guardados e apagados sempre juntos.

Cada toque **grava no aparelho antes** de a série aparecer como feita. Depois o envio roda sozinho. A tela mostra
dois estados diferentes: **salvo no aparelho** e **enviado**.

### Envio

A fila envia ao confirmar, ao abrir o módulo, ao voltar o foco, no evento `online`, a cada 30 s enquanto houver
pendência e no botão **Enviar agora**. Os pedidos de treino têm **tempo limite de 8 s** (hoje `lib/api.ts` não
tem nenhum, e com a rede privada caída o pedido pode ficar pendurado). Cada treino é independente: um com erro não
segura os outros.

| Resposta | O que a fila faz |
|---|---|
| 200 ou 201 | Marca como enviado **até o `device_seq` que foi enviado** e atualiza a `base_version`; se houve mudança mais nova, envia de novo |
| Sem resposta, tempo esgotado ou 5xx (API parada com o front no ar) | Guarda e tenta de novo |
| 401 ou sessão encerrada | Pausa e mantém o rascunho; envia depois do login |
| 409 (mudou em outro aparelho) | Para; mostra as duas versões: **manter a deste aparelho** ou **usar a do servidor** |
| 410 (excluído) | Para; **descartar** ou **salvar como treino novo** (id novo) |
| 403, 413 ou 422 | Para e mostra a mensagem; mantém o rascunho para corrigir ou descartar |

**Decisão do dono (#153):** quando o mesmo registro é editado no celular e no computador, o app avisa e deixa
escolher qual versão fica. A fila acima já faz isso. A **correção pelo histórico** ainda não: no 409 ela só pede para
abrir o treino de novo, e a correção digitada se perde. Também falta tratar duas abas do mesmo aparelho, que dividem
o `device_id`. Os dois pontos ficam na #153 até serem implementados.

Há **um envio por vez para cada treino**: confirmar a série 2 enquanto a 1 está no ar não a marca como enviada
nem remove o rascunho.

Um rascunho só sai do aparelho quando está todo enviado **e** o treino foi concluído (atividade já nasce
concluída) ou está há 6 h sem mudança. Virar o dia não basta: um treino em andamento às 00:05 continua ali.

Excluir o treino em andamento (inclusive remover a única série confirmada) também **entra na fila**, como um
`DELETE`, e funciona sem servidor. Se depois vier outra série, ela começa um treino com **id novo**.

Nenhuma resposta apaga um rascunho sem a pessoa pedir, fora o caso de sucesso.

### Com o app já aberto

Hoje, se o `/auth/me` não responde, o `AuthGate` esconde tudo. Muda só para o módulo de treinos:

- em `/treinos...`, a tela continua visível e utilizável, com o aviso "Sem o servidor. Salvando no aparelho.";
- nas outras rotas, **nada muda**: finanças continuam escondidas, inclusive ao navegar para lá sem servidor;
- um **401** continua levando ao login e apagando o cache do TanStack Query, mas **não apaga rascunhos**.

Para o `AuthGate` saber a rota, o `BrowserRouter` passa a envolvê-lo (hoje é o contrário, em `App.tsx`). O
`/auth/me` também ganha o tempo limite.

### Abrir o app sem servidor

Fica **para depois** da primeira versão. Fechar o app com o computador fora do alcance e reabrir não mostra nada;
os rascunhos continuam guardados e são enviados quando o servidor voltar. Quando for feito, pede um service
worker que guarde **só a casca** do app e **nunca** resposta de `/api`, e não está na entrega abaixo.

### Sair da conta

- **Sair** tenta enviar as pendências antes. Se sobrar alguma, avisa: "Há 1 treino não enviado. Sair apaga."
  (confirmação na própria tela, sem `window.confirm`).
- Só depois de o logout dar certo, apaga rascunhos, cópia local, `device_id` e `device_seq`. Sair em outra aba apaga do mesmo jeito (o
  armazenamento é o mesmo).
- Sessão expirada, senha redefinida no terminal ou "sair de todos os aparelhos" feito em outro aparelho: aqui é um
  401, e os rascunhos **ficam**.

### Falhas no próprio aparelho

| Situação | Resultado esperado |
|---|---|
| Gravar no aparelho falha (sem espaço, modo restrito) | Aviso "Não deu para salvar no aparelho"; tenta enviar direto e só marca a série como feita se o servidor confirmar |
| Rascunho ilegível ou de formato mais novo | Não trava nem apaga: guarda o texto numa chave à parte e avisa |
| Duas abas no mesmo aparelho | Mesmo `device_id` e mesmos rascunhos; o evento `storage` atualiza a outra |
| Backup restaurado no servidor | Rascunho pendente pode receber 409 e é resolvido na tela |

## Regras e casos de borda

### Última vez ("repetir o último")

- A origem é o treino **mais recente** (por dia e depois por início) que tem **aquele exercício**, em qualquer
  ficha, fora o treino que está sendo registrado. Rascunhos ainda não enviados contam.
- A referência é **congelada no rascunho** quando o treino começa (ou quando o exercício é acrescentado): enviar
  uma série e recarregar não a perde.
- `start-data` devolve os **dois** treinos mais recentes de cada exercício, para que, em outro aparelho ou com o
  armazenamento limpo, ainda sobre a referência depois de excluir o treino em andamento.
- A série *n* vem com os valores da série *n* da última vez.
- Fazendo mais séries que da última vez, a extra copia a série anterior **deste** treino.
- Registro retroativo usa a mesma regra (a mais recente), para funcionar com a cópia local.
- A lógica é uma função pura no front (`lib/workout-prefill.ts`).

### Demais regras

| Situação | Resultado esperado |
|---|---|
| Peso do corpo | Carga vazia ou `0` é gravada como vazia e mostrada como "corpo" |
| Carga | Quilos, `Numeric(6,2)`, de 0,01 a 1000; texto decimal na API; três casas são recusadas |
| Repetições | Inteiro de 1 a 999 |
| Duração | Inteiro de 1 a 600 min; obrigatória na atividade, opcional na musculação |
| Esforço | Inteiro de 1 (muito leve) a 10 (máximo), sempre opcional |
| Nome de ficha e exercício | 1 a 60 caracteres, sem caractere invisível, único sem acento e caixa (409) |
| Treino sem nenhuma série | Não é enviado; se ficar vazio depois de remover tudo, é excluído (ver Envio) |
| Nome do treino | Da ficha; no treino livre, "Treino livre"; na atividade avulsa, digitado e obrigatório (1 a 60) |
| Registro de outro dia | `started_at` fica vazio; no mesmo dia, ordena por `started_at` e, vazio ou igual, por `created_at` |
| Dia do treino | `date` calculada no aparelho em `America/Sao_Paulo`, não a hora em que o servidor recebeu |
| Treino que cruza a meia-noite | Fica no dia em que começou |
| Data futura (pelo `get_today` do servidor) ou antes de 2000 | 422 |
| Treino de dia anterior ainda aberto no aparelho | Aviso em Hoje: **continuar** ou **concluir**; não mistura com o de hoje |
| Dois treinos no mesmo dia | Permitido |
| Excluir ou editar ficha | Treinos passados não mudam (guardam o nome e as séries); o dia na semana vira descanso |
| Rascunho de uma ficha já excluída | Aceito, sem vínculo com a ficha |
| Exercício | Nunca é apagado, só **arquivado** (some das listas, fica no histórico e em rascunhos antigos); criar outro com o mesmo nome oferece reativar |
| Renomear exercício | O histórico passa a mostrar o nome novo |
| Anotação | Até 500 caracteres; nunca vai para log |

## Modelo de dados

Migração nova (a próxima livre; hoje `0014`). Chaves UUID, sem recurso exclusivo do SQLite, instantes em UTC com
fuso (devolvidos como UTC, com `as_utc`).

| Tabela | Colunas principais | Restrições |
|---|---|---|
| `exercises` | `name`, `name_key`, `archived_at` | `name_key` único |
| `workout_templates` | `name`, `name_key`, `kind` (`strength`, `activity`) | `name_key` único; `CheckConstraint` no `kind` |
| `workout_template_exercises` | `template_id` (CASCADE), `exercise_id` (RESTRICT), `position`, `sets`, `target_reps` | único (ficha, exercício) e (ficha, posição); atividade não tem linhas (serviço) |
| `workout_schedule` | `weekday` (0 = segunda), `template_id` (CASCADE) | `weekday` único, de 0 a 6; sem linha = descanso |
| `workouts` | `id` **gerado no aparelho**, `template_id` (SET NULL), `kind`, `title` (cópia do nome), `day`, `created_at`, `started_at` (opcional), `finished_at`, `duration_minutes`, `effort`, `note`, `version`, `device_id`, `device_seq` | `kind`; atividade exige duração; faixas de esforço e duração; índice em `day` |
| `workout_sets` | `id` gerado no aparelho, `workout_id` (CASCADE), `exercise_id` (RESTRICT), `exercise_position`, `set_number`, `reps`, `weight_kg` | único (treino, exercício, série); `reps > 0`; `weight_kg` vazio ou `> 0` |
| `deleted_workouts` | `id` do treino, `deleted_at` | marca para um envio atrasado não ressuscitar |

A divisão semanal **não tem vigência**: ela orienta o dia e a semana atual. O histórico mostra o que foi feito,
sem julgar semanas antigas.

## API

Tudo atrás do portão de acesso (negado por padrão). Arquivos novos em `models/`, `schemas/`, `services/` e
`routers/`; o módulo não importa serviço de finanças.

| Rota | Faz | Respostas |
|---|---|---|
| `GET /workouts/start-data` | Fichas, exercícios ativos, semana, os dois últimos treinos de cada exercício, última duração por atividade e os treinos da semana atual | 200 |
| `GET /workouts?before=&limit=` | Histórico paginado (`limit` até 50) | 200 |
| `GET /workouts/{id}` | Um treino | 200, 404 |
| `PUT /workouts/{id}` | Cria ou substitui o treino **inteiro**, com as séries | 201, 200, 409, 410, 413, 422 |
| `DELETE /workouts/{id}` | Exclui e marca, mesmo um id nunca visto | 204 (também se já não existia) |
| `GET /workouts/exercises`, `POST`, `PATCH /{id}` | Listar, criar, renomear, arquivar e reativar | 409 nome repetido |
| `GET /workouts/exercises/{id}/history?before=&limit=` | Séries por dia | 200, 404 |
| `GET /workouts/templates`, `POST`, `PUT /{id}`, `DELETE /{id}` | Fichas e atividades | 404, 409, 422 |
| `GET /workouts/schedule`, `PUT` | Lê e substitui os sete dias | 422 |

Detalhes fixados no primeiro PR:

- musculação sem nenhuma série é 422; atividade com série também;
- a ficha aceita até 50 exercícios, com 1 a 20 séries cada;
- a paginação usa o cursor opaco `next_before`, devolvido em `before` (treinos do mesmo dia não se perdem);
- o 409 do `PUT` traz `detail` e `current` (o treino do servidor); o de exercício repetido traz `exercise_id` e
  `archived`.

As rotas fixas são declaradas antes de `/workouts/{id}`. Campo desconhecido no corpo é 422. O `PUT` usa teto de
corpo de 64 KB (`core/body_limit.py`) e até 200 séries.

### Reenviar sem duplicar

O corpo do `PUT` leva `device_id`, `device_seq` (o contador do aparelho) e `base_version` (a `version`
que o aparelho conhecia; `0` se nunca enviou). O servidor responde sempre com a `version` atual.

| Situação | Resultado |
|---|---|
| Id nunca visto | Cria, `version = 1` (201) |
| Mesmo aparelho do último envio, `device_seq` maior | Substitui, mesmo com `base_version` velha (a resposta anterior pode ter se perdido) |
| Mesmo aparelho, `device_seq` igual ou menor | Nada muda (200): repetição ou envio atrasado |
| Outro aparelho, `base_version` igual à atual | Substitui |
| Outro aparelho, `base_version` diferente | 409 com a versão do servidor |
| Id em `deleted_workouts` | 410 |

"Manter a deste aparelho" reenvia com a `base_version` recebida no 409. Gravar e excluir passam por um lock no
processo (o app roda com um worker só), e a chave primária garante que não há dois treinos com o mesmo id.

## Visual

Paleta do app inteiro (#117), usada também aqui: **marinho** `#12233D` (45%), **névoa** `#EEF2F6` (45%) e **menta** `#2EE6C5` (10%). A menta é
**só fundo ou gráfico, nunca texto no tema claro**.

| Par | Contraste | Serve para |
|---|---|---|
| marinho sobre névoa | 14,0 | texto no claro |
| névoa sobre marinho | 14,0 | texto no card e no escuro |
| menta sobre marinho | 9,9 | anel e destaque |
| marinho sobre menta | 9,9 | texto do botão Confirmar |
| menta sobre névoa ou branco | 1,4 e 1,6 | **nada**: reprova até o mínimo de 3:1 para gráfico |

Consequências:

- os anéis ficam num **card marinho nos dois temas**;
- no claro, o foco visível é marinho, e a menta aparece só como fundo com texto marinho;
- o escuro usa fundo `#0B1628` e card marinho.

As cores vêm dos tokens do app em `src/index.css`. O bloco `[data-module="training"]` redefine só o destaque
(`--bank-*`), para o cartão escolhido em finanças não colorir os treinos e para a menta ser o destaque do módulo;
o seletor de cartão some nele. O card dos anéis é marinho nos dois temas e usa os tokens `--training-*`. O
`contrast.test.ts` confere os pares de treinos no claro e no escuro.

### Card de anéis e lista do dia

Anéis concêntricos em SVG (`circle` com `stroke-dasharray`), componente próprio, sem dependência nova e sem
Next.js. Semana de segunda a domingo.

| Anel | Cor | Feito / previsto |
|---|---|---|
| Externo: musculação | menta | dias da semana com musculação / dias de musculação na divisão |
| Do meio: atividade | névoa | dias da semana com atividade / dias de atividade na divisão |
| Interno: hoje | `#7DA2D6` | musculação: séries confirmadas / séries da ficha de hoje; atividade prevista: 0 ou 1 de 1 |

Abaixo, a lista do dia: os exercícios da ficha com `feitas/previstas`, ou a atividade com "feita" ou "pendente".

- Ao lado de cada anel, o número em texto ("2 de 3"); a cor nunca é a única informação.
- Sem previsto (sem divisão, descanso): anel só com o trilho e o texto "2 treinos" ou "descanso".
- Acima de 100%: anel cheio e o número real ("4 de 3").
- Treino fora do dia previsto conta normalmente.
- Os rascunhos entram na conta, e a animação respeita `prefers-reduced-motion`.

## Dados que já existem

O módulo não depende do sistema operacional do computador (Windows hoje, Mac depois); o banco muda de máquina
com o `create` e o `restore` do `app.backup`.

A migração só cria tabelas; nada de finanças muda. O `downgrade` apaga as tabelas novas (e os treinos). O backup
atual já leva as tabelas novas. Funciona em SQLite e Postgres. A demo ganha fichas, semana e algumas semanas de
treinos inventados, no mesmo PR do banco.

## Testes

- **Backend** (SQLite e Postgres): `tests/test_workouts_sync.py` (a tabela de reenvio, exclusão, envio
  simultâneo), `test_workouts.py` (faixas, datas com `get_today` trocado, UTC), `test_workout_templates.py`
  (arquivar, excluir ficha sem mudar histórico, nome repetido), teste de migração e o teste de rotas sem cookie,
  que já percorre o OpenAPI.
- **Front, funções puras:** `workout-prefill.test.ts`, `training-store.test.ts` (gravação que falha, formato
  desconhecido), `training-queue.test.ts` (cada linha da tabela de respostas, mudança feita com o envio no ar,
  exclusão sem servidor), sugestão da série 2 depois de enviar a 1 e recarregar, anéis (denominador zero, acima de
  100%), leitura da carga com vírgula.
- **Front, telas:** registro, estados vazios e de erro, `AuthGate` (treinos visível sem resposta, finanças
  escondidas, 401 mantém rascunho, sair apaga com aviso).
- **Ponta a ponta** (`e2e/treinos.spec.ts`, 375 px): criar ficha, registrar duas séries com a API bloqueada entre
  elas (`page.route`), liberar, conferir **um** treino com duas séries; registrar uma atividade; abrir o
  histórico. Limpa o que criou.
- **No iPhone, à mão** (o Playwright usa Chromium): instalado na Tela de Início, com uma mão, cronometrar série e
  atividade (até 10 s); teclado decimal; bloquear a tela entre séries; desligar a rede privada no meio; fechar e
  reabrir o app (com o servidor alcançável, o rascunho está lá); voltar depois de alguns dias e conferir se o armazenamento local continua lá (o iOS pode
  apagá-lo, e isso não foi confirmado).

## Critérios de aceite

Os quatro da #101:

- [x] Dado um exercício já feito, quando o registro é aberto, então vem preenchido com a última carga e
  repetições e um toque confirma a série (teste: `frontend/src/lib/workout-prefill.test.ts` e o e2e).
- [x] Há fichas de treino, registro de séries e histórico por exercício (teste:
  `backend/tests/test_workout_templates.py`, `test_workouts.py` e o e2e).
- [x] Reenviar o mesmo registro não duplica, e o que está sendo registrado não se perde se o servidor não
  responder (teste: `backend/tests/test_workouts_sync.py`, `training-queue.test.ts` e o e2e).
- [x] Passam os testes nos dois bancos e a jornada ponta a ponta, e a demo tem dados inventados (CI).

Desta spec:

- [x] Dada uma atividade, ela é registrada com duração e esforço, sem séries, e aparece no histórico, na semana e
  nos anéis.
- [x] Dada uma divisão semanal vazia ou editada, nada no código impõe dias ou fichas.
- [x] Dado o servidor fora do ar em `/treinos`, o registro continua e nenhuma tela de finanças aparece.
- [x] Dado um treino excluído, um envio atrasado não o recria.
- [ ] Registro comum em até 10 segundos no iPhone, com uma mão, já com sessão aberta. Sem marcar o aparelho de confiança (#110),
  o primeiro registro depois de 12 h sem uso pede login antes.

## Entrega

| PR | Conteúdo |
|---|---|
| 1. `feat: banco e API de treinos` | Migração, serviços, rotas, testes, demo, `CLAUDE.md` |
| 2. `feat: registro de treino` | Hoje, Fichas, musculação e atividade, rascunho, fila, mudança no `AuthGate`, tema |
| 3. `feat: histórico, semana e anéis` | Histórico, edição e exclusão, divisão semanal, card de anéis, e2e completo. Fecha a #101 |

Rascunho e fila entram junto do registro (PR 2), porque são critério de aceite.

## Alternativas descartadas

- **Um pedido por série:** exigiria ordenar criação do treino e das séries na fila; mandar o treino inteiro é
  pequeno e se repete sem risco.
- **IndexedDB:** aguenta mais, mas pede mais código (ou dependência) para pouco texto.
- **Service worker guardando respostas da API:** deixaria dados financeiros no aparelho sem controle.
- **Tabela separada para atividade:** duplicaria histórico, semana e envio; um `kind` resolve.
- **Reaproveitar `goals`:** é de dinheiro.

## Decisões

| Pergunta | Decisão |
|---|---|
| Abrir o app sem o servidor | Depois da primeira versão |
| Sessão mais longa no aparelho de confiança (cerca de 30 dias) | Sim, em spec própria (#110), ligada à [0015](0015-login.md); não faz parte desta entrega |
| Os três anéis (musculação, atividade, hoje) | Servem; não pedem cadastrar meta |
| Esforço de 1 a 10 | Opcional, para não atrasar o registro |
| Paleta marinho, névoa e menta | No app inteiro, inclusive finanças, nos dois temas (#117) |
| Treinos visíveis sem dar para conferir a sessão | Aceito: os dados já estão no aparelho, e o bloqueio de tela é a proteção |

## Em aberto

Só o que depende de testar no aparelho: se o iOS preserva o armazenamento local depois de dias sem uso.
