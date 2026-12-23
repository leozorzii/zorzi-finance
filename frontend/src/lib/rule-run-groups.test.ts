import { expect, it } from 'vitest'
import type { ProposedChange } from '@/types/api'
import { groupChanges, preselected, toChoices } from './rule-run-groups'

const change = (id: string, patch: Partial<ProposedChange> = {}): ProposedChange => ({
  transaction_id: id,
  from_category_id: 'a',
  to_category_id: 'b',
  date: '2026-01-01',
  description: 'Loja',
  bank_type: null,
  amount: '-1.00',
  rule_name: 'Regra',
  origin_known: true,
  ...patch,
})

it('agrupa mudanças iguais e separa as de origem desconhecida', () => {
  const groups = groupChanges([change('3', { origin_known: false }), change('1'), change('2')])
  expect(groups.map((group) => [group.originKnown, group.changes.length])).toEqual([
    [true, 2],
    [false, 1],
  ])
})

it('só pré-seleciona o que com certeza veio de regra', () => {
  const changes = [change('1'), change('2', { origin_known: false })]
  expect([...preselected(changes)]).toEqual(['1'])
  expect(toChoices(changes, new Set(['2']))).toEqual([
    { transaction_id: '2', from_category_id: 'a', to_category_id: 'b' },
  ])
})
