import { describe, expect, it } from 'vitest'
import { dashboardFixture } from '@/test/dashboard-fixture'
import { isDashboardEmpty, isMonthEmpty, toBentoProps } from './to-bento-props'

describe('toBentoProps', () => {
  it('mostra as contas de outras instituições em vez de sumir com elas', () => {
    const props = toBentoProps(dashboardFixture())
    expect(props.waves.extra?.label).toBe('Outras contas')
    expect(props.waves.label).toBe('Nubank × Outras contas')
  })

  it('pinta as categorias com a etiqueta delas, nunca com a cor do cartão', () => {
    const colors = JSON.stringify(toBentoProps(dashboardFixture()).categories)
    expect(colors).toContain('var(--tag-2)')
    expect(colors).toContain('var(--tag-neutral)') // sem categoria = neutra
    expect(colors).not.toContain('--cat-')
  })

  it('diz qual data está valendo', () => {
    const caption = (basis: 'date' | 'effective_date') =>
      JSON.stringify(toBentoProps(dashboardFixture({ basis })))
    expect(caption('date')).toContain('data da compra')
    expect(caption('effective_date')).toContain('data de caixa')
  })
})

describe('texto da comparação do mês', () => {
  const monthCompare = (isPartial: boolean) => {
    const base = dashboardFixture()
    const data = { ...base, period: { ...base.period, is_partial: isPartial } }
    return toBentoProps(data).categories.periods.find((p) => p.label === 'Mês')?.compare
  }

  it('no mês em andamento, compara os mesmos dias', () => {
    expect(monthCompare(true)).toContain('nos mesmos dias do mês anterior')
  })

  it('no mês encerrado, compara com o mês anterior inteiro', () => {
    expect(monthCompare(false)).toContain('no mês anterior inteiro')
    expect(monthCompare(false)).not.toContain('mesmos dias')
  })
})

describe('estados vazios', () => {
  it('o dia 1º, com um único ponto, não é vazio', () => {
    const first = dashboardFixture({
      month_spending: { gross: '10.00', refunds: '0.00', total: '10.00', average_per_day: '10.00', delta_pct: null, daily_cumulative: ['10.00'] },
    })
    expect(isDashboardEmpty(first)).toBe(false)
    expect(isMonthEmpty(first)).toBe(false)
  })

  it('mês todo reembolsado (líquido zero) não é vazio', () => {
    const data = dashboardFixture()
    const refunded = {
      ...data,
      month_spending: { ...data.month_spending, refunds: '60.00', total: '0.00', daily_cumulative: ['0.00'] },
    }
    expect(isMonthEmpty(refunded)).toBe(false)
  })

  it('separa mês sem gasto de histórico sem gasto', () => {
    const data = dashboardFixture()
    const quietMonth = {
      ...data,
      month_spending: { ...data.month_spending, gross: '0.00', total: '0.00', daily_cumulative: ['0.00', '0.00'] },
    }
    expect(isMonthEmpty(quietMonth)).toBe(true)
    expect(isDashboardEmpty(quietMonth)).toBe(false)
    const [year] = data.seasonality.years
    expect(isDashboardEmpty({ ...quietMonth, seasonality: { years: [{ ...year, transaction_count: 0 }] } })).toBe(true)
  })
})
