import { Link } from 'react-router'
import { DashboardHeader } from '@/components/dashboard/dashboard-header'
import { DashboardEmpty, DashboardError, ErrorBanner } from '@/components/dashboard/dashboard-states'
import { MonthReport } from '@/components/dashboard/month-report'
import { isDashboardEmpty, isMonthEmpty } from '@/components/dashboard/to-bento-props'
import { CategoryBars } from '@/components/home/category-bars'
import { DueCard } from '@/components/home/due-card'
import { GoalsCard } from '@/components/home/goals-card'
import { ReviewCard } from '@/components/home/review-card'
import { SpendingCard } from '@/components/home/spending-card'
import { useDashboard } from '@/hooks/use-dashboard'
import { useDashboardParams } from '@/hooks/use-dashboard-params'
import { monthTitle } from '@/lib/month-title'
import { useBankTheme } from '@/theme/bank-theme-context'

const BANKS = { all: 'todos os cartões', nubank: 'Nubank', inter: 'Inter' }

/** O Início: o que saiu no mês e o que pede atenção. */
export function HomePage() {
  const { bank } = useBankTheme()
  const params = useDashboardParams()
  const { data, isPending, isError, isFetching, refetch } = useDashboard(bank, params.month, params.basis)
  const retry = () => void refetch()
  const spending = data && !isDashboardEmpty(data) ? data : null

  return (
    <div>
      <DashboardHeader title="Início" data={data} params={params} />
      <div className="mt-6 flex flex-col gap-4" aria-busy={isFetching}>
        {isPending && (
          <div role="status" aria-label="Carregando o gasto do mês" className="h-[160px] animate-pulse rounded-[28px] border border-border bg-card motion-reduce:animate-none" />
        )}
        {isError && !data && <DashboardError onRetry={retry} />}
        {isError && data && <ErrorBanner onRetry={retry} />}
        {data && isDashboardEmpty(data) && (
          <>
            <DashboardEmpty />
            <Link to={`/analise${params.search}`} className="inline-flex min-h-11 items-center self-start text-sm underline">
              Ver análise
            </Link>
          </>
        )}
        {spending && isMonthEmpty(spending) && (
          <p role="status" className="rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            Nenhum gasto {spending.period.is_partial ? 'até agora' : ''} em {monthTitle(spending.period).toLowerCase()}.
          </p>
        )}
        {spending && (
          <div>
            <SpendingCard
              data={spending}
              search={params.search}
              source={`${monthTitle(spending.period)} · ${BANKS[bank]} · ${params.basis === 'date' ? 'pela data da compra' : 'pela data de caixa'} · dos lançamentos importados`}
            />
            {!isMonthEmpty(spending) && <MonthReport data={spending} />}
          </div>
        )}
        {/* Duas colunas soltas: um bloco curto não abre buraco embaixo do vizinho alto. */}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <ReviewCard />
            <DueCard month={params.month} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <GoalsCard month={params.month} />
            {spending && <CategoryBars data={spending} search={params.search} />}
          </div>
        </div>
      </div>
    </div>
  )
}
