import type { AnalyticsBentoProps, WaveSet } from '@/components/ui/analytics-bento'
import { makeFormatters, toNumber } from '@/lib/format'
import type { Institution } from '@/types/api'
import { INSTITUTION_LABEL } from '@/types/bank'
import type { DashboardResponse, Percent, PeriodKey } from '@/types/dashboard'
import { categoryColors } from '@/lib/category-style'
import { bentoLabels, MONTHS_SHORT } from './labels'

const PERIOD_LABEL: Record<PeriodKey, string> = { week: '7 dias', month: 'Mês', year: 'Ano' }
const PERIOD_COMPARE: Record<PeriodKey, string> = {
  week: 'nos 7 dias anteriores',
  month: 'nos mesmos dias do mês anterior',
  year: 'no mesmo período do ano anterior',
}

// Mês encerrado é comparado inteiro com inteiro (ver `_same_days` no backend).
const CLOSED_MONTH_COMPARE = 'no mês anterior inteiro'

const WAVE_COLORS: Record<Institution, [string, string]> = {
  nubank: ['var(--wave-nubank-a)', 'var(--wave-nubank-b)'],
  inter: ['var(--wave-inter-a)', 'var(--wave-inter-b)'],
  other: ['var(--wave-other-a)', 'var(--wave-other-b)'],
}

const percent = (value: Percent): number | null => (value === null ? null : Number(value))

/** Nada para mostrar em lugar nenhum: nem no mês, nem no histórico até ele. */
export function isDashboardEmpty(data: DashboardResponse): boolean {
  return data.seasonality.years.every((year) => year.transaction_count === 0)
}

/** O mês escolhido não tem gasto, embora o histórico tenha. */
export function isMonthEmpty(data: DashboardResponse): boolean {
  // Pelo bruto: um mês todo reembolsado teve gasto, e o relatório dele continua disponível.
  return toNumber(data.month_spending.gross) === 0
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

  const wave = (bank: Institution): WaveSet | undefined => {
    const series = data.banks_by_day.series.find((s) => s.bank === bank)
    return series && {
      label: INSTITUTION_LABEL[bank],
      colors: WAVE_COLORS[bank],
      current: series.current.map(toNumber),
      previous: series.previous.map((month) => month.map(toNumber)),
    }
  }

  const periodKeys = data.categories.periods.map((p) => p.key)
  const year = data.seasonality.years
  const caption = data.basis === 'date' ? 'data da compra' : 'data de caixa'

  return {
    trend: {
      label: 'Gastos do mês',
      value: toNumber(data.month_spending.total),
      delta: percent(data.month_spending.delta_pct),
      note: data.period.is_partial ? `Até o dia ${data.period.today} de ${monthName}` : `Mês inteiro · ${monthName}`,
      caption: `Acumulado por dia · ${caption}`,
      series: data.month_spending.daily_cumulative.map((value, i) => ({
        label: bentoLabels.day(i + 1),
        value: toNumber(value),
      })),
    },
    waves: {
      label: data.banks_by_day.series.map((series) => INSTITUTION_LABEL[series.bank]).join(' × ') || 'Gasto por dia',
      value: toNumber(data.banks_by_day.average_per_day),
      delta: percent(data.banks_by_day.delta_pct),
      note: `Média por dia · ${monthName}`,
      days: data.period.days_in_month,
      up: wave('nubank'),
      down: wave('inter'),
      extra: wave('other'),
    },
    categories: {
      title: 'Gastos por categoria',
      initialPeriod: periodKeys.indexOf('month'),
      groups: data.categories.groups.map((g) => ({
        id: g.id,
        name: g.name,
        ...categoryColors(g.color, g.name),
      })),
      periods: data.categories.periods.map((p) => ({
        label: PERIOD_LABEL[p.key],
        total: toNumber(p.total),
        delta: percent(p.delta_pct),
        compare: `vs ${f.money(toNumber(p.previous_total))} ${p.key === 'month' && !data.period.is_partial ? CLOSED_MONTH_COMPARE : PERIOD_COMPARE[p.key]}`,
      })),
      items: data.categories.items.map((item) => ({
        name: item.name,
        group: item.group_id,
        values: periodKeys.map((key) => toNumber(item.values[key])),
      })),
      table: {
        columns: ['Conta', ...periodKeys.map((key) => PERIOD_LABEL[key])],
        rows: data.categories.by_bank.map((row) => ({
          label: INSTITUTION_LABEL[row.bank],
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
        rows: y.by_bank.map((row) => ({ label: INSTITUTION_LABEL[row.bank], value: f.money(toNumber(row.total)) })),
      })),
    },
  }
}
