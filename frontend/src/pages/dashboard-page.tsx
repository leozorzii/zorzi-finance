import { Link, useSearchParams } from 'react-router'
import { BankCardSelector } from '@/components/bank-card-selector'
import { MonthReport } from '@/components/dashboard/month-report'
import { isDashboardEmpty, isMonthEmpty } from '@/components/dashboard/to-bento-props'
import { SpendingBento } from '@/components/dashboard/spending-bento'
import { primaryButtonClass } from '@/components/field'
import { MonthPicker } from '@/components/month-picker'
import { SegmentedRadio } from '@/components/segmented-radio'
import { useDashboard } from '@/hooks/use-dashboard'
import { monthRange } from '@/lib/month-range'
import { useBankTheme } from '@/theme/bank-theme-context'
import type { DashboardResponse, DateBasis } from '@/types/dashboard'

const BASIS_OPTIONS: { value: DateBasis; label: string }[] = [
  { value: 'date', label: 'Data da compra' },
  { value: 'effective_date', label: 'Data de caixa' },
]
const BASIS_HELP: Record<DateBasis, string> = {
  date: 'Cada gasto conta no dia em que foi feito.',
  effective_date: 'Compras no cartão contam no vencimento da fatura, quando o dinheiro sai.',
}

function monthTitle({ year, month }: DashboardResponse['period']): string {
  const text = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function DashboardPage() {
  const { bank, setBank } = useBankTheme()
  // Mês e visão ficam no endereço (?mes=2026-11&visao=caixa): dá para voltar, recarregar e salvar.
  const [params, setParams] = useSearchParams()
  const monthParam = params.get('mes')
  const month = monthParam && monthRange(monthParam) ? monthParam : null
  const basis: DateBasis = params.get('visao') === 'caixa' ? 'effective_date' : 'date'
  const { data, isPending, isError, isFetching, refetch } = useDashboard(bank, month, basis)

  function setParam(name: string, value: string | null) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  const shownMonth = month ?? (data ? `${data.period.year}-${String(data.period.month).padStart(2, '0')}` : '')
  const retry = () => void refetch()

  return (
    <div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="m-0 text-[28px] font-semibold tracking-[-0.03em] sm:text-[34px]">Visão geral</h1>
          <p className="mt-1 text-sm text-muted-foreground">{data ? monthTitle(data.period) : 'Gastos do mês'}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <MonthPicker value={shownMonth} onChange={(next) => setParam('mes', next)} />
            <SegmentedRadio
              legend="Contar os gastos pela"
              options={BASIS_OPTIONS}
              value={basis}
              onChange={(next) => setParam('visao', next === 'effective_date' ? 'caixa' : null)}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{BASIS_HELP[basis]}</p>
        </div>
        <BankCardSelector value={bank} onChange={setBank} />
      </div>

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
            <SpendingBento data={data} />
            {!isMonthEmpty(data) && <MonthReport data={data} />}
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

function DashboardEmpty() {
  return (
    <div className="rounded-[28px] border border-dashed border-border bg-card px-6 py-16 text-center">
      <h2 className="m-0 text-lg font-semibold tracking-[-0.02em]">Ainda não há gastos até este mês</h2>
      <p className="mx-auto mb-5 mt-2 max-w-md text-sm text-muted-foreground">
        Importe a fatura ou o extrato para ver o gasto por dia, por categoria e por mês. Se já importou, escolha outro
        mês ou outro cartão.
      </p>
      <Link to="/importar" className={primaryButtonClass}>
        Importar um CSV
      </Link>
    </div>
  )
}

function DashboardError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-[28px] border border-border bg-card px-6 py-12 text-center">
      <h2 className="m-0 text-lg font-semibold tracking-[-0.02em]">Não foi possível carregar o dashboard</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Verifique se a API está rodando e tente de novo.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 min-h-11 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-[filter] hover:brightness-110"
      >
        Tentar de novo
      </button>
    </div>
  )
}

function ErrorBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <span>Não foi possível atualizar. Os números abaixo podem estar desatualizados.</span>
      <button type="button" onClick={onRetry} className="min-h-11 shrink-0 px-2 font-medium text-bank-ink underline underline-offset-4">
        Tentar de novo
      </button>
    </div>
  )
}
