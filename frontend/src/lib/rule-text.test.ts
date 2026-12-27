import { describe, expect, it } from 'vitest'
import { describeCondition, draftRule, parseAmount } from './rule-text'

describe('describeCondition', () => {
  it('escreve a condição em português', () => {
    expect(describeCondition({ field: 'description', op: 'contains', value: 'uber' })).toBe('Descrição contém “uber”')
    expect(describeCondition({ field: 'amount', op: 'lt', value: '0' })).toBe('É uma saída')
  })

  it('não quebra com uma regra malformada no banco', () => {
    expect(describeCondition({})).toBe('Condição que o app não entende')
    expect(describeCondition(null as never)).toBe('Condição que o app não entende')
  })
})

it('parseAmount aceita o jeito brasileiro e o da API', () => {
  expect(parseAmount('-1.234,50')).toBe('-1234.50')
  expect(parseAmount('R$ 10,00')).toBe('10.00')
  expect(parseAmount('-12.5')).toBe('-12.5')
})

describe('draftRule', () => {
  it('usa a descrição do lançamento e a categoria escolhida', () => {
    expect(draftRule({ description: 'Padaria Exemplo', bank_type: null, amount: '-5.00' }, 'cat')).toEqual({
      name: 'Padaria Exemplo',
      conditions: [{ field: 'description', op: 'contains', value: 'Padaria Exemplo' }],
      category_id: 'cat',
    })
  })

  it('sem descrição, usa o tipo do banco', () => {
    expect(draftRule({ description: '', bank_type: 'Tarifa', amount: '-5.00' }, 'cat').conditions).toEqual([
      { field: 'bank_type', op: 'equals', value: 'Tarifa' },
    ])
  })

  it('em Pix com pessoa, não mistura o que sai com o que entra', () => {
    const draft = draftRule(
      { description: 'FULANO DE TESTE', bank_type: 'Transferência enviada pelo Pix', amount: '-5.00' },
      'cat',
    )
    expect(draft.conditions).toContainEqual({ field: 'amount', op: 'lt', value: '0' })
  })
})
