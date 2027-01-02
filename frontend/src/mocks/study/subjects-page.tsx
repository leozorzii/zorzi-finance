import { Pencil } from 'lucide-react'
import type { FormEvent } from 'react'
import { controlClass, Field, primaryButtonClass, ghostButtonClass } from '@/components/field'
import { cardClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { MockPage } from '../mock-page'
import { useNotSaved } from '../not-saved'
import { SUBJECTS } from './data'

const input = cn(controlClass, 'text-base')

export default function SubjectsPage() {
  return (
    <MockPage title="Matérias" subtitle="Cada matéria tem a sua meta de horas por semana"
      empty={{
        first: 'Nenhuma matéria ainda. Crie a primeira para poder marcar o tempo.',
        none: 'Nenhuma matéria ativa neste período.',
        action: <NewSubject />,
      }}
    >
      <Subjects />
    </MockPage>
  )
}

function Subjects() {
  const say = useNotSaved()
  return (
    <>
      <ul className={cardClass}>
        {SUBJECTS.map(({ id, name, icon: Icon, goalHours }) => (
          <li key={id} className="border-t border-border py-2 first:border-t-0">
            <div className="flex items-center gap-3">
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <p className="flex-1 font-medium">{name}</p>
              <p className="text-sm text-muted-foreground">{goalHours} h por semana</p>
            </div>
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                <Pencil aria-hidden className="size-4" />
                Editar
              </summary>
              <div className="flex flex-wrap items-end gap-3 pb-2">
                <Field label="Nome" htmlFor={`${id}-name`}>
                  <input id={`${id}-name`} defaultValue={name} className={input} />
                </Field>
                <Field label="Horas por semana" htmlFor={`${id}-goal`}>
                  <input id={`${id}-goal`} inputMode="numeric" defaultValue={goalHours} className={input} />
                </Field>
                <button type="button" className={ghostButtonClass} onClick={() => say('Salvar matéria')}>
                  Salvar matéria
                </button>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <NewSubject />
    </>
  )
}

function NewSubject() {
  const say = useNotSaved()
  const create = (event: FormEvent) => {
    event.preventDefault()
    say('Criar matéria')
  }
  return (
    <form onSubmit={create} className={cn(cardClass, 'flex flex-col gap-3')}>
      <Field label="Nova matéria" htmlFor="subject-name">
        <input id="subject-name" className={input} />
      </Field>
      <Field label="Horas por semana" htmlFor="subject-goal">
        <input id="subject-goal" inputMode="numeric" className={input} />
      </Field>
      <button type="submit" className={primaryButtonClass}>
        Criar matéria
      </button>
    </form>
  )
}
