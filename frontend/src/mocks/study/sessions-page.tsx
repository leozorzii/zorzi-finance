import { useState } from 'react'
import { ghostButtonClass } from '@/components/field'
import { Link } from 'react-router'
import { cardClass, linkButtonClass } from '@/components/training/styles'
import { longDate } from '../dates'
import { MockPage } from '../mock-page'
import { useNotSaved } from '../not-saved'
import { sessions, subjectOf } from './data'
import { duration } from './format'
import { ItemActions } from '@/components/item-actions'

export default function SessionsPage() {
  return (
    <MockPage
      title="Sessões"
      subtitle="Tempo marcado no cronômetro"
      empty={{
        first: 'Nenhuma sessão ainda. Ela aparece quando você para o cronômetro.',
        none: 'Nenhuma sessão neste período.',
        action: (
          <Link to="/estudos" className={linkButtonClass}>
            Ir para o cronômetro
          </Link>
        ),
      }}
    >
      <Sessions />
    </MockPage>
  )
}

function Sessions() {
  const say = useNotSaved()
  const [all] = useState(() => sessions(new Date()))
  return (
    <ul className={cardClass}>
      {all.map((session) => {
        const { name, icon: Icon } = subjectOf(session.subject)
        const when = `${longDate(session.daysAgo)}, às ${session.start}`
        return (
          <li key={when} className="flex items-center gap-3 border-t border-border py-2 first:border-t-0">
            <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">
                {when} · {duration(session.minutes)}
              </p>
            </div>
            <ItemActions item={`sessão de ${name}, ${when}`} className="text-right [&>div]:justify-end">
              <button
                type="button"
                aria-label={`Excluir sessão de ${name}, ${when}`}
                className={ghostButtonClass}
                onClick={() => say('Excluir sessão')}
              >
                Excluir
              </button>
            </ItemActions>
          </li>
        )
      })}
    </ul>
  )
}
