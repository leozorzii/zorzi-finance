import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ConfirmButton } from '@/components/confirm-button'
import { Field, ghostButtonClass, primaryButtonClass, StateMessage } from '@/components/field'
import { SegmentedRadio } from '@/components/segmented-radio'
import { ExerciseManager } from '@/components/training/exercise-manager'
import { cardClass, fieldClass, linkButtonClass, stepButtonClass } from '@/components/training/styles'
import { ApiError } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'
import * as api from '@/lib/workouts-api'
import { applyExercise } from '@/lib/training-store'
import type { Exercise, Template, WorkoutKind } from '@/types/workouts'

const MAX_SETS = 20

interface Row {
  exercise_id: string
  name: string
  sets: string
  reps: string
}

const between = (text: string, max: number) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= max

/** Acrescenta um exercício pelo nome: usa o cadastrado, reativa o arquivado ou cria. */
function AddExercise({
  exercises,
  taken,
  onAdd,
}: {
  exercises: Exercise[]
  taken: Set<string>
  onAdd: (exercise: Exercise) => void
}) {
  const [name, setName] = useState('')
  const [archived, setArchived] = useState<{ id: string; message: string } | null>(null)
  const add = (exercise: Exercise) => {
    setName('')
    setArchived(null)
    if (!taken.has(exercise.id)) onAdd(exercise)
  }
  const create = useMutation({
    networkMode: 'always',
    mutationFn: async (typed: string) => {
      try {
        return await api.createExercise(typed)
      } catch (error) {
        // 409: já existe. A resposta diz qual é e se está arquivado.
        if (!(error instanceof ApiError) || error.status !== 409) throw error
        const body = error.body as { exercise_id: string; archived: boolean }
        if (body.archived) {
          setArchived({ id: body.exercise_id, message: error.message })
          return null
        }
        return { id: body.exercise_id, name: typed, archived: false }
      }
    },
    onSuccess: (exercise) => exercise && add(exercise),
  })
  const reactivate = useMutation({
    networkMode: 'always',
    mutationFn: api.reactivateExercise,
    onSuccess: (exercise) => {
      applyExercise(exercise)
      add(exercise)
    },
  })
  const submit = () => {
    const typed = name.trim()
    if (!typed) return
    const known = exercises.find((e) => !e.archived && e.name.toLocaleLowerCase() === typed.toLocaleLowerCase())
    if (known) add(known)
    else create.mutate(typed)
  }
  const error = create.error ?? reactivate.error

  return (
    <div className="flex flex-col gap-2">
      <Field label="Exercício" htmlFor="exercise-name">
        <div className="flex gap-2">
          <input
            id="exercise-name"
            list="known-exercises"
            className={fieldClass}
            maxLength={60}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              submit()
            }}
          />
          <button type="button" className={ghostButtonClass} disabled={create.isPending} onClick={submit}>
            Adicionar
          </button>
        </div>
      </Field>
      <datalist id="known-exercises">
        {exercises
          .filter((e) => !e.archived && !taken.has(e.id))
          .map((e) => (
            <option key={e.id} value={e.name} />
          ))}
      </datalist>
      {archived && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span role="alert">{archived.message}</span>
          <button type="button" className={ghostButtonClass} onClick={() => reactivate.mutate(archived.id)}>
            Reativar
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error.message}
        </p>
      )}
    </div>
  )
}

