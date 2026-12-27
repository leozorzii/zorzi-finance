import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { primaryButtonClass, StateMessage } from '@/components/field'
import { ApiError, onSessionLost, request, sendJson, sessionEpoch, startSessionEpoch } from '@/lib/api'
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

/**
 * Sem sessão, só a tela de login existe: o app não é montado. O estado fica aqui, e não no cache
 * do TanStack Query, porque é esse cache (com os dados financeiros) que precisa ser apagado.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<State>({ status: 'checking' })

  const forget = useCallback(() => {
    void queryClient.cancelQueries()
    queryClient.clear()
  }, [queryClient])

  const leave = useCallback(() => {
    startSessionEpoch()
    forget()
    setState({ status: 'anonymous' })
  }, [forget])

  const check = useCallback(() => {
    const startedIn = sessionEpoch()
    request<User>('/auth/me').then(
      (user) => {
        if (startedIn === sessionEpoch()) setState({ status: 'authenticated', username: user.username })
      },
      (error: Error) => {
        // 401 já foi tratado por `onSessionLost`. Outra falha não diz nada sobre a sessão.
        if (startedIn !== sessionEpoch() || (error instanceof ApiError && error.status === 401)) return
        setState((current) =>
          current.status === 'authenticated' ? current : { status: 'unreachable', message: error.message },
        )
      },
    )
  }, [])

  useEffect(() => {
    const unsubscribe = onSessionLost(leave)
    check()
    return unsubscribe
  }, [check, leave])

  // A sessão pode ter expirado (ou sido encerrada no terminal) enquanto a aba estava parada.
  const authenticated = state.status === 'authenticated'
  useEffect(() => {
    if (!authenticated) return
    const onReturn = () => {
      if (document.visibilityState === 'visible') check()
    }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [authenticated, check])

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
        logout: async () => {
          await request('/auth/logout', { method: 'POST' })
          leave()
        },
        changePassword: async (currentPassword, newPassword) => {
          // A troca derruba a sessão antiga: o 401 de pedidos que já estavam no ar não conta.
          startSessionEpoch()
          try {
            await sendJson('POST', '/auth/password', {
              current_password: currentPassword,
              new_password: newPassword,
            })
          } finally {
            startSessionEpoch()
          }
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
