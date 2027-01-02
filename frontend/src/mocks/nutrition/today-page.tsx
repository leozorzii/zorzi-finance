import { Repeat, Star } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { cardClass, linkButtonClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { MockPage } from '../mock-page'
import { useNotSaved } from '../not-saved'
import { FAVORITES, PAST, RECENT, TODAY } from './data'
import { DetailFields, MealItem } from './meals'
import { totals, values } from './totals'
import { nearest } from './yesterday'

export default function TodayPage() {
  return (
    <MockPage
      title="Nutrição"
      subtitle="Hoje, com o que você informa"
      empty={{
        first: 'Nenhuma refeição ainda. Escreva a primeira; os valores são opcionais.',
        none: 'Nenhuma refeição hoje.',
        action: <QuickForm />,
      }}
    >
      <div className="grid items-start gap-4 lg:grid-cols-[7fr_5fr]">
        <Register />
        <section aria-label="Hoje" className={cardClass}>
          <h2 className="font-semibold">Hoje</h2>
          <p className="text-xs text-muted-foreground">{totals(TODAY)}</p>
          <ul className="mt-2">
            {TODAY.map((meal, index) => (
              <MealItem key={meal.time} id={`today-${index}`} meal={meal} />
            ))}
          </ul>
        </section>
      </div>
    </MockPage>
  )
}

function QuickForm() {
  const say = useNotSaved()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    say('Salvar refeição')
  }
  return (
    <form onSubmit={submit} className={cardClass}>
      <div className="flex gap-2">
        <input aria-label="O que você comeu?" placeholder="O que você comeu?" className={cn(controlClass, 'text-base')} />
        <button type="submit" className={primaryButtonClass}>
          Salvar
        </button>
      </div>
      <details className="mt-1">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium">Detalhes</summary>
        <DetailFields id="new" meal={{}} withTime />
      </details>
    </form>
  )
}

/** O que mais se usa fica no alto: o texto, ontem, os favoritos e os recentes. */
function Register() {
  const say = useNotSaved()
  const [openedAt] = useState(() => new Date())
  const yesterday = nearest(PAST[0].meals, openedAt)
  const chip = cn(ghostButtonClass, 'gap-2')

  return (
    <div className="flex flex-col gap-4">
      <QuickForm />

      {yesterday && (
        <section aria-label="Ontem neste horário" className={cardClass}>
          <h2 className="text-sm font-medium text-muted-foreground">Ontem, {yesterday.time}</h2>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{yesterday.text}</p>
              <p className="text-xs text-muted-foreground">{values(yesterday)}</p>
            </div>
            <button type="button" className={cn(chip, 'shrink-0')} onClick={() => say('Repetir')}>
              <Repeat aria-hidden className="size-4" />
              Repetir
            </button>
          </div>
        </section>
      )}
      <Link to="/nutricao/historico" className={linkButtonClass}>
        Ver o dia de ontem
      </Link>

      <section aria-label="Favoritos" className={cardClass}>
        <h2 className="mb-2 font-semibold">Favoritos</h2>
        <div className="flex flex-wrap gap-2">
          {FAVORITES.map((favorite) => (
            <button key={favorite.text} type="button" className={chip} onClick={() => say('Registrar favorito')}>
              <Star aria-hidden className="size-4" />
              {favorite.text}
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Recentes" className={cardClass}>
        <h2 className="mb-2 font-semibold">Recentes</h2>
        <div className="flex flex-wrap gap-2">
          {RECENT.map((text) => (
            <button key={text} type="button" className={chip} onClick={() => say('Registrar recente')}>
              {text}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
