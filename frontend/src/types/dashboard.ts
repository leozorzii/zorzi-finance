import type { Institution } from './api'
import type { Bank } from './bank'

/**
 * Resposta de GET /dashboard (snake_case; espelho de backend/app/schemas/dashboard.py).
 * Dinheiro é sempre string decimal ("144.90"); percentuais são string com sinal ("2.5", "-3.1").
 * O front converte para número só para desenhar e formatar.
 */
export type Money = string
export type Percent = string | null // null = sem base de comparação

/** `date` = quando comprou; `effective_date` = quando o dinheiro sai (vencimento da fatura). */
export type DateBasis = 'date' | 'effective_date'
export type PeriodKey = 'week' | 'month' | 'year'

export interface DashboardResponse {
  bank: Bank
  basis: DateBasis
  currency: 'BRL'
  period: {
    year: number
    month: number // 1-12
    days_in_month: number
    today: number // último dia considerado: hoje no mês corrente, o último dia nos demais
    is_partial: boolean // o mês ainda não acabou
  }
  /** Card A: gasto acumulado dia a dia no mês corrente. */
  month_spending: {
    /** O que saiu, a parte dos reembolsos que abateu e o líquido (`total` = gross - refunds). */
    gross: Money
    refunds: Money
    total: Money
    average_per_day: Money
    delta_pct: Percent // vs. o mesmo ponto do mês anterior
    daily_cumulative: Money[] // índice 0 = dia 1, até `today`
  }
  /** Card B: gasto por dia, um bloco por instituição com conta cadastrada (ou só a escolhida). */
  banks_by_day: {
    average_per_day: Money
    delta_pct: Percent
    series: {
      bank: Institution
      current: Money[] // dias 1..today
      previous: Money[][] // meses anteriores, do mais recente ao mais antigo, mês inteiro
    }[]
  }
  /** Treemap + tabela. */
  categories: {
    /** Cada categoria é o seu próprio grupo, com a cor que tem no resto do app (`tag-N`). */
    groups: { id: string; name: string; color: string | null }[]
    periods: { key: PeriodKey; total: Money; delta_pct: Percent; previous_total: Money }[]
    items: {
      id: string
      name: string
      group_id: string
      values: Record<PeriodKey, Money> // líquido
      month_gross: Money
      month_refunds: Money
    }[]
    by_bank: ({ bank: Institution } & Record<PeriodKey, Money>)[]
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
      by_bank: { bank: Institution; total: Money }[]
    }[]
  }
}
