import type { DashboardResponse } from '@/types/dashboard'

/** Resposta de GET /dashboard com números fictícios e pequenos, conferíveis de cabeça. */
export function dashboardFixture(patch: Partial<DashboardResponse> = {}): DashboardResponse {
  return {
    bank: 'all',
    basis: 'date',
    currency: 'BRL',
    period: { year: 2026, month: 11, days_in_month: 30, today: 3, is_partial: true },
    month_spending: {
      gross: '60.00',
      refunds: '0.00',
      total: '60.00',
      average_per_day: '20.00',
      delta_pct: '-25.0',
      daily_cumulative: ['10.00', '10.00', '60.00'],
    },
    banks_by_day: {
      average_per_day: '20.00',
      delta_pct: '-25.0',
      series: [
        { bank: 'nubank', current: ['10.00', '0.00', '30.00'], previous: [['20.00', '30.00', '30.00']] },
        { bank: 'other', current: ['0.00', '0.00', '20.00'], previous: [] },
      ],
    },
    categories: {
      groups: [
        { id: 'cat-food', name: 'Alimentação', color: 'tag-2' },
        { id: 'uncategorized', name: 'Sem categoria', color: 'neutral' },
      ],
      periods: [
        { key: 'week', total: '60.00', delta_pct: null, previous_total: '0.00' },
        { key: 'month', total: '60.00', delta_pct: '-25.0', previous_total: '80.00' },
        { key: 'year', total: '140.00', delta_pct: null, previous_total: '0.00' },
      ],
      items: [
        { id: 'cat-food', name: 'Alimentação', group_id: 'cat-food', values: { week: '40.00', month: '40.00', year: '120.00' }, month_gross: '40.00', month_refunds: '0.00' },
        { id: 'uncategorized', name: 'Sem categoria', group_id: 'uncategorized', values: { week: '20.00', month: '20.00', year: '20.00' }, month_gross: '20.00', month_refunds: '0.00' },
      ],
      by_bank: [
        { bank: 'nubank', week: '40.00', month: '40.00', year: '120.00' },
        { bank: 'other', week: '20.00', month: '20.00', year: '20.00' },
      ],
    },
    seasonality: {
      years: [
        {
          year: 2026,
          months: [null, null, null, null, null, null, null, null, null, '80.00', '60.00', null],
          total: '140.00',
          monthly_average: '70.00',
          total_delta_pct: null,
          average_delta_pct: null,
          transaction_count: 7,
          previous_total: null,
          by_bank: [
            { bank: 'nubank', total: '120.00' },
            { bank: 'other', total: '20.00' },
          ],
        },
      ],
    },
    ...patch,
  }
}
