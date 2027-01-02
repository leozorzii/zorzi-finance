import { Footprints, Trophy } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { cardClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { Line } from '../charts'
import { shortDate } from '../dates'
import { useNotSaved } from '../not-saved'
import { EXERCISES } from './data'
import { evolution, pace, record, suggestLoad, unitOf } from './rules'

const kg = (value: number) => `${value.toLocaleString('pt-BR')} kg`
const input = cn(controlClass, 'text-base')

/** Carga e recordes (spec 0101), ao lado do registro de verdade e sem mexer nele. */
export function TodayBlocks() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Suggestions />
      <Evolution />
      <Records />
      <Outing />
    </div>
  )
}

function Suggestions() {
  const say = useNotSaved()
  // A carga só muda quando a pessoa pede: a sugestão nunca preenche sozinha.
  const [loads, setLoads] = useState<Record<string, string>>({})
  return (
    <section aria-label="Sugestão de carga" className={cardClass}>
      <h2 className="font-semibold">Sugestão de carga</h2>
      <p className="text-xs text-muted-foreground">Dois treinos seguidos batendo a meta com a mesma carga: +2,5 kg.</p>
      <ul>
        {EXERCISES.map(({ name, plan, history }) => {
          const last = history[0].sets[0].weight
          const suggested = suggestLoad(plan, history)
          if (last === null) return null
          return (
            <li key={name} className="border-t border-border py-3">
              <p className="font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">
                {plan.sets} × {plan.reps} · última vez {kg(last)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Carga de ${name} em kg`}
                  inputMode="decimal"
                  value={loads[name] ?? last.toLocaleString('pt-BR')}
                  onChange={(event) => setLoads({ ...loads, [name]: event.target.value })}
                  className={cn(input, 'w-28')}
                />
                {suggested !== null && (
                  <button
                    type="button"
                    className={ghostButtonClass}
                    onClick={() => setLoads({ ...loads, [name]: suggested.toLocaleString('pt-BR') })}
                  >
                    Usar {kg(suggested)}
                  </button>
                )}
                <button type="button" className={primaryButtonClass} onClick={() => say('Confirmar série')}>
                  Confirmar
                </button>
              </div>
              {suggested === null && <p className="mt-1 text-xs text-muted-foreground">Sem sugestão por enquanto.</p>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Evolution() {
  const [name, setName] = useState(EXERCISES[1].name)
  const { history } = EXERCISES.find((exercise) => exercise.name === name)!
  const bodyweight = unitOf(history) === 'reps'
  const points = evolution(history).map(({ daysAgo, value }) => ({
    daysAgo,
    label: shortDate(daysAgo),
    value,
    text: bodyweight ? `${value} repetições` : kg(value),
  }))
  return (
    <section aria-label="Evolução de carga" className={cardClass}>
      <h2 className="font-semibold">Evolução de carga</h2>
      <select aria-label="Exercício" value={name} onChange={(event) => setName(event.target.value)} className={cn(input, 'mt-2')}>
        {EXERCISES.map((exercise) => (
          <option key={exercise.name}>{exercise.name}</option>
        ))}
      </select>
      <Line name={`Evolução de ${name}`} points={points} />
      <p className="text-xs text-muted-foreground">
        {bodyweight ? 'Maior número de repetições por dia' : 'Maior carga por dia'}, nos últimos 12 dias do exercício.
      </p>
    </section>
  )
}

function Records() {
  return (
    <section aria-label="Recordes" className={cardClass}>
      <h2 className="font-semibold">Recordes</h2>
      <ul>
        {EXERCISES.map(({ name, history }) => {
          const best = record(history)!
          return (
            <li key={name} className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
              <Trophy aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name}</p>
                <p className="text-xs text-muted-foreground">em {shortDate(best.daysAgo)}</p>
              </div>
              <p className="font-semibold tabular-nums">
                {best.weight === null ? `${best.reps} repetições` : `${best.reps} × ${kg(best.weight)}`}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Corrida e caminhada têm distância e ritmo; o ritmo é calculado, não digitado. */
function Outing() {
  const say = useNotSaved()
  const [minutes, setMinutes] = useState('30')
  const [distance, setDistance] = useState('')
  const result = pace(Number(minutes), Number(distance.replace(',', '.')))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    say('Salvar atividade')
  }
  return (
    <form onSubmit={submit} aria-label="Corrida ou caminhada" className={cn(cardClass, 'flex flex-col gap-3')}>
      <h2 className="flex items-center gap-2 font-semibold">
        <Footprints aria-hidden className="size-5" />
        Corrida ou caminhada
      </h2>
      <Field label="Atividade" htmlFor="outing-kind">
        <select id="outing-kind" className={input}>
          <option>Corrida</option>
          <option>Caminhada</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Duração (min)" htmlFor="outing-minutes">
          <input id="outing-minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={input} />
        </Field>
        <Field label="Distância (km)" htmlFor="outing-distance">
          <input id="outing-distance" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} className={input} />
        </Field>
      </div>
      <p className="text-sm">
        Ritmo: <strong className="tabular-nums">{result ?? 'informe a distância'}</strong>
      </p>
      <Field label="Esforço de 1 a 10 (opcional)" htmlFor="outing-effort">
        <select id="outing-effort" defaultValue="" className={input}>
          <option value="">Não informar</option>
          {Array.from({ length: 10 }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
      </Field>
      <button type="submit" className={primaryButtonClass}>
        Salvar atividade
      </button>
    </form>
  )
}
