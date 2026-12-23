import type { Bank } from './bank'

/**
 * Formato que a API do dashboard vai devolver (snake_case, como o backend FastAPI).
 * Dinheiro é sempre string decimal ("144.90"); percentuais são string com sinal ("2.5", "-3.1").
 * O front converte para número só para desenhar e formatar.
 */
export type Money = string
export type Percent = string | null // null = sem base de comparação

export type SingleBank = Exclude<Bank, 'all'> | 'other'
export type PeriodKey = 'week' | 'month' | 'year'

export interface DashboardResponse {
  bank: Bank
  currency: 'BRL'
  period: {
    year: number
    month: number // 1-12
    days_in_month: number
    today: number // dia do mês até onde há dados
  }
  /** Card A: gasto acumulado dia a dia no mês corrente. */
  month_spending: {
    total: Money
    average_per_day: Money
    delta_pct: Percent // vs. o mesmo ponto do mês anterior
    daily_cumulative: Money[] // índice 0 = dia 1, até `today`
  }
  /** Card B: gasto por dia, um bloco por cartão (só os cartões selecionados). */
  banks_by_day: {
    average_per_day: Money
    delta_pct: Percent
    series: {
      bank: SingleBank
      current: Money[] // dias 1..today
      previous: Money[][] // meses anteriores, do mais recente ao mais antigo, mês inteiro
    }[]
  }
  /** Treemap + tabela. */
  categories: {
    groups: { id: string; name: string; color_token: string | null }[]
    periods: { key: PeriodKey; total: Money; delta_pct: Percent; previous_total: Money }[]
    items: { id: string; name: string; group_id: string; values: Record<PeriodKey, Money> }[]
    by_bank: ({ bank: SingleBank } & Record<PeriodKey, Money>)[]
  }
  /** Radar: gasto mês a mês. */
  seasonality: {
    years: {
      year: number
      months: (Money | null)[] // 12 posições; null = mês ainda sem dados
      total: Money
      monthly_average: Money
      total_delta_pct: Percent
      average_delta_pct: Percent
      transaction_count: number
      previous_total: Money | null
      by_bank: { bank: SingleBank; total: Money }[]
    }[]
  }
}