function TemplateForm({
  template,
  exercises,
  onClose,
}: {
  template: Template | null
  exercises: Exercise[]
  onClose: () => void
}) {
  const client = useQueryClient()
  const [name, setName] = useState(template?.name ?? '')
  const [kind, setKind] = useState<WorkoutKind>(template?.kind ?? 'strength')
  const [rows, setRows] = useState<Row[]>(
    () =>
      template?.exercises.map((e) => ({
        exercise_id: e.exercise_id,
        name: e.name,
        sets: String(e.sets),
        reps: e.target_reps ? String(e.target_reps) : '',
      })) ?? [],
  )
  const refresh = () => {
    for (const queryKey of [queryKeys.trainingTemplates, queryKeys.trainingStartData]) {
      void client.invalidateQueries({ queryKey })
    }
  }
  const save = useMutation({
    networkMode: 'always',
    mutationFn: () =>
      api.saveTemplate(
        {
          name,
          kind,
          exercises:
            kind === 'activity'
              ? []
              : rows.map((r) => ({
                  exercise_id: r.exercise_id,
                  sets: Number(r.sets),
                  target_reps: r.reps ? Number(r.reps) : null,
                })),
        },
        template?.id,
      ),
    onSuccess: () => {
      refresh()
      onClose()
    },
  })
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: () => api.deleteTemplate(template!.id),
    onSuccess: () => {
      refresh()
      onClose()
    },
  })
  const valid =
    name.trim() !== '' &&
    (kind === 'activity' || rows.every((r) => between(r.sets, MAX_SETS) && (r.reps === '' || between(r.reps, 999))))
  const change = (index: number, over: Partial<Row>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...over } : row)))
  const move = (index: number, by: -1 | 1) => {
    const next = [...rows]
    ;[next[index], next[index + by]] = [next[index + by], next[index]]
    setRows(next)
  }
  const error = save.error ?? remove.error

  return (
    <form
      className={`${cardClass} flex flex-col gap-4`}
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) save.mutate()
      }}
    >
      <h1 className="text-xl font-semibold">{template ? `Editar ${template.name}` : 'Nova ficha'}</h1>
      <Field label="Nome" htmlFor="template-name">
        <input
          id="template-name"
          className={fieldClass}
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <SegmentedRadio
        legend="Tipo"
        options={[
          { value: 'strength', label: 'Musculação' },
          { value: 'activity', label: 'Atividade' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind === 'strength' && (
        <>
          <ol className="flex flex-col gap-2">
            {rows.map((row, index) => (
              <li key={row.exercise_id} className="flex flex-col gap-2 rounded-2xl bg-muted p-3">
                <div className="flex items-center gap-2">
                  <span className="flex-1 font-medium">
                    {row.name}
                    {exercises.some((e) => e.id === row.exercise_id && e.archived) && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        arquivado: não entra no registro
                      </span>
                    )}
                  </span>
                  <button type="button" className={stepButtonClass} aria-label={`Subir ${row.name}`} disabled={index === 0} onClick={() => move(index, -1)}>
                    ↑
                  </button>
                  <button type="button" className={stepButtonClass} aria-label={`Descer ${row.name}`} disabled={index === rows.length - 1} onClick={() => move(index, 1)}>
                    ↓
                  </button>
                  <button type="button" className={stepButtonClass} aria-label={`Tirar ${row.name}`} onClick={() => setRows(rows.filter((_, i) => i !== index))}>
                    ×
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted-foreground">
                    Séries
                    <input
                      className={fieldClass}
                      inputMode="numeric"
                      aria-label={`Séries de ${row.name}`}
                      aria-invalid={!between(row.sets, MAX_SETS)}
                      value={row.sets}
                      onChange={(event) => change(index, { sets: event.target.value })}
                    />
                  </label>
                  <label className="text-xs text-muted-foreground">
                    Repetições (opcional)
                    <input
                      className={fieldClass}
                      inputMode="numeric"
                      aria-label={`Repetições de ${row.name}`}
                      aria-invalid={row.reps !== '' && !between(row.reps, 999)}
                      value={row.reps}
                      onChange={(event) => change(index, { reps: event.target.value })}
                    />
                  </label>
                </div>
              </li>
            ))}
          </ol>
          <AddExercise
            exercises={exercises}
            taken={new Set(rows.map((r) => r.exercise_id))}
            onAdd={(exercise) =>
              setRows((current) => [...current, { exercise_id: exercise.id, name: exercise.name, sets: '3', reps: '10' }])
            }
          />
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error.message}
        </p>
      )}
      <button type="submit" className={primaryButtonClass} disabled={!valid || save.isPending}>
        Salvar ficha
      </button>
      <button type="button" className={linkButtonClass} onClick={onClose}>
        Cancelar
      </button>
      {template && (
        <ConfirmButton
          label="Excluir ficha"
          question="Excluir? Os treinos já feitos continuam no histórico."
          confirmLabel="Sim, excluir"
          onConfirm={() => remove.mutate()}
        />
      )}
    </form>
  )
}

export function TemplatesPage() {
  // Criar e editar ficha exige o servidor: sem ele a consulta falha e a tela diz isso.
  const templates = useQuery({ queryKey: queryKeys.trainingTemplates, queryFn: api.listTemplates, networkMode: 'always' })
  const exercises = useQuery({ queryKey: queryKeys.trainingExercises, queryFn: api.listExercises, networkMode: 'always' })
  const [editing, setEditing] = useState<Template | 'new' | null>(null)
  const [managing, setManaging] = useState(false)
  const client = useQueryClient()
  const error = templates.error ?? exercises.error

  if (exercises.data && managing) {
    return <ExerciseManager exercises={exercises.data} onClose={() => setManaging(false)} />
  }

  if (templates.data && exercises.data && editing) {
    return (
      <div className="mx-auto max-w-xl">
        <TemplateForm
          template={editing === 'new' ? null : editing}
          exercises={exercises.data}
          onClose={() => {
            setEditing(null)
            void client.invalidateQueries({ queryKey: queryKeys.trainingExercises })
          }}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <h1 className="text-xl font-semibold">Fichas</h1>
      {templates.data && exercises.data ? (
        <>
          <button type="button" className={primaryButtonClass} onClick={() => setEditing('new')}>
            Nova ficha
          </button>
          <button type="button" className={ghostButtonClass} onClick={() => setManaging(true)}>
            Gerenciar exercícios
          </button>
          {templates.data.length === 0 && <StateMessage>Nenhuma ficha ainda.</StateMessage>}
          {templates.data.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`${cardClass} cursor-pointer text-left hover:bg-secondary`}
              onClick={() => setEditing(template)}
            >
              <span className="block font-semibold">{template.name}</span>
              <span className="block text-sm text-muted-foreground">
                {template.kind === 'activity' ? 'Atividade' : template.exercises.map((e) => e.name).join(', ') || 'Sem exercícios'}
              </span>
            </button>
          ))}
        </>
      ) : error ? (
        <>
          <StateMessage tone="error">{error.message}</StateMessage>
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() => {
              void templates.refetch()
              void exercises.refetch()
            }}
          >
            Tentar de novo
          </button>
        </>
      ) : (
        <StateMessage>Carregando…</StateMessage>
      )}
    </div>
  )
}
