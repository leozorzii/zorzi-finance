# 0063: importar o plano anual da planilha como metas

- **Issue:** #63
- **Situação:** aceita

## Problema

Quem já planeja o ano numa planilha precisa redigitar tudo na tela Metas, mês a mês. Exemplo inventado: a
planilha prevê R$ 1.140,00 de supermercado em janeiro e R$ 1.180,00 em fevereiro. No app, isso são duas
edições de uma meta só, e faltam dez meses.

A planilha **não é um extrato**. Ela diz quanto se pretende gastar por linha e mês, não o que foi gasto.
Gravá-la como lançamento contaria o gasto duas vezes, junto com os CSVs do banco.

## Proposta

Em Metas, o botão "Importar plano anual" recebe o `.xlsx` e mostra uma prévia com as linhas da aba `ANUAL`.
Para cada linha com valor, a pessoa escolhe um destino:

- **limite de uma categoria** de gasto (várias linhas podem somar na mesma);
- **aporte** (a meta `saving`);
- **não importar**.

A prévia mostra, por mês, quanto virou limite, quanto virou aporte, quanto ficou de fora e quanto ainda está sem
destino. Ao confirmar, cada categoria ganha uma meta mensal com um valor por mês. A importação pode ser desfeita.

**Fora do escopo:** abas `REALIZADO`, `COMPARATIVO` e `PAINEL`, receitas, gastos fixos, criação de categorias,
outros modelos de planilha e sugestões por IA.

### Por dentro

- `importers/annual_plan.py`: função pura, `bytes` → `AnnualPlan` (ano, linhas e total de cada mês). Não usa
  `ParsedTransaction` nem `detect.py`, que são de lançamentos.
- `app/plan_check.py`: `python -m app.plan_check CAMINHO` lê o arquivo e imprime só `OK` ou o problema, com a
  coordenada quando houver uma, nunca nomes, valores ou o caminho. Não abre o banco. Sai com código 1 se houver
  problema.
- `services/plan_imports.py`: prévia, confirmação numa transação só e desfazer.
- `POST /plan-imports/preview`: recebe o arquivo e, opcionalmente, as escolhas já feitas (`choices`), e não grava
  nada. O resumo por mês sai do backend, pela mesma função que a confirmação usa: o front não soma dinheiro.
- `POST /plan-imports`: recebe o mesmo arquivo e `choices`, um JSON `{"26": "<id da categoria>", "71": "saving",
  "16": "skip"}` (número da linha na planilha → destino). Como o destino é preso ao número da linha, a tela guarda
  uma cópia do arquivo na memória: salvar a planilha no Excel entre a prévia e a confirmação não troca o que foi
  conferido, e escolher outro arquivo descarta a prévia e as escolhas.
- `GET /plan-imports` e `DELETE /plan-imports/{id}` (devolve `removed` e `kept`). O desfazer trava as metas antes de
  comparar, para não apagar uma edição feita ao mesmo tempo.
- `GET /goals` ganha, em cada meta, `versions` (vigências e valores) e `this_period` (começo do período de hoje). A
  tela usa os dois para saber o que uma edição apagaria.
- Tabela `plan_imports`: `id`, `filename`, `year`, `created_at`.
- Tabela `plan_import_goals`: importação, meta criada e uma cópia das versões gravadas, em JSON. "Editada depois"
  quer dizer que as versões de hoje são diferentes da cópia.
- Dependência nova: `openpyxl` (MIT). Lê fórmulas e resultados guardados sem precisar do pandas, que o roadmap
  previa.

### Leitura da planilha

A estrutura é reconhecida pelo conteúdo, nunca pelo número da linha: a própria planilha ensina a inserir contas
no meio dos grupos.

1. Aba `ANUAL`, com 12 meses seguidos, de janeiro a dezembro do mesmo ano, em `B2:M2`.
2. `GRUPO` no cabeçalho da coluna P.
3. Linhas de despesa: entre `3. DESPESAS E DESEMBOLSOS` e `TOTAL DESEMBOLSOS`, com a coluna P preenchida. O texto
   de P só é mostrado na prévia: ele não decide destino nem subtotal.
4. Os subtotais dos grupos têm P vazia e numeração de dois níveis no **resultado** do rótulo (`3.1 MORADIA`; as
   contas têm três, `3.1.1`). Cada subtotal tem de ser igual à soma das linhas abaixo dele, até o próximo. Assim, um
   valor digitado direto num subtotal não some.
5. O `openpyxl` lê só os resultados guardados; quais células vêm de uma fórmula sai da conferência do XML, sem
   expandi-las. O app **não calcula fórmulas**: a
   garantia vale para os resultados guardados. Se o cálculo automático do Excel estiver desligado, eles podem estar
   velhos, e o app não tem como saber.
6. O `openpyxl` devolve `float`. A conversão é imediata, por `Decimal(str(valor))`. Nenhuma soma é feita em `float`.
7. A conferência usa os valores **antes** do arredondamento, em cada mês: cada subtotal, a linha `3. DESPESAS E
   DESEMBOLSOS` e `TOTAL DESEMBOLSOS`, um por um. A tolerância é de um centésimo de centavo, que é folga para o ruído
   do `float`. Tolerar meio centavo por célula, com 30 linhas, esconderia um erro de 15 centavos.
