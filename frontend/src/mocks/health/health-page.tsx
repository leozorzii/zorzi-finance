import { Bed, Flame, Footprints, HeartPulse, Scale } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { FormEvent, ReactNode } from 'react'
import { controlClass, Field, primaryButtonClass } from '@/components/field'
import { cardClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { Bars, Line } from '../charts'
import { shortDate } from '../dates'
import { MockPage } from '../mock-page'
import { useNotSaved } from '../not-saved'
import { ACTIVE_ENERGY, RESTING_HEART, SLEEP_MINUTES, STEPS, WEIGHTS } from './data'

const number = (value: number) => value.toLocaleString('pt-BR')
const hours = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
const average = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)

/** O último valor é o de ontem; cada anterior, um dia antes. */
const daily = (values: number[], format: (value: number) => string) =>
  values.map((value, index) => ({ label: shortDate(values.length - index), value, text: format(value) }))

function Metric(props: { icon: LucideIcon; name: string; value: string; detail: string; children: ReactNode }) {
  const { icon: Icon, name, value, detail, children } = props
  return (
    <section aria-label={name} className={cardClass}>
      <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Icon aria-hidden className="size-5" />
        {name}
      </h2>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className="text-xs text-muted-foreground">{detail}</p>
      {children}
    </section>
  )
}

function DailyMetric(props: { icon: LucideIcon; name: string; values: number[]; format: (value: number) => string }) {
  const { icon, name, values, format } = props
  return (
    <Metric icon={icon} name={name} value={format(values.at(-1)!)} detail={`ontem · média de 30 dias: ${format(average(values))}`}>
      <Bars name={name} points={daily(values, format)} />
    </Metric>
  )
}

export default function HealthPage() {
  return (
    <MockPage
      title="Saúde"
      subtitle="Um valor por dia, nos últimos 30 dias"
      empty={{
        first: 'Nada registrado ainda. Comece informando o peso de hoje.',
        none: 'Nenhum registro nos últimos 30 dias.',
        action: <WeightForm />,
      }}
    >
      <HealthCards />
    </MockPage>
  )
}

function HealthCards() {
  const weights = WEIGHTS.map(([days, value]) => ({
    daysAgo: days,
    label: shortDate(days),
    value,
    text: `${value.toLocaleString('pt-BR', { minimumFractionDigits: 1 })} kg`,
  }))
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <DailyMetric icon={Footprints} name="Passos" values={STEPS} format={number} />
      <DailyMetric icon={Bed} name="Sono" values={SLEEP_MINUTES} format={hours} />
      <Metric icon={Scale} name="Peso" value={weights.at(-1)!.text} detail={`digitado à mão · última pesagem em ${weights.at(-1)!.label}`}>
        <Line name="Peso" points={weights} />
      </Metric>
      <DailyMetric icon={HeartPulse} name="Frequência em repouso" values={RESTING_HEART} format={(bpm) => `${bpm} bpm`} />
      <DailyMetric icon={Flame} name="Energia ativa" values={ACTIVE_ENERGY} format={(kcal) => `${number(kcal)} kcal`} />
      <WeightForm />
    </div>
  )
}

function WeightForm() {
  const say = useNotSaved()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    say('Salvar peso')
  }
  return (
    <form onSubmit={submit} className={cn(cardClass, 'flex flex-col justify-center gap-3')}>
      <Field label="Peso de hoje (kg)" htmlFor="weight">
        <input id="weight" inputMode="decimal" className={cn(controlClass, 'text-base')} />
      </Field>
      <button type="submit" className={primaryButtonClass}>
        Salvar peso
      </button>
    </form>
  )
}
