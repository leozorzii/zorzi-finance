import { Check } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass, StateMessage } from '@/components/field'
import { CATEGORY_COLORS } from '@/lib/category-colors'
import { categoryColors } from '@/lib/category-style'
import type { CategoryInput } from '@/types/api'

export function CategoryForm({
  title,
  initial,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  title: string
  initial: CategoryInput
  busy: boolean
  error: string | null
  onSubmit: (data: CategoryInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [name, setName] = useState(initial.name)
  const [color, setColor] = useState(initial.color)

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit({ name: name.trim(), color })
  }

  return (
    <form
      aria-label={title}
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-5"
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      <Field label="Nome" htmlFor={`${id}-name`}>
        <input
          id={`${id}-name`}
          className={controlClass}
          value={name}
          maxLength={40}
          required
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <fieldset>
        <legend className="text-sm font-medium">Cor</legend>
        <div className="mt-2 flex flex-wrap gap-1">
          {CATEGORY_COLORS.map((option) => {
            const paint = categoryColors(option.token, option.name)
            return (
              <label key={option.token} title={option.name} className="cursor-pointer">
                <input
                  type="radio"
                  name={`${id}-color`}
                  className="peer sr-only"
                  aria-label={option.name}
                  checked={color === option.token}
                  onChange={() => setColor(option.token)}
                />
                <span className="flex size-11 items-center justify-center rounded-full border-2 border-transparent peer-checked:border-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                  <span
                    className="flex size-8 items-center justify-center rounded-full"
                    style={{ backgroundColor: paint.color, color: paint.ink }}
                  >
                    {color === option.token && <Check aria-hidden className="size-4" />}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      {error && <StateMessage tone="error">{error}</StateMessage>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryButtonClass} disabled={busy || !name.trim()}>
          Salvar categoria
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
