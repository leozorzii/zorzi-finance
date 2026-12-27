import { ChevronLeft, ChevronRight } from 'lucide-react'
import { monthRange, shiftMonth } from '@/lib/month-range'

const arrowClass =
  'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-secondary disabled:opacity-50'

/** Mês com setas para andar um a um. `value` no formato "YYYY-MM" (vazio enquanto carrega). */
export function MonthPicker({
  value,
  onChange,
  label = 'Mês do dashboard',
}: {
  value: string
  onChange: (month: string) => void
  label?: string
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Mês anterior"
        disabled={!value}
        onClick={() => onChange(shiftMonth(value, -1))}
        className={arrowClass}
      >
        <ChevronLeft aria-hidden className="size-4" />
      </button>
      <input
        type="month"
        aria-label="Mês"
        value={value}
        onChange={(event) => {
          // O campo passa por valores incompletos enquanto se digita: só um mês inteiro vale.
          if (monthRange(event.target.value)) onChange(event.target.value)
        }}
        className="min-h-11 min-w-0 rounded-full border border-input bg-card px-4 text-sm text-foreground"
      />
      <button
        type="button"
        aria-label="Próximo mês"
        disabled={!value}
        onClick={() => onChange(shiftMonth(value, 1))}
        className={arrowClass}
      >
        <ChevronRight aria-hidden className="size-4" />
      </button>
    </div>
  )
}
