import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { primaryButtonClass, StateMessage } from '@/components/field'
import {
  ApiError,
  endSession,
  onSessionLost,
  request,
  SessionEndedError,
  sendJson,
  sessionEpoch,
  startSessionEpoch,
} from '@/lib/api'
import { AuthContext } from './auth-context'
import { LoginScreen } from './login-screen'

interface User {
  username: string
}

type State =
  | { status: 'checking' }
  | { status: 'unreachable'; message: string }
  | { status: 'anonymous' }
  | { status: 'authenticated'; username: string }

// Gravada ao sair: o evento `storage` avisa as outras abas.
const LOGOUT_KEY = 'zf-logout'
// `/auth/me` não renova a sessão, então perguntar de tempos em tempos não a mantém viva.
const CHECK_EVERY_MS = 60_000

/**
 * Sem sessão, só a tela de login existe: o app não é montado. O estado fica aqui, e não no cache
 * do TanStack Query, porque é esse cache (com os dados financeiros) que precisa ser apagado.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<State>({ status: 'checking' })
  const [changingPassword, setChangingPassword] = useState(false)
  const changing = useRef(false)

  const forget = useCallback(() => {
    void queryClient.cancelQueries()
    queryClient.clear()
  }, [queryClient])

  const leave = useCallback(() => {
    endSession()
    forget()
    setState({ status: 'anonymous' })
  }, [forget])

  const check = useCallback(() => {
    // No meio da troca de senha o cookie muda: um 401 aqui seria alarme falso.
    if (changing.current) return
    const startedIn = sessionEpoch()
    request<User>('/auth/me').then(
      (user) => {
        if (startedIn !== sessionEpoch()) return
        setState((current) =>
          current.status === 'authenticated' && current.username === user.username
            ? current
            : { status: 'authenticated', username: user.username },
        )
      },
      (error: Error) => {
        // 401 já foi tratado por `onSessionLost`. Outra falha não diz nada sobre a sessão.
        if (startedIn !== sessionEpoch() || (error instanceof ApiError && error.status === 401)) return
        // Sem conseguir confirmar a sessão, os dados não ficam na tela.
        forget()
        setState({ status: 'unreachable', message: error.message })
      },
    )
  }, [forget])

  useEffect(() => {
    const unsubscribe = onSessionLost(leave)
    check()
    return unsubscribe
  }, [check, leave])

  // A sessão pode expirar, ser encerrada no terminal ou em outra aba com esta parada.
  const watching = state.status === 'authenticated' || state.status === 'unreachable'
  useEffect(() => {
    if (!watching) return
    const onReturn = () => {
      if (document.visibilityState === 'visible') check()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_KEY && event.newValue) leave()
    }
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    window.addEventListener('focus', onReturn)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [watching, check, leave])

  if (state.status === 'checking') {
    return (
      <div className="mx-auto max-w-sm p-6">
        <StateMessage>Conferindo a sessão…</StateMessage>
      </div>
    )
  }
  if (state.status === 'unreachable') {
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-4 p-6">
        <StateMessage tone="error">{state.message}</StateMessage>
        <button type="button" className={primaryButtonClass} onClick={check}>
          Tentar de novo
        </button>
      </div>
    )
  }
  if (state.status === 'anonymous') {
    return (
      <LoginScreen
        onLogin={async (username, password) => {
          const user = await sendJson<User>('POST', '/auth/login', { username, password })
          startSessionEpoch()
          forget()
          setState({ status: 'authenticated', username: user.username })
        }}
      />
    )
  }

  return (
    <AuthContext.Provider
      value={{
        username: state.username,
        changingPassword,
        logout: async () => {
          await request('/auth/logout', { method: 'POST' })
          localStorage.setItem(LOGOUT_KEY, String(Date.now()))
          leave()
        },
        changePassword: async (currentPassword, newPassword) => {
          // A troca derruba a sessão antiga: o 401 de pedidos que já estavam no ar não conta.
          startSessionEpoch()
          setChangingPassword(true)
          changing.current = true
          try {
            await sendJson('POST', '/auth/password', {
              current_password: currentPassword,
              new_password: newPassword,
            })
          } catch (error) {
            // A sessão acabou enquanto a troca rodava, e a troca abriu outra: encerra essa também.
            if (error instanceof SessionEndedError) {
              void request('/auth/logout', { method: 'POST' }).catch(() => {})
            }
            throw error
          } finally {
            startSessionEpoch()
            setChangingPassword(false)
            changing.current = false
          }
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