8. Só depois cada célula é arredondada para centavos, meio para cima. Daqui em diante, **"total da planilha" é a soma
   das células arredondadas**. Só difere do total exibido por ela se houver frações de centavo nas células.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Fórmula sem resultado guardado, mesmo numa parte de fórmula matricial (arquivo salvo por um programa que não calcula) | 422, pedindo para abrir no Excel ou LibreOffice e salvar. Nunca vira zero |
| Célula de mês com texto (mesmo vazio, vindo de fórmula), data, `VERDADEIRO`, erro (`#REF!`) ou valor negativo | 422 com a coordenada (`F32`), sem mostrar o valor |
| Sobra de conta do Excel, até um milionésimo abaixo de zero (`-2,7E-17`) | Vale zero |
| Linha com valor e sem grupo, fora dos subtotais | 422 com o número da linha |
| Subtotal diferente da soma das suas linhas | 422 com a coordenada |
| Soma das linhas diferente de `3. DESPESAS…` ou de `TOTAL DESEMBOLSOS` | 422 com o mês. Nada é importado pela metade |
| Conta inserida no meio de um grupo | Entra normalmente |
| Linha sem valor no ano | Não aparece na prévia |
| Plano sem nenhum valor | 422 |
| Mês cujo total não cabe em `NUMERIC(12, 2)`, ou ano fora de 2000 a 2098 (a tela Metas só consulta até 2099) | 422 |
| Linha com valor e sem destino escolhido | Na prévia, aparece como "sem destino". Ao confirmar, 422: ficar de fora é uma escolha, não um esquecimento |
| Escolha para uma linha que não está na prévia, linha repetida, destino desconhecido ou categoria que não é de gasto | 422 |
| Todas as linhas em "não importar" | 422: não há meta para criar |
| Meses seguidos com o mesmo valor, já somadas as linhas do destino | Uma `GoalVersion` só |
| Mês com previsto zero | Versão com `amount` vazio: não há meta nesse mês (o banco exige `amount > 0`). Antes do primeiro valor não há versão nenhuma |
| Depois de dezembro | Versão vazia em 1º de janeiro do ano seguinte: o plano de 2027 não vale para 2028. Se dezembro já está vazio, a versão vazia anterior basta |
| Categoria (ou aporte) que já tem meta mensal, mesmo encerrada e já fora da tela Metas | Aparece bloqueada na prévia; ao confirmar, 409. O plano nunca altera uma meta existente |
| Meta semanal da mesma categoria | Não conflita: é outra meta |
| Duas confirmações ao mesmo tempo | Uma grava e a outra recebe 409, nunca 500 |
| Falha no meio da gravação | Nada é gravado |
| Desfazer | Apaga as metas criadas. As que foram editadas depois ficam, e a resposta diz quantas |
| Arquivo acima de 5 MB, ou acima de 50 MB descompactado | 413 |
| Pedido acima de 6 MB (arquivo, escolhas e multipart) | 413 antes de ler o formulário, pelo tamanho declarado ou contando o que chega |
| Nome ou grupo de despesa com mais de 200 caracteres | 422 com a coordenada. Um texto longo na coluna A fora do bloco é ignorado |
| Nomes e grupos somando mais de 100.000 caracteres | 422: um texto repetido não pode inflar a prévia |
| Fórmulas matriciais sobrepostas (o Excel não permite) | 422, como arquivo corrompido |
| Arquivo que não é `.xlsx`, ou está corrompido (inclusive célula repetida, mesmo sem o endereço `r`, ou escrita dentro de outra linha) | 422 em pt-BR. Um `.xlsm` tem a mesma estrutura e é lido; macros não rodam |
| `TOTAL DESEMBOLSOS` depois da linha 2000 | 422: o leitor não vai além, para um arquivo malfeito não travar o app |
| Coluna P mesclada entre várias contas com valor | 422 com a linha: só a primeira célula de uma mesclagem tem o texto |

### Três armadilhas no código atual

1. **`create_goal` faz `commit` a cada meta.** Usá-la num laço quebra o "tudo ou nada". Separe a parte que monta
   a meta da que confirma a transação.
2. **`ended` olha só a última versão.** Com o plano terminando em versão vazia, a meta apareceria como encerrada o
   ano inteiro, e `create_goal` aceitaria sobrescrevê-la. Uma meta só está encerrada se não vale no período de
   hoje **e** não tem valor em nenhuma versão futura. As duas funções devem usar a mesma regra.
3. **`set_amount` apaga as versões posteriores.** Editar janeiro na tela Metas apaga o plano de fevereiro a
   dezembro, e **Encerrar** apaga também. O comportamento continua, mas a tela precisa avisar antes de salvar ou
   encerrar quando houver versões depois do período escolhido (inclusive a vazia do ano seguinte: sem ela, o valor
   de dezembro passaria a valer para sempre).

