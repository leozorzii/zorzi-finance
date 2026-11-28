import { describe, expect, it } from 'vitest'
import { getDashboardMock } from './dashboard'

const cents = (value: string) => Math.round(Number(value) * 100)
const MONEY = /^-?\d+\.\d{2}$/

describe('mock do dashboard (formato da API)', () => {
  it('dinheiro é sempre string decimal com 2 casas', () => {
    const d = getDashboardMock('all')

    expect(d.month_spending.total).toMatch(MONEY)
    expect(d.month_spending.daily_cumulative.every((v) => MONEY.test(v))).toBe(true)
    expect(d.categories.items.every((i) => MONEY.test(i.values.week + '') && MONEY.test(i.values.year))).toBe(true)
  })

  it('o acumulado cresce a cada dia e termina no total', () => {
    const d = getDashboardMock('all')
    const cumulative = d.month_spending.daily_cumulative.map(cents)

    expect(cumulative).toHaveLength(d.period.today)
    cumulative.forEach((value, i) => i > 0 && expect(value).toBeGreaterThanOrEqual(cumulative[i - 1]))
    expect(cumulative.at(-1)).toBe(cents(d.month_spending.total))
  })

  it('filtrar por cartão devolve só aquele cartão', () => {
    for (const bank of ['nubank', 'inter'] as const) {
      const d = getDashboardMock(bank)

      expect(d.bank).toBe(bank)
      expect(d.banks_by_day.series.map((s) => s.bank)).toEqual([bank])
      expect(d.categories.by_bank.map((r) => r.bank)).toEqual([bank])
      expect(d.seasonality.years[0].by_bank.map((r) => r.bank)).toEqual([bank])
    }
  })

  it('"Todos" é exatamente Nubank + Inter (gasto do mês e categorias)', () => {
    const all = getDashboardMock('all')
    const nu = getDashboardMock('nubank')
    const inter = getDashboardMock('inter')

    expect(cents(all.month_spending.total)).toBe(
      cents(nu.month_spending.total) + cents(inter.month_spending.total),
    )
    for (const period of all.categories.periods) {
      const parts = [nu, inter].map((d) => cents(d.categories.periods.find((p) => p.key === period.key)!.total))
      expect(cents(period.total)).toBe(parts[0] + parts[1])
    }
  })

  it('os itens de categoria fecham com o total de cada período', () => {
    const d = getDashboardMock('all')

    for (const period of d.categories.periods) {
      const itemsTotal = d.categories.items.reduce((acc, item) => acc + cents(item.values[period.key]), 0)
      expect(itemsTotal).toBe(cents(period.total))
    }
  })

  it('a tabela por cartão fecha com o total do período', () => {
    const d = getDashboardMock('all')

    for (const period of d.categories.periods) {
      const rows = d.categories.by_bank.reduce((acc, row) => acc + cents(row[period.key]), 0)
      expect(rows).toBe(cents(period.total))
    }
  })

  it('não há categoria zerada nem grupo inexistente', () => {
    for (const bank of ['all', 'nubank', 'inter'] as const) {
      const d = getDashboardMock(bank)
      const groups = new Set(d.categories.groups.map((g) => g.id))

      for (const item of d.categories.items) {
        expect(cents(item.values.month)).toBeGreaterThan(0)
        expect(groups.has(item.group_id)).toBe(true)
      }
    }
  })

  it('séries por dia: mês corrente até hoje, meses anteriores inteiros', () => {
    const d = getDashboardMock('all')

    for (const series of d.banks_by_day.series) {
      expect(series.current).toHaveLength(d.period.today)
      expect(series.previous).toHaveLength(2)
      expect(series.previous.every((m) => m.length >= 30)).toBe(true)
    }
  })

  it('radar: 12 posições, mês sem dado é null e anos aparecem do mais novo ao mais antigo', () => {
    const { years } = getDashboardMock('all').seasonality

    expect(years.map((y) => y.year)).toEqual([2026, 2025])
    expect(years.every((y) => y.months.length === 12)).toBe(true)
    expect(years[0].months.at(-1)).toBeNull()
    expect(years[1].months.every((m) => m !== null)).toBe(true)
    expect(years[1].total_delta_pct).toBeNull() // sem 2024 para comparar
  })

  it('percentuais são strings com sinal (ou null)', () => {
    const d = getDashboardMock('all')

    for (const value of [
      d.month_spending.delta_pct,
      d.banks_by_day.delta_pct,
      ...d.categories.periods.map((p) => p.delta_pct),
    ]) {
      expect(value === null || /^-?\d+\.\d$/.test(value)).toBe(true)
    }
  })

  it('é determinista: duas chamadas dão o mesmo resultado', () => {
    expect(getDashboardMock('nubank')).toEqual(getDashboardMock('nubank'))
  })
})
