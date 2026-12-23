import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * Escolha entre poucas opções, lado a lado. São <input type="radio"> nativos escondidos dentro de
 * cada <label>: setas trocam a opção e o leitor de tela anuncia "opção 1 de 2" sem código extra.
 */
export function SegmentedRadio<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">{legend}</legend>
      <div className="inline-flex max-w-full rounded-full border border-border bg-card p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'inline-flex min-h-9 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-medium transition-colors',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
              option.value === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
