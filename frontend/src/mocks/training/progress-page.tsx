import { Medal, Trophy } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { controlClass, Field, primaryButtonClass } from '@/components/field'
import { Link } from 'react-router'
import { cardClass, linkButtonClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { MockPage } from '../mock-page'
import { shortDate } from '../dates'
import { useNotSaved } from '../not-saved'
import { useScenario } from '../use-scenario'
import { EXERCISES, OTHER_LIFTS } from './data'
import {
  closestRank,
  DISTANCES_KM,
  distanceMarks,
  level,
  LIFT_RATIOS,
  liftRank,
  personalMark,
  RANKS,
  totalXp,
  trails,
  XP_PER_LEVEL,
  type Weighing,
} from './progress'
import { LoadEvolution, Outing } from './progress-blocks'
import { isoDaysAgo, liftHistory, SESSIONS, WEIGHINGS } from './progress-data'
import { pace, record } from './rules'

const number = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const kg = (value: number) => `${number(value)} kg`

/** Treinos como jogo (spec 0101, #141). Só no demo: nada é salvo e nada chama a API. */
export default function TrainingProgress() {
  return (
    <MockPage
      title="Progresso"
      subtitle="De todos os treinos registrados. Os limites são deste app."
      empty={{
        first: 'Nenhum treino ainda: o nível, o rank e as conquistas começam no primeiro registro.',
        none: 'Nenhum treino neste período. O nível e as conquistas não se perdem.',
        action: (
          <Link to="/treinos" className={linkButtonClass}>
            Ir para Hoje
          </Link>
        ),
      }}
      extraScenarios={{ 'sem-peso': 'Sem peso corporal', 'poucas-series': 'Séries insuficientes' }}
    >
      <Content />
    </MockPage>
  )
}

function Content() {
  const { scenario } = useScenario({ 'sem-peso': '', 'poucas-series': '' })
  const [typed, setTyped] = useState<Weighing[]>([])
  const weighings = [...(scenario === 'sem-peso' ? [] : WEIGHINGS), ...typed]
  // Sem série que sirva (1 a 10 repetições com carga), não há 1RM nem marca.
  const lifts = scenario === 'poucas-series' ? liftHistory.map(({ name }) => ({ name, history: [] })) : liftHistory
  return (
    <>
      {/* Duas colunas soltas: um bloco curto não abre buraco embaixo do vizinho alto. */}
      <NextRank weighings={weighings} lifts={lifts} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Ranks weighings={weighings} lifts={lifts} />
          <LevelCard />
          <BodyWeight weighings={weighings} onAdd={(next) => setTyped([...typed, next])} />
          <Outing />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Marks lifts={lifts} />
          <LoadEvolution />
          <Trails />
          <Sports />
        </div>
      </div>
      <Achievements />
    </>
  )
}

/** O destaque da página: o degrau mais perto de ser alcançado. */
function NextRank({ weighings, lifts }: { weighings: Weighing[]; lifts: typeof liftHistory }) {
  const next = closestRank(
    lifts.flatMap(({ name, history }) => {
      const ratios = LIFT_RATIOS[name]
      return ratios ? [{ name, rank: liftRank(ratios, history, weighings) }] : []
    }),
  )
  if (!next) return null
  const { name, rank } = next
  return (
    <Card title="Próximo rank">
      <p className="mt-1 text-2xl font-semibold tracking-[-0.03em]">
        {name}: {RANKS[rank.index + 1]}
      </p>
      <p className="text-sm">Faltam {kg(rank.missing)} na 1RM estimada.</p>
      <Bar part={rank.best / (rank.best + rank.missing)} />
    </Card>
  )
}

function Card({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn(cardClass, 'min-w-0')}>
      <h2 className="font-semibold">{title}</h2>
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
      {children}
    </section>
  )
}

