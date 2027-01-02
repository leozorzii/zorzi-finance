import { Link } from 'react-router'
import { DashboardHeader } from '@/components/dashboard/dashboard-header'
import { DashboardEmpty, DashboardError, ErrorBanner } from '@/components/dashboard/dashboard-states'
import { SimpleAnalysis } from '@/components/dashboard/simple-analysis'
import { SpendingBento } from '@/components/dashboard/spending-bento'
import { isDashboardEmpty, isMonthEmpty } from '@/components/dashboard/to-bento-props'
import { useDashboard } from '@/hooks/use-dashboard'
import { useDashboardParams } from '@/hooks/use-dashboard-params'
import { useIsWide } from '@/hooks/use-is-wide'
import { monthTitle } from '@/lib/month-title'
import { useBankTheme } from '@/theme/bank-theme-context'

/** Os gráficos do mês, que saíram do Início (spec 0140). */
export function AnalysisPage() {
  const { bank } = useBankTheme()
  const params = useDashboardParams()
  const wide = useIsWide()
  const { data, isPending, isError, isFetching, refetch } = useDashboard(bank, params.month, params.basis)
  const retry = () => void refetch()

  return (
    <div>
      <Link to={`/${params.search}`} className="mb-2 inline-flex min-h-11 items-center text-sm underline">
        Voltar para o Início
      </Link>
      <DashboardHeader title="Análise" data={data} params={params} />
      <div className="mt-6" aria-busy={isFetching}>
        {isPending && <DashboardSkeleton />}
        {isError && !data && <DashboardError onRetry={retry} />}
        {isError && data && <ErrorBanner onRetry={retry} />}
        {data && isDashboardEmpty(data) && <DashboardEmpty />}
        {data && !isDashboardEmpty(data) && (
          <>
            {isMonthEmpty(data) && (
              <p role="status" className="mb-4 rounded-2xl border border-dashed border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                Nenhum gasto {data.period.is_partial ? 'até agora' : ''} em {monthTitle(data.period).toLowerCase()}. O ano
                e os meses anteriores continuam abaixo.
              </p>
            )}
            {wide ? <SpendingBento data={data} /> : <SimpleAnalysis data={data} search={params.search} />}
          </>
        )}
      </div>
    </div>
  )
}

function DashboardSkeleton() {
  const block = 'animate-pulse rounded-[28px] border border-border bg-card motion-reduce:animate-none'
  return (
    <div className="grid grid-cols-12 gap-4" role="status" aria-label="Carregando o dashboard">
      <div className={`${block} col-span-12 h-[220px] lg:col-span-5`} />
      <div className={`${block} col-span-12 h-[220px] lg:col-span-7`} />
      <div className={`${block} col-span-12 h-[560px] lg:col-span-7`} />
      <div className={`${block} col-span-12 h-[560px] lg:col-span-5`} />
    </div>
  )
}
