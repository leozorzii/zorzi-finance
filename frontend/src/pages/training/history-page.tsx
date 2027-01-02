import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ConfirmButton } from '@/components/confirm-button'
import { ghostButtonClass, StateMessage } from '@/components/field'
import { cardClass, confirmButtonClass, linkButtonClass } from '@/components/training/styles'
import { SyncStatus } from '@/components/training/sync-status'
import { WorkoutEditor } from '@/components/training/workout-editor'
import { useDrafts } from '@/hooks/use-training'
import { queryKeys } from '@/lib/query-keys'
import { refreshStartData } from '@/lib/start-data'
import { removeDraft } from '@/lib/training-store'
import { byWeek, describeSet, summary } from '@/lib/workout-history'
import { formatDay } from '@/lib/workout-values'
import * as api from '@/lib/workouts-api'
import type { SetRead, WorkoutRead } from '@/types/workouts'

const shortDay = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

function Failure({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <>
      <StateMessage tone="error">{error.message}</StateMessage>
      <button type="button" className={ghostButtonClass} onClick={onRetry}>
        Tentar de novo
      </button>
    </>
  )
}

/** Páginas de uma lista que o servidor devolve com o cursor `next_before`. */
function usePages<T>(queryKey: readonly unknown[], load: (before: string | null) => Promise<{ workouts: T[]; next_before: string | null }>) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_before,
    networkMode: 'always',
    refetchOnMount: 'always',
  })
  return { ...query, items: query.data?.pages.flatMap((p) => p.workouts) }
}

/** "Ver mais antigos" e o erro de uma lista que já está na tela. */
function More({ query }: { query: ReturnType<typeof usePages> }) {
  if (query.error) {
    const again = () => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
    return <Failure error={query.error} onRetry={again} />
  }
  return (
    query.hasNextPage && (
      <button type="button" className={ghostButtonClass} disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
        Ver mais antigos
      </button>
    )
  )
}

function ExerciseDays({ id }: { id: string }) {
  const query = usePages([...queryKeys.trainingHistory, 'exercise', id], (before) => api.exerciseHistory(id, before))
  const name = query.items?.[0]?.sets[0]?.exercise_name
  if (!query.items) {
    return query.error ? <Failure error={query.error} onRetry={() => void query.refetch()} /> : <StateMessage>Carregando…</StateMessage>
  }
  return (
    <>
      <h1 className="text-xl font-semibold">{name ?? 'Exercício'}</h1>
      {query.items.length === 0 && <StateMessage>Nenhum treino com este exercício.</StateMessage>}
      <ul className="flex flex-col gap-2">
        {query.items.map((day) => (
          <li key={day.workout_id} className={cardClass}>
            <p className="text-sm text-muted-foreground">
              {formatDay(day.day)}/{day.day.slice(0, 4)}
            </p>
            <p className="font-medium tabular-nums">{day.sets.map(describeSet).join(' · ')}</p>
          </li>
        ))}
      </ul>
      <More query={query} />
    </>
  )
}

function exercisesOf(workout: WorkoutRead) {
  const groups = new Map<string, SetRead[]>()
  for (const set of workout.sets) groups.set(set.exercise_id, [...(groups.get(set.exercise_id) ?? []), set])
  return [...groups]
}

