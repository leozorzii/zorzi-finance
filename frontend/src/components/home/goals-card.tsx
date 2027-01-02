import { useQuery } from '@tanstack/react-query'
import { HomeCard } from './home-card'
import { CardState } from './card-state'
import { fetchGoals } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { queryKeys } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import type { Goal } from '@/types/api'

const fmt = makeFormatters()

const goalName = (goal: Goal) => goal.category?.name ?? (goal.kind === 'saving' ? 'Aporte' : 'Total do mês')

/** Só os limites que pedem atenção ou já estouraram. */
export function GoalsCard({ month }: { month: string | null }) {
  const goals = useQuery({ queryKey: queryKeys.goals(month), queryFn: () => fetchGoals(month) })
  const alerts = (goals.data?.goals ?? []).flatMap((goal) => {
    const progress = goal.current
    return progress && (progress.status === 'warning' || progress.status === 'over') ? [{ goal, progress }] : []
  })

  return (
    <HomeCard title="Metas em atenção" to={month ? `/metas?mes=${month}` : '/metas'} action="Ver metas">
      {!goals.data ? (
        <CardState error={goals.error} onRetry={() => void goals.refetch()} />
      ) : goals.data.goals.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nenhuma meta criada ainda.</p>
      ) : alerts.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nenhum limite perto de estourar.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border text-sm">
          {alerts.map(({ goal, progress }) => (
            <li key={goal.id} className="flex justify-between gap-3 py-2">
              <span className="min-w-0 break-words">
                {goalName(goal)}
                {goal.period === 'week' && ' (semana)'}
                <span
                  className={cn('block text-xs', progress.status === 'over' ? 'text-negative' : 'text-muted-foreground')}
                >
                  {progress.status === 'over' ? 'Estourou' : 'Atenção'} ·{' '}
                  {fmt.percent(toNumber(progress.percent))}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {fmt.moneyExact(toNumber(progress.actual))}
                <span className="block text-xs text-muted-foreground">
                  de {fmt.moneyExact(toNumber(progress.target))}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
