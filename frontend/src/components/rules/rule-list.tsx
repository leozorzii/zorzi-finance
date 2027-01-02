import { ArrowDown, ArrowUp } from 'lucide-react'
import { CategoryBadge } from '@/components/category-chip'
import { ConfirmButton } from '@/components/confirm-button'
import { describeCondition } from '@/lib/rule-text'
import { cn } from '@/lib/utils'
import type { Category, Rule } from '@/types/api'
import { ItemActions } from '@/components/item-actions'

const ORIGIN_LABEL: Record<Rule['origin'], string> = {
  default: 'Padrão',
  edited: 'Padrão, editada por você',
  user: 'Criada por você',
}
const smallButton =
  'inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground aria-disabled:opacity-30'

/**
 * Regras na ordem em que valem: a primeira que casar com o lançamento decide a categoria.
 *
 * Os botões usam `aria-disabled` em vez de `disabled`: desabilitar o botão que tem o foco joga o
 * foco para o topo da página, e quem usa teclado teria de voltar tudo a cada posição.
 */
export function RuleList({
  rules,
  categories,
  busy,
  onMove,
  onToggle,
  onEdit,
  onDelete,
}: {
  rules: Rule[]
  categories: Category[]
  busy: boolean
  onMove: (index: number, delta: -1 | 1) => void
  onToggle: (rule: Rule) => void
  onEdit: (rule: Rule) => void
  onDelete: (rule: Rule) => void
}) {
  return (
    <ol className="flex flex-col gap-3">
      {rules.map((rule, index) => {
        const category = categories.find((item) => item.id === rule.category_id)
        const conditions = Array.isArray(rule.conditions) ? rule.conditions : []
        return (
          <li
            key={rule.id}
            className={cn('rounded-[28px] border border-border bg-card p-4 sm:p-5', !rule.is_active && 'border-dashed')}
          >
            <div className="flex items-start gap-3">
              <span aria-hidden className="w-6 shrink-0 pt-0.5 text-right font-mono text-sm text-muted-foreground">
                {index + 1}
              </span>
              <div className={cn('min-w-0 flex-1', !rule.is_active && 'opacity-60')}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h3 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">{rule.name}</h3>
                  <CategoryBadge name={category?.name ?? 'Categoria inexistente'} color={category?.color ?? 'neutral'} />
                  <span className="text-xs text-muted-foreground">{ORIGIN_LABEL[rule.origin]}</span>
                </div>
                <ul className="mt-2 flex flex-col gap-0.5 text-sm text-muted-foreground">
                  {conditions.map((condition, i) => (
                    <li key={i} className="line-clamp-2 break-words" title={condition?.value}>
                      {describeCondition(condition)}
                    </li>
                  ))}
                </ul>
                {rule.problem && (
                  <p className="mt-2 text-sm text-negative">Esta regra está sendo ignorada: {rule.problem}.</p>
                )}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1 sm:pl-9">
              <button
                type="button"
                aria-label={`Subir ${rule.name}`}
                aria-disabled={index === 0}
                onClick={() => !busy && index > 0 && onMove(index, -1)}
                className={smallButton}
              >
                <ArrowUp aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                aria-label={`Descer ${rule.name}`}
                aria-disabled={index === rules.length - 1}
                onClick={() => !busy && index < rules.length - 1 && onMove(index, 1)}
                className={smallButton}
              >
                <ArrowDown aria-hidden className="size-4" />
              </button>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`${rule.name} ativa`}
                  checked={rule.is_active}
                  onChange={() => !busy && onToggle(rule)}
                  className="size-4 accent-[var(--bank-accent-ink)]"
                />
                Ativa
              </label>
              <ItemActions item={rule.name}>
                <button type="button" aria-label={`Editar ${rule.name}`} onClick={() => onEdit(rule)} className={smallButton}>
                  Editar
                </button>
                <ConfirmButton
                  label="Excluir"
                  ariaLabel={`Excluir ${rule.name}`}
                  question="Excluir esta regra?"
                  confirmLabel="Sim, excluir"
                  onConfirm={() => !busy && onDelete(rule)}
                  className={smallButton}
                />
              </ItemActions>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
