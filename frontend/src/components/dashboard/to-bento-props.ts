import type { AnalyticsBentoProps, WaveSet } from '@/components/ui/analytics-bento'
import { categoryStyle } from '@/lib/category-style'
import { makeFormatters, toNumber } from '@/lib/format'
import { BANK_LABEL } from '@/types/bank'
import type { DashboardResponse, Percent, PeriodKey, SingleBank } from '@/types/dashboard'
import { bentoLabels, MONTHS_SHORT } from './labels'

const PERIOD_LABEL: Record<PeriodKey, string> = { week: 'Semana', month: 'Mês', year: 'Ano' }
const PERIOD_COMPARE: Record<PeriodKey, string> = {
  week: 'na semana anterior',
  month: 'no mês anterior',
  year: 'no ano anterior',
}

const WAVE_COLORS: Record<SingleBank, [string, string]> = {
  nubank: ['var(--wave-nubank-a)', 'var(--wave-nubank-b)'],
  other: ['var(--muted-foreground)', 'var(--foreground)'],
  inter: ['var(--wave-inter-a)', 'var(--wave-inter-b)'],
}

const percent = (value: Percent): number | null => (value === null ? null : Number(value))

/** Não há o que desenhar: sem lançamentos suficientes no mês. */
export function isDashboardEmpty(data: DashboardResponse): boolean {
  return Number(data.month_spending.total) === 0
}

/**
 * Traduz a resposta da API (strings decimais, snake_case) para as props do bento.
 * Só converte e formata: nenhum cálculo financeiro acontece no front.
 */
export function toBentoProps(data: DashboardResponse): Omit<AnalyticsBentoProps, 'labels'> {
  const f = makeFormatters(undefined, data.currency)
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(
    new Date(data.period.year, data.period.month - 1, 1),
  )

  const wave = (bank: SingleBank): WaveSet | undefined => {
    const series = data.banks_by_day.series.find((s) => s.bank === bank)
    return series && {
      label: bank === 'other' ? 'Outros' : BANK_LABEL[bank],
      colors: WAVE_COLORS[bank],
      current: series.current.map(toNumber),
      previous: series.previous.map((month) => month.map(toNumber)),
    }
  }

  const periodKeys = data.categories.periods.map((p) => p.key)
  const year = data.seasonality.years

  return {
    trend: {
      label: 'Gastos do mês',
      value: toNumber(data.month_spending.total),
      delta: percent(data.month_spending.delta_pct),
      note: `Até o dia ${data.period.today} de ${monthName}`,
      caption: `Acumulado por dia · ${monthName}`,
      series: data.month_spending.daily_cumulative.map((value, i) => ({
        label: bentoLabels.day(i + 1),
        value: toNumber(value),
      })),
    },
    waves: {
      label: data.bank === 'all' ? 'Todos os bancos' : BANK_LABEL[data.bank],
      value: toNumber(data.banks_by_day.average_per_day),
      delta: percent(data.banks_by_day.delta_pct),
      note: `Média por dia · ${monthName}`,
      days: data.period.days_in_month,
      up: wave('nubank'),
      down: wave('inter'),
      other: wave('other'),
    },
    categories: {
      title: 'Gastos por categoria',
      groups: data.categories.groups.map((g) => ({
        id: g.id,
        name: g.name,
        color: String(categoryStyle(g.color_token, g.name).style?.backgroundColor ?? "var(--secondary)"),
        ink: String(categoryStyle(g.color_token, g.name).style?.color ?? "var(--secondary-foreground)"),
      })),
      periods: data.categories.periods.map((p) => ({
        label: PERIOD_LABEL[p.key],
        total: toNumber(p.total),
        delta: percent(p.delta_pct),
        compare: `vs ${f.money(toNumber(p.previous_total))} ${PERIOD_COMPARE[p.key]}`,
      })),
      items: data.categories.items.map((item) => ({
        name: item.name,
        group: item.group_id,
        values: periodKeys.map((key) => toNumber(item.values[key])),
      })),
      table: {
        columns: ['Banco', ...periodKeys.map((key) => PERIOD_LABEL[key])],
        rows: data.categories.by_bank.map((row) => ({
          label: row.bank === 'other' ? 'Outros' : BANK_LABEL[row.bank],
          values: periodKeys.map((key) => f.money(toNumber(row[key]))),
        })),
      },
    },
    seasonality: {
      title: 'Gasto por mês',
      axis: MONTHS_SHORT,
      years: year.map((y) => ({
        label: String(y.year),
        values: y.months.map((m) => (m === null ? null : toNumber(m))),
        stats: [
          {
            label: 'Média mensal',
            value: toNumber(y.monthly_average),
            delta: percent(y.average_delta_pct),
            note: `${f.integer(y.transaction_count)} lançamentos`,
          },
          {
            label: 'Total do ano',
            value: toNumber(y.total),
            delta: percent(y.total_delta_pct),
            note:
              y.previous_total === null
                ? 'sem ano anterior'
                : `vs ${f.money(toNumber(y.previous_total))} (${y.year - 1})`,
          },
        ],
        rows: y.by_bank.map((row) => ({ label: row.bank === 'other' ? 'Outros' : BANK_LABEL[row.bank], value: f.money(toNumber(row.total)) })),
      })),
    },
  }
}
