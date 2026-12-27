import { describe, expect, it } from 'vitest'
import { periodStart, plural } from './labels'

describe('periodStart', () => {
  it('leva a data à segunda-feira ou ao dia 1, como o backend grava', () => {
    expect(periodStart('week', '2027-05-12')).toBe('2027-05-10') // quarta-feira
    expect(periodStart('week', '2027-05-10')).toBe('2027-05-10') // a própria segunda
    expect(periodStart('week', '2027-05-16')).toBe('2027-05-10') // domingo é o último dia
    expect(periodStart('month', '2027-05-12')).toBe('2027-05-01')
  })

  it('não quebra com um mês ainda sendo digitado', () => {
    for (const typing of ['2', '2027-', '2027-1', 'maio']) expect(periodStart('month', typing)).toBeNull()
  })
})

it('plural', () => {
  expect([0, 1, 2].map((n) => plural(n, 'meta', 'metas'))).toEqual(['0 metas', '1 meta', '2 metas'])
})