function Detail({
  id,
  onExercise,
  onGone,
}: {
  id: string
  onExercise: (id: string) => void
  onGone: (message: string) => void
}) {
  const client = useQueryClient()
  const drafts = useDrafts()
  const [editing, setEditing] = useState(false)
  const query = useQuery({
    queryKey: [...queryKeys.trainingHistory, 'workout', id],
    queryFn: () => api.getWorkout(id),
    networkMode: 'always',
    refetchOnMount: 'always',
  })
  // A "última vez" e os anéis mudam junto. Sem resposta, o próximo `start-data` resolve.
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: queryKeys.trainingHistory })
    await refreshStartData().catch(() => {})
  }
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: () => api.deleteWorkout(id),
    onSuccess: () => {
      removeDraft(id)
      onGone('Treino excluído.')
      void refresh()
    },
  })
  const workout = query.data

  if (!workout || !query.isFetchedAfterMount) {
    return query.error ? <Failure error={query.error} onRetry={() => void query.refetch()} /> : <StateMessage>Carregando…</StateMessage>
  }
  // Com rascunho no aparelho, a correção é no registro: duas edições se atropelariam.
  const local = drafts.some((d) => d.workout.id === id)
  if (editing && !local) {
    return (
      <WorkoutEditor
        workout={workout}
        onCancel={() => setEditing(false)}
        onSaved={() => void refresh().then(() => setEditing(false))}
      />
    )
  }
  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">{workout.title}</h1>
        <p className="text-sm text-muted-foreground">
          {formatDay(workout.day)}/{workout.day.slice(0, 4)}
        </p>
      </div>
      <div className={`${cardClass} flex flex-col gap-2 text-sm`}>
        {workout.duration_minutes !== null && <p>Duração: {workout.duration_minutes} min</p>}
        {workout.effort !== null && <p>Esforço: {workout.effort}</p>}
        {workout.note && <p className="whitespace-pre-wrap">{workout.note}</p>}
        {exercisesOf(workout).map(([exerciseId, sets]) => (
          <div key={exerciseId}>
            <button type="button" className={`${linkButtonClass} font-semibold`} onClick={() => onExercise(exerciseId)}>
              {sets[0].exercise_name}
            </button>
            <p className="tabular-nums">{sets.map(describeSet).join(' · ')}</p>
          </div>
        ))}
      </div>
      {local ? (
        <Link to={`/treinos?treino=${id}`} className={confirmButtonClass}>
          Continuar no registro
        </Link>
      ) : (
        <button type="button" className={confirmButtonClass} onClick={() => setEditing(true)}>
          Corrigir
        </button>
      )}
      {remove.error && (
        <p role="alert" className="text-sm text-negative">
          {remove.error.message}
        </p>
      )}
      <ConfirmButton
        label="Excluir treino"
        question="Excluir este treino?"
        confirmLabel="Sim, excluir"
        disabled={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  )
}

function List({ onOpen }: { onOpen: (id: string) => void }) {
  const query = usePages([...queryKeys.trainingHistory, 'list'], api.listWorkouts)
  return (
    <>
      <h1 className="text-xl font-semibold">Histórico</h1>
      {!query.items ? (
        query.error ? (
          <Failure error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <StateMessage>Carregando…</StateMessage>
        )
      ) : query.items.length === 0 ? (
        <StateMessage>
          Nenhum treino ainda.{' '}
          <Link to="/treinos" className={linkButtonClass}>
            Ir para Hoje
          </Link>
        </StateMessage>
      ) : (
        <>
          {byWeek(query.items).map((week) => (
            <section key={week.monday} aria-label={`Semana de ${shortDay(week.monday)}`} className="flex flex-col gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">Semana de {shortDay(week.monday)}</h2>
              {week.workouts.map((w) => (
                <button key={w.id} type="button" className={`${cardClass} cursor-pointer text-left hover:bg-secondary`} onClick={() => onOpen(w.id)}>
                  <span className="block font-semibold">{w.title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {formatDay(w.day)} · {summary(w)}
                  </span>
                </button>
              ))}
            </section>
          ))}
          <More query={query} />
        </>
      )}
    </>
  )
}

/** Lista, treino aberto (`?treino=`) e histórico do exercício (`?exercicio=`): o "voltar" funciona. */
export function HistoryPage() {
  const [params, setParams] = useSearchParams()
  const drafts = useDrafts()
  const navigate = useNavigate()
  const [message, setMessage] = useState<string | null>(null)
  const workout = params.get('treino')
  const exercise = params.get('exercicio')
  const go = (next: Record<string, string>) => {
    setMessage(null)
    setParams(next)
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      {(workout || exercise) && (
        <button type="button" className={`${linkButtonClass} self-start`} onClick={() => go(exercise && workout ? { treino: workout } : {})}>
          ← Voltar
        </button>
      )}
      {message && (
        <p role="status" className="rounded-2xl border border-border bg-card p-3 text-sm">
          {message}
        </p>
      )}
      <SyncStatus drafts={drafts} onOpen={(id) => void navigate(`/treinos?treino=${id}`)} />
      {exercise ? (
        <ExerciseDays id={exercise} />
      ) : workout ? (
        <Detail
          key={workout}
          id={workout}
          onExercise={(id) => go({ treino: workout, exercicio: id })}
          onGone={(text) => {
            setParams({}, { replace: true })
            setMessage(text)
          }}
        />
      ) : (
        <List onOpen={(id) => go({ treino: id })} />
      )}
    </div>
  )
}
