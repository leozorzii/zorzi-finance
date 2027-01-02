import { BankCardSelector } from '@/components/bank-card-selector'
import { MonthPicker } from '@/components/month-picker'
import { SegmentedRadio } from '@/components/segmented-radio'
import type { useDashboardParams } from '@/hooks/use-dashboard-params'
import { BASIS_OPTIONS } from '@/lib/date-basis'
import { monthTitle, shownMonth } from '@/lib/month-title'
import { useBankTheme } from '@/theme/bank-theme-context'
import type { DashboardResponse, DateBasis } from '@/types/dashboard'

const BASIS_HELP: Record<DateBasis, string> = {
  date: 'Cada gasto conta no dia em que foi feito.',
  effective_date: 'Compras no cartão contam no vencimento da fatura, quando o dinheiro sai.',
}

/** Título e filtros do gasto, iguais no Início e na análise. */
export function DashboardHeader({
  title,
  data,
  params,
}: {
  title: string
  data: DashboardResponse | undefined
  params: ReturnType<typeof useDashboardParams>
}) {
  const { bank, setBank } = useBankTheme()
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h1 className="m-0 text-[28px] font-semibold tracking-[-0.03em] sm:text-[34px]">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{data ? monthTitle(data.period) : 'Gastos do mês'}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <MonthPicker value={shownMonth(params.month, data)} onChange={params.setMonth} />
          <SegmentedRadio
            legend="Contar os gastos pela"
            options={BASIS_OPTIONS}
            value={params.basis}
            onChange={params.setBasis}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{BASIS_HELP[params.basis]}</p>
      </div>
      <BankCardSelector value={bank} onChange={setBank} />
    </div>
  )
}
