import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { ghostButtonClass, StateMessage } from '@/components/field'
import { cardClass, confirmButtonClass, fieldClass, linkButtonClass } from '@/components/training/styles'
import { queryKeys } from '@/lib/query-keys'
import * as api from '@/lib/workouts-api'
import type { Schedule } from '@/lib/workouts-api'
import type { Template } from '@/types/workouts'

const DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

function WeekForm({ schedule, templates }: { schedule: Schedule; templates: Template[] }) {
  const client = useQueryClient()
  const [days, setDays] = useState(schedule)
  const save = useMutation({
    networkMode: 'always',
    mutationFn: () => api.saveSchedule(days),
    onSuccess: (saved) => {
      client.setQueryData(queryKeys.trainingSchedule, saved)
      void client.invalidateQueries({ queryKey: queryKeys.trainingStartData })
    },
  })

  return (
    <form
      className={`${cardClass} flex flex-col gap-3`}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      {days.map(({ weekday, template_id }) => (
        <label key={weekday} className="flex items-center gap-3">
          <span className="w-20 shrink-0 text-sm font-medium">{DAYS[weekday]}</span>
          <select
            className={fieldClass}
            value={template_id ?? ''}
            onChange={(event) => {
              save.reset()
              const chosen = event.target.value || null
              setDays(days.map((d) => (d.weekday === weekday ? { weekday, template_id: chosen } : d)))
            }}
          >
            <option value="">Descanso</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      {save.error && (
        <p role="alert" className="text-sm text-negative">
          {save.error.message}
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="text-sm">
          Semana salva.
        </p>
      )}
      <button type="submit" className={confirmButtonClass} disabled={save.isPending}>
        Salvar semana
      </button>
    </form>
  )
}

export function WeekPage() {
  // Sempre do servidor: o formulário não pode partir de uma semana velha.
  const options = { networkMode: 'always' as const, refetchOnMount: 'always' as const }
  const schedule = useQuery({ queryKey: queryKeys.trainingSchedule, queryFn: api.getSchedule, ...options })
  const templates = useQuery({ queryKey: queryKeys.trainingTemplates, queryFn: api.listTemplates, ...options })
  const error = schedule.error ?? templates.error
  const ready = schedule.isFetchedAfterMount && templates.isFetchedAfterMount && schedule.data && templates.data

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <h1 className="text-xl font-semibold">Semana</h1>
      {error ? (
        <>
          <StateMessage tone="error">{error.message}</StateMessage>
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() => {
              void schedule.refetch()
              void templates.refetch()
            }}
          >
            Tentar de novo
          </button>
        </>
      ) : ready ? (
        <>
          {templates.data.length === 0 && (
            <p className="text-sm">
              Nenhuma ficha ainda.{' '}
              <Link to="/treinos/fichas" className={linkButtonClass}>
                Criar ficha
              </Link>
            </p>
          )}
          <WeekForm schedule={schedule.data} templates={templates.data} />
        </>
      ) : (
        <StateMessage>Carregando…</StateMessage>
      )}
    </div>
  )
}
