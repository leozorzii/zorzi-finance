import { describe, expect, it } from 'vitest'
import { currentMonth, monthRange, shiftMonth } from './month-range'

describe('monthRange', () => {
  it('devolve primeiro e último dia do mês', () => {
    expect(monthRange('2026-03')).toEqual({ from: '2026-03-01', to: '2026-03-31' })
    expect(monthRange('2026-04')).toEqual({ from: '2026-04-01', to: '2026-04-30' })
  })

  it('trata fevereiro em ano comum e bissexto', () => {
    expect(monthRange('2026-02')?.to).toBe('2026-02-28')
    expect(monthRange('2028-02')?.to).toBe('2028-02-29')
  })

  it('devolve null para texto inválido', () => {
    expect(monthRange('')).toBeNull()
    expect(monthRange('2026-13')).toBeNull()
    expect(monthRange('2026-3')).toBeNull()
  })
})

describe('currentMonth', () => {
  it('formata YYYY-MM com zero à esquerda', () => {
    expect(currentMonth(new Date(2026, 0, 15))).toBe('2026-01')
    expect(currentMonth(new Date(2026, 10, 30))).toBe('2026-11')
  })
})

it('shiftMonth atravessa a virada do ano nos dois sentidos', () => {
  expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  expect(shiftMonth('2025-12', 1)).toBe('2026-01')
  expect(shiftMonth('2026-03', -14)).toBe('2025-01')
})
