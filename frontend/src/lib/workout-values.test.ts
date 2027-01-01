import { describe, expect, it } from 'vitest'
import { formatWeight, parseReps, parseWeight, stepWeight, todayInSaoPaulo, weekdayOf } from './workout-values'

describe('parseWeight', () => {
  it.each([
    ['40', '40'],
    ['42,5', '42.5'],
    ['42.50', '42.5'],
    [' 7,25 ', '7.25'],
    ['1000', '1000'],
    ['', null],
    ['0', null],
    ['0,00', null],
  ])('%j vira %j', (typed, value) => {
    expect(parseWeight(typed)).toEqual({ value })
  })

  it.each(['1,234', '1000,5', '-3', 'abc', '1.000,5', ','])('recusa %j', (typed) => {
    expect(parseWeight(typed)).toHaveProperty('error')
  })
})

describe('parseReps', () => {
  it('aceita de 1 a 999', () => {
    expect(parseReps('10')).toEqual({ value: 10 })
    expect(parseReps('999')).toEqual({ value: 999 })
  })

  it.each(['', '0', '1000', '2,5', '-1'])('recusa %j', (typed) => {
    expect(parseReps(typed)).toHaveProperty('error')
  })
})

describe('carga na tela', () => {
  it('muda de 2,5 em 2,5 sem passar dos limites', () => {
    expect(stepWeight('40', 1)).toBe('42,5')
    expect(stepWeight('42,5', -1)).toBe('40')
    expect(stepWeight('', 1)).toBe('2,5')
    expect(stepWeight('2', -1)).toBe('')
    expect(stepWeight('999', 1)).toBe('1000')
  })

  it('mostra o peso do corpo como "corpo"', () => {
    expect(formatWeight(null)).toBe('corpo')
    expect(formatWeight('42.50')).toBe('42,5 kg')
  })
})

describe('datas', () => {
  it('o dia é o de São Paulo, não o do servidor nem o UTC', () => {
    expect(todayInSaoPaulo(new Date('2027-01-02T02:30:00Z'))).toBe('2027-01-01')
  })

  it('segunda é 0', () => {
    expect(weekdayOf('2027-01-04')).toBe(0)
    expect(weekdayOf('2027-01-01')).toBe(4)
  })
})
