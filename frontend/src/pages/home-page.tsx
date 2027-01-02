import { Link } from 'react-router'
import { DashboardEmpty, DashboardError, ErrorBanner } from '@/components/dashboard/dashboard-states'
import { MonthReport } from '@/components/dashboard/month-report'
import { isDashboardEmpty, isMonthEmpty } from '@/components/dashboard/to-bento-props'
import { CategoryBars } from '@/components/home/category-bars'
import { DueCard } from '@/components/home/due-card'
import { GoalsCard } from '@/components/home/goals-card'
import { HomeHeader } from '@/components/home/home-header'
import { ReviewCard } from '@/components/home/review-card'
import { SpendingCard } from '@/components/home/spending-card'
import { useDashboard } from '@/hooks/use-dashboard'
import { useDashboardParams } from '@/hooks/use-dashboard-params'
import { monthTitle } from '@/lib/month-title'
import { useBankTheme } from '@/theme/bank-theme-context'

const BANKS = { all: 'todas as contas', nubank: 'Nubank', inter: 'Inter' }

/** O Início: o que saiu no mês e o que pede atenção. */
export function HomePage() {
  const { bank } = useBankTheme()
  const params = useDashboardParams()
  const { data, isPending, isError, isFetching, isPlaceholderData, refetch } = useDashboard(bank, params.month, params.basis)
  const retry = () => void refetch()
  const spending = data && !isDashboardEmpty(data) ? data : null

  return (
    <div>
      <HomeHeader data={data} params={params} />
      {/* Duas colunas fixas: o gasto (e os estados dele) de um lado, o que pede decisão do outro. */}
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2" aria-busy={isFetching}>
        <div className="flex min-w-0 flex-col gap-4">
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
          {spending && (
            <>
              {isMonthEmpty(spending) && !isPlaceholderData && (
                <p role="status" className="rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                  Nenhum gasto {spending.period.is_partial ? 'até agora' : ''} em {monthTitle(spending.period).toLowerCase()}.
                </p>
              )}
              <div className={isPlaceholderData ? 'opacity-50' : undefined}>
                <SpendingCard
                  data={spending}
                  search={params.search}
                  // Enquanto o filtro novo não responde, o valor é o anterior: não leva o nome do novo.
                  source={
                    isPlaceholderData
                      ? 'Atualizando…'
                      : `${monthTitle(spending.period)} · ${BANKS[bank]} · ${params.basis === 'date' ? 'pela data da compra' : 'pela data de caixa'} · dos lançamentos importados`
                  }
                />
                {!isMonthEmpty(spending) && <MonthReport data={spending} />}
              </div>
              <CategoryBars data={spending} search={params.search} />
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <ReviewCard />
          <DueCard month={params.month} />
          <GoalsCard month={params.month} />
        </div>
      </div>
    </div>
  )
}
