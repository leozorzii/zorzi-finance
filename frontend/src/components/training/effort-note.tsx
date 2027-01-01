import { Field } from '@/components/field'
import { cn } from '@/lib/utils'
import { fieldClass } from './styles'

const LABELS: Record<number, string> = { 1: '1 (muito leve)', 10: '10 (máximo)' }

/** Esforço percebido e anotação, os dois opcionais. */
export function EffortNote({
  effort,
  note,
  onEffort,
  onNote,
}: {
  effort: string
  note: string
  onEffort: (value: string) => void
  onNote: (value: string) => void
}) {
  return (
    <>
      <Field label="Esforço (opcional)" htmlFor="effort">
        <select id="effort" className={fieldClass} value={effort} onChange={(event) => onEffort(event.target.value)}>
          <option value="">Não informar</option>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {LABELS[n] ?? n}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Anotação (opcional)" htmlFor="note">
        <textarea
          id="note"
          className={cn(fieldClass, 'min-h-20 py-2')}
          maxLength={500}
          value={note}
          onChange={(event) => onNote(event.target.value)}
        />
      </Field>
    </>
  )
}
