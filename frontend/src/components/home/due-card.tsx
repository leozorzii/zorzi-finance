import { useQuery } from '@tanstack/react-query'
import { HomeCard } from './home-card'
import { CardState } from './card-state'
import { fetchFixedExpenses } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { queryKeys } from '@/lib/query-keys'
import { cn } from '@/lib/utils'

const fmt = makeFormatters()

/** Gastos fixos do mês que ainda não foram pagos, pelo vencimento. */
export function DueCard({ month }: { month: string | null }) {
  const fixed = useQuery({ queryKey: queryKeys.fixedExpenses(month), queryFn: () => fetchFixedExpenses(month) })
  const open = (fixed.data?.items ?? [])
    .filter((item) => item.status !== 'paid')
    .sort((a, b) => a.due_date.localeCompare(b.due_date))

  return (
    <HomeCard title="A vencer" to={month ? `/compromissos?mes=${month}` : '/compromissos'} action="Ver compromissos">
      {!fixed.data ? (
        <CardState error={fixed.error} onRetry={() => void fixed.refetch()} />
      ) : fixed.data.items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nenhum gasto fixo cadastrado neste mês.</p>
      ) : open.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Tudo pago neste mês.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border text-sm">
          {open.map((item) => (
            <li key={item.expense_id} className="flex justify-between gap-3 py-2">
              <span className="min-w-0 break-words">
                {item.name}
                <span className={cn('block text-xs', item.status === 'overdue' ? 'text-negative' : 'text-muted-foreground')}>
                  {item.status === 'overdue' ? 'Venceu' : 'Vence'} em {formatDate(item.due_date)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{fmt.moneyExact(toNumber(item.expected))}</span>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
