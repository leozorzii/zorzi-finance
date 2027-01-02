import { Pencil, Repeat, Trash2 } from 'lucide-react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { cn } from '@/lib/utils'
import { useNotSaved } from '../not-saved'
import type { Meal } from './data'
import { values } from './totals'

const smallInput = cn(controlClass, 'text-base')

/** Campos opcionais de uma refeição ou favorito. */
export function DetailFields({ id, meal, withTime }: { id: string; meal: Partial<Meal>; withTime?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {withTime && (
        <Field label="Horário" htmlFor={`${id}-time`}>
          <input id={`${id}-time`} type="time" defaultValue={meal.time} className={smallInput} />
        </Field>
      )}
      <Field label="Calorias (opcional)" htmlFor={`${id}-kcal`}>
        <input id={`${id}-kcal`} inputMode="numeric" defaultValue={meal.kcal} className={smallInput} />
      </Field>
      <Field label="Proteína em g (opcional)" htmlFor={`${id}-protein`}>
        <input id={`${id}-protein`} inputMode="numeric" defaultValue={meal.protein} className={smallInput} />
      </Field>
    </div>
  )
}

/** Uma refeição da lista; tocar em "Corrigir" abre os campos e o Excluir. */
export function MealItem({ id, meal, repeat }: { id: string; meal: Meal; repeat?: boolean }) {
  const say = useNotSaved()
  return (
    <li className="border-t border-border py-2 first:border-t-0">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{meal.text}</p>
          <p className="text-xs text-muted-foreground">{[meal.time, values(meal)].filter(Boolean).join(' · ')}</p>
        </div>
        {repeat && (
          <button type="button" className={cn(ghostButtonClass, 'shrink-0 gap-2')} onClick={() => say('Repetir')}>
            <Repeat aria-hidden className="size-4" />
            Repetir
          </button>
        )}
      </div>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
          <Pencil aria-hidden className="size-4" />
          Corrigir
        </summary>
        <div className="flex flex-col gap-3 pb-2">
          <DetailFields id={id} meal={meal} withTime />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryButtonClass} onClick={() => say('Salvar correção')}>
              Salvar correção
            </button>
            <button type="button" className={cn(ghostButtonClass, 'gap-2')} onClick={() => say('Excluir')}>
              <Trash2 aria-hidden className="size-4" />
              Excluir
            </button>
          </div>
        </div>
      </details>
    </li>
  )
}
