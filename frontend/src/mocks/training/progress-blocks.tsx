import { Footprints } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass } from '@/components/field'
import { cardClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { Line } from '../charts'
import { shortDate } from '../dates'
import { useNotSaved } from '../not-saved'
import { EXERCISES, OTHER_LIFTS } from './data'
import { evolution, pace, unitOf } from './rules'

const kg = (value: number) => `${value.toLocaleString('pt-BR')} kg`
const input = cn(controlClass, 'text-base')
const LIFTS = [...EXERCISES, ...OTHER_LIFTS]

export function LoadEvolution() {
  const [name, setName] = useState(EXERCISES[1].name)
  const { history } = LIFTS.find((exercise) => exercise.name === name)!
  const bodyweight = unitOf(history) === 'reps'
  const points = evolution(history).map(({ daysAgo, value }) => ({
    daysAgo,
    label: shortDate(daysAgo),
    value,
    text: bodyweight ? `${value} repetições` : kg(value),
  }))
  return (
    <section aria-label="Evolução de carga" className={cn(cardClass, 'min-w-0')}>
      <h2 className="font-semibold">Evolução de carga</h2>
      <select aria-label="Exercício" value={name} onChange={(event) => setName(event.target.value)} className={cn(input, 'mt-2')}>
        {LIFTS.map((exercise) => (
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

/** Corrida e caminhada têm distância e ritmo; o ritmo é calculado, não digitado. */
export function Outing() {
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
      <button type="submit" className={ghostButtonClass}>
        Salvar atividade
      </button>
    </form>
  )
}
