import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '@/components/auth/auth-context'
import { SignOutEverywhere } from '@/components/auth/sign-out-everywhere'
import { controlClass, Field, primaryButtonClass } from '@/components/field'

const EMPTY = { current: '', next: '', again: '' }

const FIELDS = [
  { key: 'current', label: 'Senha atual', autoComplete: 'current-password' },
  { key: 'next', label: 'Senha nova', autoComplete: 'new-password' },
  { key: 'again', label: 'Repita a senha nova', autoComplete: 'new-password' },
] as const

export function PasswordPage() {
  const { username, changePassword } = useAuth()
  const [values, setValues] = useState(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, setPending] = useState(false)
  const id = useId()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setDone(false)
    setError(null)
    if (values.next !== values.again) {
      setError('As senhas novas não são iguais.')
      return
    }
    setPending(true)
    try {
      await changePassword(values.current, values.next)
      setValues(EMPTY)
      setDone(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível trocar a senha.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Trocar senha</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A senha nova precisa ter de 15 a 128 caracteres. Trocar encerra as sessões nos outros aparelhos.
        </p>
      </div>
      <form
        aria-label="Trocar senha"
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-6"
      >
        {/* Para o gerenciador de senhas saber de qual usuário é a senha nova. */}
        <input type="text" autoComplete="username" value={username} readOnly hidden />
        {FIELDS.map(({ key, label, autoComplete }) => (
          <Field key={key} label={label} htmlFor={`${id}-${key}`}>
            <input
              id={`${id}-${key}`}
              type="password"
              className={controlClass}
              value={values[key]}
              onChange={(event) => setValues({ ...values, [key]: event.target.value })}
              autoComplete={autoComplete}
              required
            />
          </Field>
        ))}
        {error && (
          <p role="alert" className="text-sm text-negative">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="text-sm">
            Senha trocada. As outras sessões foram encerradas.
          </p>
        )}
        <button type="submit" className={primaryButtonClass} disabled={pending}>
          {pending ? 'Trocando…' : 'Trocar senha'}
        </button>
      </form>
      <SignOutEverywhere />
    </div>
  )
}
