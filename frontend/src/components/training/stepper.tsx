import { useId } from 'react'
import { controlClass } from '@/components/field'
import { stepButtonClass } from './styles'

/** Número com − e +. Tocar no campo abre o teclado numérico. */
export function Stepper({
  label,
  value,
  unit,
  decimal,
  placeholder,
  error,
  onChange,
  onStep,
}: {
  label: string
  value: string
  unit: string
  decimal?: boolean
  placeholder?: string
  error?: string | null
  onChange: (value: string) => void
  onStep: (direction: 1 | -1) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label} ({unit})
      </label>
      <div className="flex items-center gap-2">
        <button type="button" className={stepButtonClass} aria-label={`Menos ${label.toLowerCase()}`} onClick={() => onStep(-1)}>
          −
        </button>
        <input
          id={id}
          className={`${controlClass} text-center text-lg tabular-nums`}
          inputMode={decimal ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-erro` : undefined}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
        <button type="button" className={stepButtonClass} aria-label={`Mais ${label.toLowerCase()}`} onClick={() => onStep(1)}>
          +
        </button>
      </div>
      {error && (
        <p id={`${id}-erro`} role="alert" className="text-xs text-negative">
          {error}
        </p>
      )}
    </div>
  )
}
