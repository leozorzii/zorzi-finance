import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { controlClass, Field, primaryButtonClass } from '@/components/field'
import { ThemeToggle } from '@/components/theme-toggle'
import { APP_NAME } from '@/lib/app-identity'

interface Props {
  onLogin: (username: string, password: string, trustedDevice: boolean) => Promise<void>
}

export function LoginScreen({ onLogin }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  // Sempre nasce desmarcada: a sessão longa é uma escolha de quem entra.
  const [trustedDevice, setTrustedDevice] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const id = useId()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError(null)
    try {
      await onLogin(username, password, trustedDevice)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível entrar.')
      setPending(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex justify-end p-4">
        <ThemeToggle />
      </div>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pb-24">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Entre para ver os seus lançamentos.</p>
        </div>
        <form
          aria-label="Entrar"
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-6"
        >
          <Field label="Usuário" htmlFor={`${id}-user`}>
            <input
              id={`${id}-user`}
              className={controlClass}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </Field>
          <Field label="Senha" htmlFor={`${id}-password`}>
            <input
              id={`${id}-password`}
              type="password"
              className={controlClass}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </Field>
          <div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={trustedDevice}
                onChange={(event) => setTrustedDevice(event.target.checked)}
                aria-describedby={`${id}-trusted-hint`}
              />
              Confiar neste aparelho por 30 dias
            </label>
            <p id={`${id}-trusted-hint`} className="text-xs text-muted-foreground">
              Marque só em um aparelho seu, com bloqueio de tela.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-negative">
              {error}
            </p>
          )}
          <button type="submit" className={primaryButtonClass} disabled={pending}>
            {pending ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <p className="text-xs text-muted-foreground">
          O usuário é criado no terminal, na pasta backend: <code className="break-all">uv run python -m app.auth create-user</code>
        </p>
      </main>
    </div>
  )
}