### Diferença que a tela precisa explicar

A planilha é de **caixa** (quando o dinheiro sai), e as metas contam pela **data da compra**. Uma compra no cartão
em 28/12 conta em dezembro no app e pode estar em janeiro na planilha. A prévia avisa isso em uma frase; a
importação não tenta corrigir.

## Dados que já existem

A migração (`0012`) só cria tabelas. Nenhuma meta muda. `upgrade` e `downgrade` funcionam em SQLite e Postgres, e o
`downgrade` mantém as metas criadas, perdendo só o desfazer.

## Critérios de aceite

Leitura (`backend/tests/test_annual_plan_importer.py`):

- [ ] Dado um plano com fórmulas e resultados guardados, quando é lido, então cada mês bate com o total da planilha
- [ ] Dada uma conta inserida no meio de um grupo, quando é lida, então ela entra e o total continua batendo
- [ ] Dado um arquivo salvo pelo `openpyxl` sem recálculo, quando é lido, então dá erro, e não zeros
- [ ] Cada erro da tabela tem um teste, e nenhuma mensagem mostra descrição ou valor

Gravação (`backend/tests/test_plan_imports_api.py`):

- [ ] Para cada mês **e cada destino**, a meta lida do banco tem o valor escrito à mão no teste, e limites + aporte +
      fora = total da planilha, ao centavo. Só a soma não basta: trocar duas categorias entre si não a mudaria
- [ ] Dado um erro na última meta, quando se confirma, então não sobra nenhuma
- [ ] Dada uma meta do plano, quando é vista em janeiro, então `ended` é falso; em janeiro do ano seguinte, ela não vale
- [ ] Os testes atuais de metas passam sem alteração
- [ ] Desfazer preserva a meta editada depois da importação
- [ ] Duas confirmações ao mesmo tempo, em conexões separadas: uma grava tudo e a outra não deixa nada

Tela:

- [ ] Um teste de ponta a ponta importa, confere o valor de dois meses diferentes na tela Metas e desfaz
- [ ] Funciona em 375 px, nos temas claro e escuro

Os testes geram a planilha em memória. **Nenhum `.xlsx` entra no repositório**: `check_private_files.py` continua
bloqueando o formato. Como o `openpyxl` não grava o resultado das fórmulas, o gerador dos testes precisa escrever
esse resultado no XML da célula (`<f>` e `<v>`); usar só números fixos não testaria o caso real.

### Conferência com o arquivo de estudo

`fluxo-de-caixa-ficticio.xlsx` fica fora do git e serve para conferir à mão, num banco sem metas (a demo já tem
metas de Alimentação e de aporte, que bloqueariam). Valores esperados:

| Medida | Valor |
|---|---|
| Linhas de despesa com grupo | 47, das quais 30 com valor |
| Total do ano | R$ 96.638,85 |
| `3.2.1` → Alimentação, janeiro e fevereiro | R$ 1.140,00 e R$ 1.180,00 |
| `3.4.1`, `3.4.2`, `3.4.3` e `3.4.5` → Saúde, março | R$ 1.002,83 |
| `3.5.4` → Educação | R$ 69,25 de abril a setembro, sem meta nos outros meses |
| `3.11.1` → aporte | R$ 450,00 por mês |

## Alternativas descartadas

- **Criar lançamentos:** contaria o gasto em dobro.
- **Criar gastos fixos:** a planilha não tem dia de vencimento, que é obrigatório. E "FIXA" nela quer dizer
  recorrente, não valor constante: energia é FIXA e muda todo mês.
- **Calcular as fórmulas no app:** exigiria um motor de planilha; o Excel já guardou o resultado.
- **Repartir as linhas por IA agora:** sem um gabarito não dá para saber se ajuda. Vira outra spec.
- **Atualizar metas existentes:** o desfazer precisaria restaurar o histórico anterior.
- **Somar o resumo no front:** haveria duas contas do mesmo dinheiro, e a tela poderia mostrar um total diferente do
  que seria gravado.

## Em aberto

- **Categorias que faltam.** O app não tem Moradia, Transporte (além de por app), Dívidas nem Impostos, e não
  permite criar categorias. No arquivo de estudo, cerca de 59% do previsto (R$ 56.623,27) fica de fora por isso.
  Criar categorias é a issue #64 e, sem resposta em contrário, vem depois desta. A prévia mostra o valor de fora.
- **O plano do ano seguinte.** Existe uma meta só por categoria, e o plano nunca altera uma que já existe. Então, com
  as metas de 2027 gravadas, o plano de 2028 encontra as mesmas categorias bloqueadas. Continuar uma meta já
  encerrada exigiria que o desfazer restaurasse o histórico dela; fica para outra spec, antes de janeiro de 2028.
- **O que ficou de fora** aparece na prévia, mas não é gravado: para rever, é preciso abrir a planilha de novo.
- **Arquivo original.** A leitura foi testada só com a versão fictícia, que tem a mesma estrutura. Falta o dono
  rodar a conferência local no original.
