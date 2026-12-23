import { useState } from 'react'
import { controlClass, Field } from '@/components/field'
import { MonthReport } from '@/components/dashboard/month-report'
import { reportUrl, type Basis } from '@/lib/dashboard-api'
import { BankCardSelector } from '@/components/bank-card-selector'
import { isDashboardEmpty } from '@/components/dashboard/to-bento-props'
import { SpendingBento } from '@/components/dashboard/spending-bento'
import { useDashboard } from '@/hooks/use-dashboard'
import { useBankTheme } from '@/theme/bank-theme-context'
import type { DashboardResponse } from '@/types/dashboard'

function monthTitle(data: DashboardResponse | undefined): string {
  if (!data) return 'Visão geral'
  const date = new Date(data.period.year, data.period.month - 1, 1)
  const text = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function DashboardPage() {
  const { bank, setBank } = useBankTheme()
  const [current] = useState(() => new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric', month: '2-digit', timeZone: 'America/Sao_Paulo',
  }).format(new Date()))
  const [month, setMonth] = useState(current)
  const [basis, setBasis] = useState<Basis>('date')
  const { data, status, retry } = useDashboard(bank, month, basis)

  return (
    <div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="m-0 text-[28px] font-semibold tracking-[-0.03em] sm:text-[34px]">Visão geral</h1>
          <p className="mt-1 text-sm text-muted-foreground">{monthTitle(data)}</p>
        </div>
        <BankCardSelector value={bank} onChange={setBank} />
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-4">
        <Field label="Mês de referência" htmlFor="month">
          <input type="month" id="month" className={controlClass} min="1900-01" max={current}
            value={month} onChange={e => setMonth(e.target.value || current)} />
        </Field>
        <Field label="Agrupar gastos por" htmlFor="basis">
          <select id="basis" className={controlClass} value={basis}
            onChange={e => setBasis(e.target.value as Basis)}>
            <option value="date">Data da compra</option>
            <option value="effective_date">Data de caixa</option>
          </select>
        </Field>
        <p className="max-w-sm py-2 text-sm text-muted-foreground">
          {basis === 'date' ? 'Compras no cartão entram no dia da compra.' :
            'Compras no cartão entram no vencimento da fatura.'}
        </p>
      </div>
      {data && !isDashboardEmpty(data) && <MonthReport data={data} url={reportUrl(bank, month, basis)} />}
      <div className="mt-6" aria-busy={status === 'loading' || status === 'refreshing'}>
        {status === 'loading' && <DashboardSkeleton />}
        {status === 'error' && !data && <DashboardError onRetry={retry} />}
        {status === 'error' && data && (
          <>
            <ErrorBanner onRetry={retry} />
            <SpendingBento data={data} />
          </>
        )}
        {(status === 'success' || status === 'refreshing') && data && (isDashboardEmpty(data) ? <DashboardEmpty /> : <SpendingBento data={data} />)}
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
      <h2 className="m-0 text-lg font-semibold tracking-[-0.02em]">Ainda não há gastos neste mês</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Importe a fatura ou o extrato desse cartão para ver o gasto por dia, por categoria e por mês.
      </p>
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
