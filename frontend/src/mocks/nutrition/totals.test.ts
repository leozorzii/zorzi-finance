import { describe, expect, it } from 'vitest'
import { totals } from './totals'

const meal = (values: { kcal?: number; protein?: number } = {}) => ({ time: '12:00', text: 'refeição', ...values })

describe('totais de nutrição', () => {
  it('soma cada nutriente só com o que é conhecido e diz a cobertura', () => {
    expect(totals([meal({ kcal: 520, protein: 31 }), meal({ kcal: 180 }), meal()])).toBe(
      '3 refeições · 700 kcal (em 2 de 3) · 31 g de proteína (em 1 de 3)',
    )
  })

  it('não transforma desconhecido em zero', () => {
    expect(totals([meal({ kcal: 300 })])).toBe('1 refeição · 300 kcal · proteína —')
    expect(totals([meal(), meal()])).toBe('2 refeições · calorias — · proteína —')
  })

  it('mantém o zero informado', () => {
    expect(totals([meal({ kcal: 0, protein: 0 })])).toBe('1 refeição · 0 kcal · 0 g de proteína')
  })
})
