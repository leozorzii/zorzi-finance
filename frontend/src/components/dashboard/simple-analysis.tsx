import { CategoryBars } from '@/components/home/category-bars'
import { makeFormatters, toNumber } from '@/lib/format'
import { shiftMonth } from '@/lib/month-range'
import type { DashboardResponse } from '@/types/dashboard'

const fmt = makeFormatters()
const SHOWN = 6
const NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Os últimos 6 meses até o escolhido, como o backend mandou: nada é somado aqui. */
function lastMonths(data: DashboardResponse) {
  const end = `${data.period.year}-${String(data.period.month).padStart(2, '0')}`
  return Array.from({ length: SHOWN }, (_, index) => {
    const [year, month] = shiftMonth(end, index - SHOWN + 1).split('-').map(Number)
    const value = data.seasonality.years.find((item) => item.year === year)?.months[month - 1] ?? null
    return { key: `${year}-${month}`, label: `${NAMES[month - 1]}/${String(year).slice(2)}`, value }
  })
}

/** A análise no celular: barras por mês e categorias em lista. O bento fica para telas largas. */
export function SimpleAnalysis({ data, search }: { data: DashboardResponse; search: string }) {
  const months = lastMonths(data)
  const largest = Math.max(...months.map((month) => (month.value === null ? 0 : toNumber(month.value))), 0)
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Gasto por mês" className="rounded-[28px] border border-border bg-card p-5">
        <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">Gasto por mês</h2>
        <ul className="mt-2 flex flex-col gap-3">
          {months.map((month) => (
            <li key={month.key}>
              <div className="flex justify-between gap-3 text-sm">
                <span>{month.label}</span>
                <span className="tabular-nums">
                  {month.value === null ? (
                    <span className="text-muted-foreground">sem dados</span>
                  ) : (
                    fmt.moneyExact(toNumber(month.value))
                  )}
                </span>
              </div>
              <div aria-hidden className="mt-1 h-2 rounded-full bg-secondary">
                <div
                  className="h-2 rounded-full bg-foreground"
                  style={{ width: `${largest > 0 && month.value !== null ? Math.max(0, toNumber(month.value) / largest) * 100 : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <CategoryBars data={data} search={search} link={false} />
    </div>
  )
}
