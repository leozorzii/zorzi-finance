import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ghostButtonClass } from '@/components/field'
import { cardClass, fieldClass, linkButtonClass } from '@/components/training/styles'
import { queryKeys } from '@/lib/query-keys'
import { refreshStartData } from '@/lib/start-data'
import { applyExercise, renameExercise } from '@/lib/training-store'
import * as api from '@/lib/workouts-api'
import type { Exercise } from '@/types/workouts'
import { ItemActions } from '@/components/item-actions'

function ExerciseRow({ exercise }: { exercise: Exercise }) {
  const client = useQueryClient()
  const [name, setName] = useState<string | null>(null) // `null`: não está renomeando
  const change = useMutation({
    networkMode: 'always',
    mutationFn: (changes: { name?: string; archived?: boolean }) => api.updateExercise(exercise.id, changes),
    onSuccess: async (saved, changes) => {
      if (changes.name) renameExercise(saved.id, saved.name)
      applyExercise(saved)
      setName(null)
      for (const queryKey of [
        queryKeys.trainingExercises,
        queryKeys.trainingTemplates,
        queryKeys.trainingHistory,
        queryKeys.trainingStartData,
      ]) {
        void client.invalidateQueries({ queryKey })
      }
      // A cópia do aparelho é o que vale sem o servidor. Sem resposta, a próxima abertura resolve.
      await refreshStartData().catch(() => {})
    },
  })
  const inputId = `rename-${exercise.id}`

  return (
    <li className={`${cardClass} flex flex-col gap-2`}>
      <p className="font-semibold">
        {exercise.name}
        {exercise.archived && <span className="ml-2 text-sm font-normal text-muted-foreground">arquivado</span>}
      </p>
      {name === null ? (
        <ItemActions item={exercise.name}>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghostButtonClass} aria-label={`Renomear ${exercise.name}`} onClick={() => setName(exercise.name)}>
              Renomear
            </button>
            <button
              type="button"
              className={ghostButtonClass}
              aria-label={`${exercise.archived ? 'Reativar' : 'Arquivar'} ${exercise.name}`}
              disabled={change.isPending}
              onClick={() => change.mutate({ archived: !exercise.archived })}
            >
              {exercise.archived ? 'Reativar' : 'Arquivar'}
            </button>
          </div>
        </ItemActions>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const typed = name.trim()
            if (typed === exercise.name) setName(null)
            else if (typed) change.mutate({ name: typed })
          }}
        >
          <label htmlFor={inputId} className="sr-only">
            Novo nome de {exercise.name}
          </label>
          <input
            id={inputId}
            className={fieldClass}
            maxLength={60}
            autoComplete="off"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" className={ghostButtonClass} disabled={!name.trim() || change.isPending}>
              Salvar nome
            </button>
            <button
              type="button"
              className={linkButtonClass}
              onClick={() => {
                setName(null)
                change.reset()
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
      {change.error && (
        <p role="alert" className="text-sm text-negative">
          {change.error.message}
        </p>
      )}
    </li>
  )
}

/** Renomear, arquivar e reativar. Exercício nunca é apagado: o histórico depende dele. */
export function ExerciseManager({ exercises, onClose }: { exercises: Exercise[]; onClose: () => void }) {
  // Os arquivados no fim.
  const sorted = [...exercises].sort((a, b) => Number(a.archived) - Number(b.archived))
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <button type="button" className={`${linkButtonClass} self-start`} onClick={onClose}>
        ← Voltar
      </button>
      <h1 className="text-xl font-semibold">Exercícios</h1>
      <p className="text-sm text-muted-foreground">
        Arquivado não aparece para montar ficha nem para registrar. O histórico continua.
      </p>
      {exercises.length === 0 && <p className="text-sm">Nenhum exercício ainda. Eles nascem nas fichas.</p>}
      <ul className="flex flex-col gap-2">
        {sorted.map((exercise) => (
          <ExerciseRow key={exercise.id} exercise={exercise} />
        ))}
      </ul>
    </div>
  )
}
