import { useContext, useState } from 'react'
import { AuthContext } from '@/components/auth/auth-context'
import { ConfirmButton } from '@/components/confirm-button'
import { ghostButtonClass, primaryButtonClass } from '@/components/field'
import { useServerReachable } from '@/hooks/use-training'
import * as queue from '@/lib/training-queue'
import * as store from '@/lib/training-store'
import type { DraftRecord } from '@/lib/training-store'
import { formatDay, formatWeight } from '@/lib/workout-values'
import { cardClass } from './styles'

interface Summary {
  exercise: string
  sets: { reps: number; weight_kg: string | null }[]
}

function Version({ title, rows, duration }: { title: string; rows: Summary[]; duration: number | null }) {
  return (
    <div className="rounded-2xl bg-muted p-3 text-sm">
      <h3 className="font-semibold">{title}</h3>
      {duration !== null && <p>{duration} min</p>}
      {rows.map((row) => (
        <p key={row.exercise}>
          {row.exercise}: {row.sets.map((s) => `${s.reps} × ${formatWeight(s.weight_kg)}`).join(', ')}
        </p>
      ))}
    </div>
  )
}

function Blocked({ record, onOpen }: { record: DraftRecord; onOpen: (id: string) => void }) {
  const { workout, block } = record
  const name = `${workout.title}, ${formatDay(workout.day)}`
  if (!block) return null
  const server = block.kind === 'conflict' ? queue.fromServer(block.current, workout) : null
  const rows = (w: store.LocalWorkout) =>
    w.exercises.filter((e) => e.sets.length).map((e) => ({ exercise: e.name, sets: e.sets }))
  return (
    <section className={`${cardClass} flex flex-col gap-3`} aria-label={`Treino parado: ${name}`}>
      {server ? (
        <>
          <p role="alert" className="text-sm font-medium">
            {name} mudou em outro aparelho.
          </p>
          <Version title="Neste aparelho" rows={rows(workout)} duration={workout.duration_minutes} />
          <Version title="No servidor" rows={rows(server)} duration={server.duration_minutes} />
          <button type="button" className={primaryButtonClass} onClick={() => void queue.keepMine(workout.id)}>
            Manter a deste aparelho
          </button>
          <button type="button" className={ghostButtonClass} onClick={() => queue.takeServer(workout.id)}>
            Usar a do servidor
          </button>
        </>
      ) : block.kind === 'gone' ? (
        <>
          <p role="alert" className="text-sm font-medium">
            {name} foi excluído no servidor.
          </p>
          <button type="button" className={primaryButtonClass} onClick={() => void queue.saveAsNew(workout.id)}>
            Salvar como treino novo
          </button>
          <ConfirmButton
            label="Descartar"
            question="Apagar o que está neste aparelho?"
            confirmLabel="Sim, descartar"
            onConfirm={() => store.removeDraft(workout.id)}
          />
        </>
      ) : block.kind === 'rejected' ? (
        <>
          <p role="alert" className="text-sm font-medium">
            {name} não foi aceito: {block.message}
          </p>
          <button type="button" className={primaryButtonClass} onClick={() => onOpen(workout.id)}>
            Corrigir
          </button>
          <ConfirmButton
            label="Descartar"
            question="Apagar o que está neste aparelho?"
            confirmLabel="Sim, descartar"
            onConfirm={() => store.removeDraft(workout.id)}
          />
        </>
      ) : null}
    </section>
  )
}

/** Avisos de cima da tela: sem servidor, não enviado, parado à espera de uma decisão. */
export function SyncStatus({ drafts, onOpen }: { drafts: DraftRecord[]; onOpen: (id: string) => void }) {
  const offline = useContext(AuthContext)?.offline ?? false
  const reachable = useServerReachable()
  const [seenBroken, setSeenBroken] = useState(false)
  const pending = drafts.filter((d) => store.isPending(d) && !d.block)
  return (
    <>
      {(offline || (!reachable && pending.length > 0)) && (
        <p role="status" className="rounded-2xl border border-warning/50 bg-card p-3 text-sm">
          Sem o servidor. Salvando no aparelho.
        </p>
      )}
      {pending.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3 py-1 text-sm">
          <span>{pending.length === 1 ? '1 treino não enviado' : `${pending.length} treinos não enviados`}</span>
          <button type="button" className="min-h-11 cursor-pointer font-medium underline" onClick={() => void queue.flush()}>
            Enviar agora
          </button>
        </div>
      )}
      {!seenBroken && store.hasBroken() && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning/50 bg-card px-3 py-1 text-sm">
          <span>Um registro neste aparelho não pôde ser lido e foi guardado à parte.</span>
          <button type="button" className="min-h-11 cursor-pointer font-medium underline" onClick={() => setSeenBroken(true)}>
            Entendi
          </button>
        </div>
      )}
      {drafts.map((record) => (
        <Blocked key={record.workout.id} record={record} onOpen={onOpen} />
      ))}
    </>
  )
}
