import type { ReactNode } from 'react'
import type { Category } from '@/types/api'

/** Classes compartilhadas por selects e inputs de formulário (só tokens do tema). */
export const controlClass =
  'min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm text-foreground disabled:opacity-60'

export const primaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50'

export const ghostButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-medium text-foreground hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50'

export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}

export function CategorySelect({
  id,
  label,
  categories,
  value,
  onChange,
  allowEmpty,
  emptyLabel = 'Sem categoria',
  compact,
}: {
  id: string
  label: string
  categories: Category[]
  value: string
  onChange: (value: string) => void
  allowEmpty?: boolean
  emptyLabel?: string
  compact?: boolean
}) {
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={compact ? 'min-h-9 rounded-lg border border-input bg-card px-2 text-sm' : controlClass}
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {categories.map((category) => (
        <option key={category.id} value={category.id}>
          {category.name}
        </option>
      ))}
    </select>
  )
}

export function StateMessage({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'error' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={
        tone === 'error'
          ? 'rounded-[28px] border border-negative/40 bg-card p-6 text-sm text-negative'
          : 'rounded-[28px] border border-border bg-card p-6 text-sm text-muted-foreground'
      }
    >
      {children}
    </div>
  )
}
