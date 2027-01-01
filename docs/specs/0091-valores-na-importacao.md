# 0091: validar valores na importação de CSV

- **Issue:** #91
- **Situação:** implementada

## Problema

Os parsers aceitavam valores fora do formato do banco e fora do limite da coluna `NUMERIC(12, 2)`:

- na fatura, o ponto era sempre tratado como milhar: `7.97` virava R$ 797,00, sem erro;
- um valor enorme era gravado e o painel passava a mostrar totais absurdos ou a responder 500;
- com mais de 2 casas, telas diferentes arredondavam de jeitos diferentes.

## Proposta

Uma validação só, em `importers/money.py`, usada pelos dois parsers (e pelos próximos). Um valor recusado
recusa o arquivo inteiro, na prévia e na confirmação, com a linha e o motivo, sem repetir o valor.

## Regras e casos de borda

| Situação | Resultado esperado |
|---|---|
| Fatura: `7,97`, `- 821,85`, `1.108,96`, `1108,96`, `10`, `7,9` | aceito, como antes |
| Fatura: ponto sem vírgula (`7.97`, `1.234`) ou milhar fora do lugar (`1.23,45`) | recusado |
| Extrato: `-9.00`, `2000.00`, `10`, `7.9` | aceito, como antes |
| Extrato: vírgula ou separador de milhar | recusado |
| Mais de 2 casas, mesmo zeros (`7,970`) | recusado |
| Módulo acima de 9.999.999.999,99 | recusado |
| Zero | recusado, como antes |
| `+`, notação científica, `NaN`, dígitos não ASCII | recusado |

O hash de deduplicação não muda para nenhum valor aceito.

## Dados que já existem

Nada é migrado nem corrigido sozinho: o dado original é intocável. Quem importou um arquivo editado confere o
banco e, se preciso, desfaz a importação e importa o arquivo certo. O PR traz a consulta, somente leitura.

## Critérios de aceite

- [ ] Dado um valor fora do formato, quando o arquivo é enviado, então a prévia recusa com a linha, sem o
  valor (teste: `backend/tests/test_import_amounts.py`)
- [ ] Dado um valor com mais de 2 casas ou acima do limite, então nada é gravado (mesmo arquivo de teste)
- [ ] Os formatos e as fixtures aceitos antes continuam aceitos

## Alternativas descartadas

- Arredondar para 2 casas: mudaria em silêncio o que o banco mandou.
- Aceitar ponto decimal na fatura: `1.234` ficaria ambíguo.

## Em aberto

- Os formatos foram conferidos com a documentação do projeto e as fixtures anonimizadas, não com um arquivo
  real.
- A soma de muitas linhas perto do limite ainda pode passar de `NUMERIC(12, 2)` nos totais do histórico de
  importação (Postgres). Fora deste escopo.
