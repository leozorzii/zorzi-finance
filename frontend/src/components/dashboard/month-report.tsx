import { ghostButtonClass } from '@/components/field'
import { makeFormatters } from '@/lib/format'
import type { DashboardResponse } from '@/types/dashboard'

const fmt = makeFormatters()

export function MonthReport({ data, url }: { data: DashboardResponse; url: string }) {
  const rows = data.categories.items.filter(item => Number(item.values.month) > 0)
    .sort((a, b) => Number(b.values.month) - Number(a.values.month))
  const banks: Record<string, string> = { nubank: 'Nubank', inter: 'Inter', other: 'Outros' }
  return (
    <details className="mt-4 rounded-3xl border border-border bg-card px-5">
      <summary className="cursor-pointer py-4 font-medium">Relatório mensal de gastos</summary>
      <div className="grid gap-6 pb-5 lg:grid-cols-2">
        <div>
          <p className="text-sm text-muted-foreground">
            O arquivo inclui só as despesas deste período, com as datas de compra e caixa, conta,
            descrição, categoria e valor. Guarde-o em local seguro.
          </p>
          <a href={url} download className={ghostButtonClass + ' my-4'}>Baixar despesas em CSV</a>
          <dl>
            {rows.map(item => (
              <div className="flex justify-between gap-2 border-t border-border py-2" key={item.id}>
                <dt className="break-words">{item.name}</dt>
                <dd className="tabular-nums">{fmt.moneyExact(Number(item.values.month))}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-border py-3 font-semibold">
              <dt>Total do mês</dt><dd>{fmt.moneyExact(Number(data.month_spending.total))}</dd>
            </div>
          </dl>
        </div>
        <div className="max-h-96 overflow-auto" tabIndex={0} aria-label="Detalhes diários" role="region">
          <table className="w-full text-right text-xs tabular-nums">
            <caption className="pb-2 text-left font-medium">Gastos por dia e acumulado do mês</caption>
            <thead className="sticky top-0 bg-card"><tr>
              <th>Dia</th>{data.banks_by_day.series.map(s => <th key={s.bank}>{banks[s.bank]}</th>)}
              <th>Acum.</th>
            </tr></thead>
            <tbody>{data.month_spending.daily_cumulative.map((value,i) => (
              <tr key={i} className="border-t border-border"><th className="py-2">{i+1}</th>
                {data.banks_by_day.series.map(s => <td key={s.bank}>{fmt.moneyExact(Number(s.current[i]))}</td>)}
                <td>{fmt.moneyExact(Number(value))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </details>
  )
}
