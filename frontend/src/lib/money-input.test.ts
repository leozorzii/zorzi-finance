import { describe, expect, it } from 'vitest'
import { parseAmount } from './money-input'

describe('parseAmount', () => {
  it.each([
    ['150', '150'],
    ['150,5', '150.5'],
    ['1.500,00', '1500.00'],
    ['1.500', '1500'],
    ['R$ 2.000,10', '2000.10'],
    ['99.90', '99.90'],
  ])('%s vira %s', (typed, expected) => {
    expect(parseAmount(typed)).toBe(expected)
  })

  it.each(['', 'abc', '0', '0,00', '-5', '1,234', '1.50,0', '12345678901'])('recusa "%s"', (typed) => {
    expect(parseAmount(typed)).toBeNull()
  })
})
