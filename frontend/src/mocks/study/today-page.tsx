import { Play, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ghostButtonClass, primaryButtonClass } from '@/components/field'
import { Link } from 'react-router'
import { cardClass, linkButtonClass, stepButtonClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { Bars } from '../charts'
import { MockPage } from '../mock-page'
import { useNotSaved } from '../not-saved'
import { sessions, SUBJECTS, subjectOf, thisWeek, total, weekdayIndex, weekStart } from './data'
import { clock, duration } from './format'
import { Progress } from './progress'

const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
const WEEKDAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']

export default function TodayPage() {
  const [today] = useState(() => new Date())
  return (
    <MockPage
      title="Estudos"
      subtitle={`Semana que começou em ${day.format(weekStart(today))}, pelo cronômetro`}
      empty={{
        first: 'Nenhuma matéria ainda.',
        none: 'Nenhum tempo marcado nesta semana.',
        action: (
          <Link to="/estudos/materias" className={linkButtonClass}>
            Ver matérias
          </Link>
        ),
      }}
    >
      <Study today={today} />
    </MockPage>
  )
}

function Study({ today }: { today: Date }) {
  const say = useNotSaved()
  // O cronômetro vive só nesta tela: nada vai para o aparelho nem para o servidor.
  const [running, setRunning] = useState<{ subject: string; since: number } | null>(null)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running])

  const all = sessions(today)
  const week = thisWeek(all, today)
  const last = subjectOf([...all].sort((a, b) => a.daysAgo - b.daysAgo)[0].subject)
  const goalHours = SUBJECTS.reduce((sum, subject) => sum + subject.goalHours, 0)
  const index = weekdayIndex(today)
  const perDay = WEEKDAYS.map((label, weekday) => {
    const minutes = total(week.filter((session) => index - session.daysAgo === weekday))
    return { label, value: minutes, text: duration(minutes) }
  })

  const start = (subject: string) => {
    const since = Date.now()
    setNow(since)
    setRunning({ subject, since })
  }
  const stop = () => {
    setRunning(null)
    say('Salvar sessão')
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[5fr_7fr]">
      <section aria-label="Cronômetro" className={cardClass}>
        <h2 className="text-sm font-medium text-muted-foreground">
          {running ? subjectOf(running.subject).name : 'Escolha uma matéria para começar'}
        </h2>
        <p className="my-2 text-5xl font-semibold tabular-nums tracking-tight">
          {clock(running ? Math.floor((now - running.since) / 1000) : 0)}
        </p>
        <div className="flex flex-wrap gap-2">
          {running ? (
            <>
              <button type="button" onClick={stop} className={cn(primaryButtonClass, 'gap-2')}>
                <Square aria-hidden className="size-4" />
                Parar e salvar
              </button>
              <button type="button" onClick={() => setRunning(null)} className={ghostButtonClass}>
                Descartar
              </button>
            </>
          ) : (
            // Parado, a ação principal é começar: a da última sessão, que é a mais provável.
            <button type="button" onClick={() => start(last.id)} className={cn(primaryButtonClass, 'gap-2')}>
              <Play aria-hidden className="size-4" />
              Continuar {last.name}
            </button>
          )}
        </div>
        {running && (
          <p className="mt-2 text-xs text-muted-foreground">
            Para iniciar outra matéria, pare e salve ou descarte esta.
          </p>
        )}
      </section>

      <section aria-label="Meta semanal" className={cardClass}>
        <h2 className="font-semibold">Meta semanal</h2>
        <p className="text-xl font-semibold tabular-nums">
          {duration(total(week))} <span className="text-sm font-normal text-muted-foreground">de {goalHours} h</span>
        </p>
        <Progress name="Meta semanal" minutes={total(week)} goalHours={goalHours} />
        <Bars name="Horas por dia" points={perDay} />
      </section>

      <ul aria-label="Matérias" className={cn(cardClass, 'lg:col-span-2')}>
        {SUBJECTS.map(({ id, name, icon: Icon, goalHours: goal }) => {
          const done = total(week.filter((session) => session.subject === id))
          return (
            <li key={id} className="flex items-center gap-3 border-t border-border py-2 first:border-t-0">
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name}</p>
                <Progress name={name} minutes={done} goalHours={goal} />
                <p className="text-xs text-muted-foreground">
                  {duration(done)} de {goal} h
                </p>
              </div>
              <button
                type="button"
                aria-label={`Iniciar ${name}`}
                disabled={running !== null}
                onClick={() => start(id)}
                className={cn(stepButtonClass, 'disabled:cursor-default disabled:opacity-40')}
              >
                <Play aria-hidden className="size-4" />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
