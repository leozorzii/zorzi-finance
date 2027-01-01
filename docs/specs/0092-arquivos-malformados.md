# 0092: arquivos malformados e identificador repetido

- **Issue:** #92
- **Situação:** implementada

## Problema

Alguns arquivos derrubavam a importação com erro 500 (campo acima de 128 KB, data no fim do calendário), e um
extrato com o mesmo `Identificador` em duas linhas passava na prévia e falhava na confirmação com um 409
"Outra importação estava em andamento", que repetir nunca resolvia.

## Proposta

Todos os casos viram 422 em pt-BR com o número da linha, na prévia e na confirmação, e nada é gravado. A leitura
do CSV e essas conferências ficam em `importers/rows.py`, usada pelos dois parsers (e pelos próximos). A mensagem
não repete o conteúdo do arquivo.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Campo acima de 128 KB ou estrutura que o `csv` recusa | recusado, com a linha |
| Byte NUL em qualquer lugar do arquivo | recusado, com a linha |
| Data antes de 01/01/1900 ou depois de 31/12/2100 | recusado, com a linha |
| `Identificador` repetido no mesmo arquivo | recusado, apontando as duas linhas |
| Mesmo `Identificador` em arquivos diferentes (períodos que se sobrepõem) | como antes: duplicado, é pulado |
| Duas compras idênticas na fatura do cartão | como antes: as duas entram |

## Dados que já existem

Nada muda no banco e o hash de deduplicação é o mesmo.

## Critérios de aceite

- [ ] Dado um identificador repetido, quando a prévia é pedida, então ela aponta a linha, sem 409 (teste:
  `backend/tests/test_malformed_files.py`)
- [ ] Dado um arquivo malformado, então a resposta é 422 com a linha, nunca 500 (mesmo arquivo de teste)

## Alternativas descartadas

- Marcar a linha repetida como duplicada e importar o resto: se as duas linhas forem lançamentos diferentes, uma
  sumiria sem o usuário perceber.

## Em aberto

- Não se sabe se o Nubank repete o `Identificador` de propósito (num estorno, por exemplo). Antes desta mudança
  um arquivo assim também não entrava (409). Se aparecer um caso real, a chave de deduplicação precisa mudar.
