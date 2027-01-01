import { useState } from 'react'
import { ghostButtonClass } from '@/components/field'
import { flush, unsentCount } from '@/lib/training-queue'
import { useAuth } from './auth-context'

/** Encerra as sessões de todos os aparelhos, com confirmação; por exemplo, de um celular perdido. */
export function SignOutEverywhere() {
  const { logoutEverywhere, changingPassword } = useAuth()
  // `null`: ainda não pediu. Número: pediu, e há tantos treinos que este aparelho não enviou.
  const [unsent, setUnsent] = useState<number | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ask = async () => {
    setError(null)
    setPending(true)
    if (unsentCount() > 0) await flush() // tenta enviar antes; cada pedido desiste em 8 s
    setPending(false)
    setUnsent(unsentCount())
  }
  const confirm = () => {
    setPending(true)
    void logoutEverywhere().catch((failure: Error) => {
      setError(failure.message)
      setPending(false)
    })
  }

  return (
    <section aria-labelledby="sessions-title" className="flex flex-col gap-3 rounded-[28px] border border-border bg-card p-6">
      <h2 id="sessions-title" className="text-lg font-semibold">
        Sessões
      </h2>
      <p className="text-sm text-muted-foreground">
        Perdeu um aparelho ou entrou num computador que não é seu? Encerre todas as sessões, inclusive esta.
      </p>
      {unsent === null ? (
        <button type="button" className={ghostButtonClass} disabled={pending || changingPassword} onClick={() => void ask()}>
          Sair de todos os aparelhos
        </button>
      ) : (
        <div role="group" aria-label="Confirmar a saída de todos os aparelhos" className="flex flex-col gap-2">
          <p role="alert" className="text-sm">
            Será preciso entrar de novo em cada aparelho.
            {unsent === 1 && ' Há 1 treino não enviado neste aparelho. Sair apaga.'}
            {unsent > 1 && ` Há ${unsent} treinos não enviados neste aparelho. Sair apaga.`}
          </p>
          <button type="button" className={ghostButtonClass} disabled={pending || changingPassword} onClick={confirm}>
            Sair de todos
          </button>
          <button type="button" autoFocus className={ghostButtonClass} disabled={pending} onClick={() => setUnsent(null)}>
            Cancelar
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
    </section>
  )
}
