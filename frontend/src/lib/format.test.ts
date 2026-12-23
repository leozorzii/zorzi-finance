import { describe, expect, it } from 'vitest'
import { deltaSemantics, makeFormatters, toNumber } from './format'

// Intl usa espaço sem quebra (U+00A0) entre "R$" e o número.
const nbsp = (s: string) => s.replace(/\s/g, ' ')

describe('makeFormatters (pt-BR)', () => {
  const f = makeFormatters()

  it('formata moeda com e sem centavos', () => {
    expect(nbsp(f.moneyExact(1108.96))).toBe('R$ 1.108,96')
    expect(nbsp(f.money(1108.96))).toBe('R$ 1.109')
  })

  it('formata valores negativos e zero', () => {
    expect(nbsp(f.moneyExact(0))).toBe('R$ 0,00')
    expect(nbsp(f.moneyExact(-7.97))).toContain('7,97')
  })

  it('formata percentual com vírgula e uma casa', () => {
    expect(f.percent(12.4)).toBe('12,4%')
    expect(f.percent(2.5)).toBe('2,5%')
    expect(f.percent(22)).toBe('22%')
  })

  it('formata compacto sem inglês', () => {
    expect(nbsp(f.compactMoney(9000))).toMatch(/^R\$ 9 mil$/)
    expect(nbsp(f.compactMoney(7500))).toBe('R$ 7,5 mil')
    expect(nbsp(f.compact(7500))).toBe('7,5 mil')
  })

  it('formata inteiros com ponto de milhar', () => {
    expect(f.integer(44214)).toBe('44.214')
  })
})

describe('toNumber', () => {
  it('converte string decimal da API', () => {
    expect(toNumber('144.90')).toBe(144.9)
    expect(toNumber('-7.97')).toBe(-7.97)
  })
})

describe('deltaSemantics (gasto)', () => {
  it('aumento de gasto é ruim: seta para cima, tom ruim', () => {
    expect(deltaSemantics(2.5)).toEqual({ direction: 'up', tone: 'bad' })
  })

  it('queda de gasto é boa: seta para baixo, tom bom', () => {
    expect(deltaSemantics(-3.1)).toEqual({ direction: 'down', tone: 'good' })
  })

  it('variação desprezível ou inválida é neutra', () => {
    expect(deltaSemantics(0)).toEqual({ direction: 'flat', tone: 'neutral' })
    expect(deltaSemantics(0.04)).toEqual({ direction: 'flat', tone: 'neutral' })
    expect(deltaSemantics(Number.NaN)).toEqual({ direction: 'flat', tone: 'neutral' })
  })

  it('goodWhen="up" inverte as cores (ex.: poupança)', () => {
    expect(deltaSemantics(5, 'up')).toEqual({ direction: 'up', tone: 'good' })
    expect(deltaSemantics(-5, 'up')).toEqual({ direction: 'down', tone: 'bad' })
  })
})
