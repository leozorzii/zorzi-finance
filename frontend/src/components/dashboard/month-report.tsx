import { useState } from 'react'
import { ghostButtonClass } from '@/components/field'
import { downloadMonthlyReport, monthlyReportUrl } from '@/lib/dashboard-api'
import { makeFormatters, toNumber } from '@/lib/format'
import { INSTITUTION_LABEL } from '@/types/bank'
import type { DashboardResponse } from '@/types/dashboard'

const fmt = makeFormatters()
const money = (value: string) => fmt.moneyExact(toNumber(value))

/**
 * Relatório do mês em tabela, e o download em CSV. Só exibe o que o backend calculou.
 */
export function MonthReport({ data }: { data: DashboardResponse }) {
  const [error, setError] = useState<string | null>(null)
  const categories = data.categories.items.filter((item) => toNumber(item.month_gross) !== 0)
  const banks = data.banks_by_day.series
  const { gross, refunds, total } = data.month_spending
  const hasRefunds = toNumber(refunds) !== 0

  return (
    <details data-testid="month-report" className="mt-4 rounded-[28px] border border-border bg-card px-5">
      <summary className="flex min-h-14 cursor-pointer items-center font-medium">Relatório mensal de gastos</summary>
      <div className="grid gap-6 pb-5 lg:grid-cols-2">
        <div>
          <p className="text-sm text-muted-foreground">
            O arquivo traz os gastos deste período, um por linha, com as datas de compra e de caixa, a conta, a
            descrição, a categoria e o valor. Reembolsos aparecem como valores negativos. São dados pessoais: guarde em
            lugar seguro.
          </p>
          <a
            href={monthlyReportUrl(data)}
            download
            onClick={(event) => {
              event.preventDefault()
              setError(null)
              void downloadMonthlyReport(data).catch((failure: Error) => setError(failure.message))
            }}
            className={ghostButtonClass + ' my-4'}
          >
            Baixar despesas em CSV
          </a>
          {error && (
            <p role="alert" className="mb-4 text-sm text-negative">
              {error}
            </p>
          )}
          <dl className="text-sm">
            {categories.map((item) => (
              <div className="flex justify-between gap-2 border-t border-border py-2" key={item.id}>
                <dt className="break-words">
                  {item.name}
                  {toNumber(item.month_refunds) !== 0 && (
                    <span className="block text-xs text-muted-foreground">reembolso de {money(item.month_refunds)}</span>
                  )}
                </dt>
                <dd className="tabular-nums">{money(item.values.month)}</dd>
              </div>
            ))}
            {hasRefunds && (
              <>
                <div className="flex justify-between gap-2 border-t border-border py-2">
                  <dt>Gasto bruto</dt>
                  <dd className="tabular-nums">{money(gross)}</dd>
                </div>
                <div className="flex justify-between gap-2 border-t border-border py-2">
                  <dt>Reembolsos abatidos</dt>
                  <dd className="tabular-nums">{money(refunds)}</dd>
                </div>
              </>
            )}
            <div className="flex justify-between gap-2 border-t border-border py-3 font-semibold">
              <dt>Total do mês</dt>
              <dd className="tabular-nums">{money(total)}</dd>
            </div>
          </dl>
        </div>
        <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label="Gastos por dia">
          <table className="w-full text-right text-xs tabular-nums">
            <caption className="pb-2 text-left font-medium">Gastos por dia e acumulado do mês</caption>
            <thead className="sticky top-0 bg-card">
              <tr>
                <th scope="col" className="text-left">Dia</th>
                {banks.map((series) => (
                  <th scope="col" key={series.bank}>
                    {INSTITUTION_LABEL[series.bank]}
                  </th>
                ))}
                <th scope="col">Acumulado</th>
              </tr>
            </thead>
            <tbody>
              {data.month_spending.daily_cumulative.map((cumulative, i) => (
                <tr key={i} className="border-t border-border">
                  <th scope="row" className="py-2 text-left">{i + 1}</th>
                  {banks.map((series) => (
                    <td key={series.bank}>{money(series.current[i])}</td>
                  ))}
                  <td>{money(cumulative)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  )
}