/** Barra de progresso; o texto ao lado diz o mesmo, então ela é só visual. */
function Bar({ part }: { part: number }) {
  return (
    <div aria-hidden className="mt-1 h-2 rounded-full bg-secondary">
      <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(1, part) * 100}%` }} />
    </div>
  )
}

function LevelCard() {
  const xp = totalXp(SESSIONS)
  const now = level(xp)
  return (
    <Card title="Nível" help="100 XP por registro, +20 com todas as séries. Vale nos 5 primeiros de cada semana.">
      <p className="mt-2 text-[34px] font-semibold tabular-nums">Nível {now.level}</p>
      <Bar part={now.into / XP_PER_LEVEL} />
      <p className="mt-1 text-sm text-muted-foreground">
        {now.into} de {XP_PER_LEVEL} XP para o nível {now.level + 1} · {xp} XP no total
      </p>
    </Card>
  )
}

function BodyWeight({ weighings, onAdd }: { weighings: Weighing[]; onAdd: (next: Weighing) => void }) {
  const say = useNotSaved()
  const [text, setText] = useState('')
  const value = Number(text.replace(',', '.'))
  const valid = value >= 20 && value <= 400
  const current = weighings.at(-1)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid) return
    onAdd({ date: isoDaysAgo(0), kg: value })
    setText('')
    say('Informar peso')
  }
  return (
    <Card title="Peso corporal" help="Usado só no rank. Na versão de verdade virá de Saúde.">
      <p className="mt-2 text-sm">{current ? `Última pesagem: ${kg(current.kg)}` : 'Nenhum peso informado.'}</p>
      <form onSubmit={submit} className="mt-2 flex items-end gap-2">
        <Field label="Peso de hoje (kg)" htmlFor="progress-weight">
          <input
            id="progress-weight"
            inputMode="decimal"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={cn(controlClass, 'text-base')}
          />
        </Field>
        <button type="submit" className={primaryButtonClass} disabled={!valid}>
          Usar
        </button>
      </form>
    </Card>
  )
}

function Ranks({ weighings, lifts }: { weighings: Weighing[]; lifts: typeof liftHistory }) {
  return (
    <Card title="Rank" help="1RM estimada dividida pelo peso corporal. Nunca cai.">
      <ul>
        {lifts.flatMap(({ name, history }) => {
          const ratios = LIFT_RATIOS[name]
          if (!ratios) return []
          const rank = liftRank(ratios, history, weighings)
          return (
            <li key={name} className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
              <Medal aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name}</p>
                <p className="text-xs text-muted-foreground">
                  {!rank
                    ? weighings.length === 0
                      ? 'Informe o peso para ver o rank.'
                      : 'Faltam séries com carga, de 1 a 10 repetições.'
                    : rank.missing === null
                      ? `1RM estimada ${kg(rank.best)}`
                      : `1RM estimada ${kg(rank.best)} · faltam ${kg(rank.missing)} para ${RANKS[rank.index + 1]}`}
                </p>
              </div>
              <p className="font-semibold">{rank ? RANKS[rank.index] : '—'}</p>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** Recordes e, fora do rank, a comparação com o começo (os dois blocos viraram um). */
function Marks({ lifts }: { lifts: typeof liftHistory }) {
  const rows = lifts.flatMap(({ name, history }) => {
    const done = [...EXERCISES, ...OTHER_LIFTS].find((item) => item.name === name)!
    const best = history.length > 0 ? record(done.history) : null
    return best ? [{ name, best, mark: LIFT_RATIOS[name] ? null : personalMark(history) }] : []
  })
  return (
    <Card title="Marcas pessoais" help="A melhor série de cada exercício. Fora do rank, também onde você começou.">
      {rows.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Ainda sem séries suficientes para comparar.</p>}
      <ul>
        {rows.map(({ name, best, mark }) => (
          <li key={name} className="flex justify-between gap-3 border-t border-border py-3 first:border-t-0">
            <span className="min-w-0 font-medium">
              {name}
              <span className="block text-xs font-normal text-muted-foreground">em {shortDate(best.daysAgo)}</span>
            </span>
            <span className="text-right tabular-nums">
              {best.weight === null ? `${best.reps} repetições` : `${best.reps} × ${kg(best.weight)}`}
              {mark && (
                <span className="block text-xs text-muted-foreground">
                  começou em {mark.unit === 'kg' ? kg(mark.base) : `${mark.base} repetições`}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Trails() {
  return (
    <Card title="Trilhas" help="Um nível a cada 8 sessões de cada grupo muscular ou esporte.">
      <ul className="mt-2 grid grid-cols-2 gap-3">
        {trails(SESSIONS).map((item) => (
          <li key={item.name}>
            <p className="text-sm font-medium">
              {item.name} <span className="text-muted-foreground">· nível {item.level}</span>
            </p>
            <Bar part={(item.sessions % 8) / 8} />
            <p className="text-xs text-muted-foreground">
              {item.sessions} {item.sessions === 1 ? 'sessão' : 'sessões'}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Sports() {
  const footvolley = SESSIONS.filter((session) => session.kind === 'Futevôlei')
  const hours = footvolley.reduce((sum, session) => sum + (session.minutes ?? 0), 0) / 60
  return (
    <Card title="Esportes">
      {['Corrida', 'Caminhada'].map((kind) => {
        const marks = distanceMarks(SESSIONS, kind)
        return (
          <div key={kind} className="mt-2 border-t border-border pt-2">
            <p className="font-medium">{kind}</p>
            <p className="text-sm text-muted-foreground">
              {marks.fastest
                ? `Maior distância ${number(marks.longest)} km · melhor ritmo ${pace(marks.fastest.minutes!, marks.fastest.km!)}`
                : 'Nenhuma saída com distância.'}
            </p>
            <ul className="mt-1 flex flex-wrap gap-2">
              {DISTANCES_KM.map((km) => {
                const done = marks.reached.includes(km)
                return (
                  <li
                    key={km}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs',
                      done ? 'border-foreground font-medium' : 'border-dashed border-border text-muted-foreground',
                    )}
                  >
                    {km} km{done ? ' ✓' : <span className="sr-only"> (falta)</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      <div className="mt-2 border-t border-border pt-2">
        <p className="font-medium">Futevôlei</p>
        <p className="text-sm text-muted-foreground">
          {footvolley.length} sessões · {number(hours)} horas
        </p>
      </div>
    </Card>
  )
}

function Achievements() {
  const strength = SESSIONS.filter((session) => session.exercises).length
  const longest = distanceMarks(SESSIONS, 'Corrida').longest
  const list = [
    { name: 'Primeiro registro', done: SESSIONS.length >= 1 },
    { name: '10 registros', done: SESSIONS.length >= 10 },
    { name: '25 treinos de força', done: strength >= 25 },
    { name: 'Correu 5 km', done: longest >= 5 },
    { name: 'Correu 10 km', done: longest >= 10 },
    { name: '100 registros', done: SESSIONS.length >= 100 },
  ]
  return (
    <Card title="Conquistas" help="Acumulam para sempre: não há prazo nem dias seguidos.">
      <ul className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
        {list.map(({ name, done }) => (
          <li
            key={name}
            className={cn(
              'flex items-center gap-2 rounded-2xl border p-3 text-sm',
              done ? 'border-border font-medium' : 'border-dashed border-border text-muted-foreground',
            )}
          >
            <Trophy aria-hidden className="size-4 shrink-0" />
            <span>
              {name}
              <span className="block text-xs font-normal text-muted-foreground">{done ? 'Conquistada' : 'Ainda não'}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
