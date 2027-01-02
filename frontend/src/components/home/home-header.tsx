import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { ghostButtonClass } from '@/components/field'
import { MonthPicker } from '@/components/month-picker'
import { SegmentedRadio } from '@/components/segmented-radio'
import type { useDashboardParams } from '@/hooks/use-dashboard-params'
import { BASIS_HELP, BASIS_OPTIONS } from '@/lib/date-basis'
import { monthTitle, shownMonth } from '@/lib/month-title'
import { cn } from '@/lib/utils'
import { useBankTheme } from '@/theme/bank-theme-context'
import { BANK_LABEL, BANKS } from '@/types/bank'
import type { DashboardResponse } from '@/types/dashboard'

const BANK_OPTIONS = BANKS.map((bank) => ({ value: bank, label: bank === 'all' ? 'Todas' : BANK_LABEL[bank] }))

/** Topo do Início: mês e banco à vista; compra ou caixa fica em "Filtros". */
export function HomeHeader({
  data,
  params,
}: {
  data: DashboardResponse | undefined
  params: ReturnType<typeof useDashboardParams>
}) {
  const { bank, setBank } = useBankTheme()
  const [filtersOpen, setFiltersOpen] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 text-[28px] font-semibold tracking-[-0.03em] sm:text-[34px]">Início</h1>
          <p className="mt-1 text-sm text-muted-foreground">{data ? monthTitle(data.period) : 'Gastos do mês'}</p>
        </div>
        <MonthPicker value={shownMonth(params.month, data)} onChange={params.setMonth} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedRadio legend="Banco" options={BANK_OPTIONS} value={bank} onChange={setBank} />
        <button
          type="button"
          className={cn(ghostButtonClass, 'gap-2')}
          aria-expanded={filtersOpen}
          aria-controls="home-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          {/* Conta o que está diferente do normal, para o filtro fechado não esconder nada. */}
          Filtros{params.basis === 'effective_date' && ' (1)'}
        </button>
      </div>
      <div id="home-filters" hidden={!filtersOpen}>
        <SegmentedRadio
          legend="Contar os gastos pela"
          options={BASIS_OPTIONS}
          value={params.basis}
          onChange={params.setBasis}
        />
        <p className="mt-2 text-xs text-muted-foreground">{BASIS_HELP[params.basis]}</p>
      </div>
    </div>
  )
}
