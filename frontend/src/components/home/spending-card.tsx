import { ArrowDown, ArrowUp } from 'lucide-react'
import { HomeCard } from './home-card'
import { deltaSemantics, makeFormatters, toNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { DashboardResponse } from '@/types/dashboard'

const fmt = makeFormatters()
const money = (value: string) => fmt.moneyExact(toNumber(value))

/** Quanto saiu no mês e como isso se compara ao mês anterior. */
export function SpendingCard({ data, search, source }: { data: DashboardResponse; search: string; source: string }) {
  const { total, refunds, average_per_day, delta_pct } = data.month_spending
  return (
    <HomeCard title="Gasto do mês" to={`/analise${search}`} action="Ver análise">
      <p className="mt-1 text-[34px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">{money(total)}</p>
      {delta_pct !== null && <Delta pct={toNumber(delta_pct)} partial={data.period.is_partial} />}
      <p className="mt-1 text-sm text-muted-foreground">
        {money(average_per_day)} por dia
        {toNumber(refunds) !== 0 && ` · já abatidos ${money(refunds)} de reembolso`}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{source}</p>
    </HomeCard>
  )
}

function Delta({ pct, partial }: { pct: number; partial: boolean }) {
  const { direction, tone } = deltaSemantics(pct)
  const Icon = direction === 'up' ? ArrowUp : ArrowDown
  const against = partial ? 'aos mesmos dias do mês anterior' : 'ao mês anterior'
  return (
    <p
      className={cn(
        'mt-1 flex items-center gap-1 text-sm font-medium',
        tone === 'bad' && 'text-negative',
        tone === 'good' && 'text-positive',
      )}
    >
      {direction === 'flat' ? (
        `Estável em relação ${against}`
      ) : (
        <>
          <Icon aria-hidden className="size-4" />
          {fmt.percent(Math.abs(pct))} {direction === 'up' ? 'a mais' : 'a menos'} em relação {against}
        </>
      )}
    </p>
  )
}
