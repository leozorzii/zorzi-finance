import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ghostButtonClass, StateMessage } from '@/components/field'
import { ActivityForm } from '@/components/training/activity-form'
import { StrengthRegister } from '@/components/training/strength-register'
import { linkButtonClass } from '@/components/training/styles'
import { SyncStatus } from '@/components/training/sync-status'
import { TodayOverview } from '@/components/training/today-overview'
import { useDrafts, useStartData } from '@/hooks/use-training'
import { todayInSaoPaulo } from '@/lib/workout-values'

/**
 * Hoje e o registro ficam na mesma página (e no mesmo pedaço baixado): o que está aberto vai no
 * endereço (`?treino=` ou `?atividade=`), então o "voltar" do aparelho funciona.
 */
export function TodayPage() {
  const [params, setParams] = useSearchParams()
  const drafts = useDrafts()
  const { data, error, retry } = useStartData()
  const today = todayInSaoPaulo()
  const [picked, setPicked] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const day = picked ?? today
  const workoutId = params.get('treino')
  const activity = params.get('atividade')
  const record = drafts.find((d) => d.workout.id === workoutId && !d.removed)

  const open = (id: string) => {
    setMessage(null)
    setParams({ treino: id })
  }
  const back = (done?: string) => {
    setMessage(done ?? null)
    setParams({}, { replace: done !== undefined })
  }

  if (record || activity) {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-3">
        <button type="button" className={`${linkButtonClass} self-start`} onClick={() => back()}>
          ← Hoje
        </button>
        <SyncStatus drafts={drafts} onOpen={open} />
        {record?.workout.kind === 'strength' ? (
          <StrengthRegister
            record={record}
            data={data}
            onReplaced={(id) => setParams({ treino: id }, { replace: true })}
            onDone={back}
          />
        ) : (
          <ActivityForm
            template={data?.templates.find((t) => t.id === activity) ?? null}
            day={day}
            data={data}
            existing={record?.workout}
            onDone={back}
          />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      {message && (
        <p role="status" className="rounded-2xl border border-border bg-card p-3 text-sm">
          {message}
        </p>
      )}
      <SyncStatus drafts={drafts} onOpen={open} />
      {data ? (
        <TodayOverview
          data={data}
          drafts={drafts}
          today={today}
          day={day}
          onDay={setPicked}
          onOpen={open}
          onActivity={(template) => {
            setMessage(null)
            setParams({ atividade: template?.id ?? 'avulsa' })
          }}
        />
      ) : error ? (
        <>
          <StateMessage tone="error">{error.message}</StateMessage>
          <button type="button" className={ghostButtonClass} onClick={retry}>
            Tentar de novo
          </button>
        </>
      ) : (
        <StateMessage>Carregando…</StateMessage>
      )}
    </div>
  )
}
