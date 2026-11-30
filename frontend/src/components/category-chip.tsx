import { ChevronDown } from 'lucide-react'
import type { CSSProperties } from 'react'
import { categoryStyle } from '@/lib/category-style'
import { cn } from '@/lib/utils'
import type { Category } from '@/types/api'

const optionStyle: CSSProperties = { backgroundColor: 'var(--card)', color: 'var(--foreground)' }

/** Etiqueta colorida só de leitura. Toda categoria tem cor e nome. */
export function CategoryBadge({ name, color }: { name: string; color: string | null }) {
  const style = categoryStyle(color, name)
  return (
    <span
      className={cn('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium', style.className)}
      style={style.style}
    >
      {name}
    </span>
  )
}

/** Etiqueta colorida que também é o seletor: a cor acompanha a categoria escolhida. */
export function CategoryChipSelect({
  id,
  label,
  categories,
  value,
  onChange,
  allowEmpty,
}: {
  id: string
  label: string
  categories: Category[]
  value: string
  onChange: (value: string) => void
  allowEmpty?: boolean
}) {
  const selected = categories.find((category) => category.id === value)
  const style = selected
    ? categoryStyle(selected.color, selected.name)
    : { className: 'bg-secondary text-secondary-foreground', style: undefined }
  return (
    <div className={cn('relative inline-flex rounded-full', style.className)} style={{ color: style.style?.color }}>
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-9 cursor-pointer appearance-none rounded-full py-1 pl-3 pr-8 text-xs font-medium"
        style={{ ...style.style, color: 'inherit' }}
      >
        {allowEmpty && (
          <option value="" style={optionStyle}>
            Sem categoria
          </option>
        )}
        {categories.map((category) => (
          <option key={category.id} value={category.id} style={optionStyle}>
            {category.name}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2" />
    </div>
  )
}
