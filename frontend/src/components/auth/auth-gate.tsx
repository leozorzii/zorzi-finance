import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { Link, useLocation } from 'react-router'
import { primaryButtonClass, StateMessage } from '@/components/field'
import {
  ApiError,
  endSession,
  onSessionLost,
  request,
  REQUEST_TIMEOUT_MS,
  SessionEndedError,
  sendJson,
  sessionEpoch,
  startSessionEpoch,
} from '@/lib/api'
import { onAnswer } from '@/lib/training-queue'
import { clearAll as clearTraining, forgetMemory } from '@/lib/training-store'
import { isUnder } from '@/lib/modules'
import { AuthContext } from './auth-context'
import { LoginScreen } from './login-screen'

interface User {
  username: string
}

type State =
  | { status: 'checking' }
  | { status: 'unreachable'; message: string }
  | { status: 'anonymous' }
  // `hiddenBecause`: não deu para conferir a sessão; o app segue montado, mas escondido.
  | { status: 'authenticated'; username: string; hiddenBecause?: string }

// Gravada ao sair: o evento `storage` avisa as outras abas.
const LOGOUT_KEY = 'zf-logout'
// `/auth/me` não renova a sessão, então perguntar de tempos em tempos não a mantém viva.
const CHECK_EVERY_MS = 60_000

function Unreachable({
  message,
  onRetry,
  buttonRef,
  disabled,
  trainingLink,
}: {
  trainingLink?: boolean
  message: string
  onRetry: () => void
  buttonRef?: Ref<HTMLButtonElement>
  disabled?: boolean
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4 p-6">
      <StateMessage tone="error">{message}</StateMessage>
      <button ref={buttonRef} type="button" className={primaryButtonClass} disabled={disabled} onClick={onRetry}>
        Tentar de novo
      </button>
      {trainingLink && (
        <Link to="/treinos" className="text-center text-sm font-medium underline">
          Registrar treino sem o servidor
        </Link>
      )}
    </div>
  )
}

/**
 * Sem sessão, só a tela de login existe: o app não é montado. O estado fica aqui, e não no cache
 * do TanStack Query, porque é esse cache (com os dados financeiros) que precisa ser apagado.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<State>({ status: 'checking' })
  const [changingPassword, setChangingPassword] = useState(false)
  const changing = useRef(false)
  const content = useRef<HTMLDivElement>(null)
  const retry = useRef<HTMLButtonElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const { pathname } = useLocation()
  const offline = state.status === 'authenticated' && state.hiddenBecause !== undefined
  // Só os treinos continuam à vista sem o servidor: o que eles mostram já está no aparelho.
  // Calculado no desenho, e não num efeito, para finanças não piscarem ao navegar.
  const hidden = offline && !isUnder(pathname, '/treinos')

  const forget = useCallback(() => {
    void queryClient.cancelQueries()
    queryClient.clear()
  }, [queryClient])

  const leave = useCallback(() => {
    endSession()
    forget()
    setState({ status: 'anonymous' })
  }, [forget])

  /** Tira os dados da vista sem desmontar, para não perder um formulário pela metade. */
  const hide = useCallback((message: string) => {
    const focused = document.activeElement
    if (focused instanceof HTMLElement && content.current?.contains(focused)) lastFocus.current = focused
    setState((current) => {
      if (current.status === 'anonymous') return current
      if (current.status === 'authenticated') return { ...current, hiddenBecause: message }
      return { status: 'unreachable', message }
    })
  }, [])

  const check = useCallback(() => {
    // No meio da troca de senha o cookie muda: um 401 aqui seria alarme falso.
    if (changing.current) return
    const startedIn = sessionEpoch()
    request<User>('/auth/me', { timeoutMs: REQUEST_TIMEOUT_MS }).then(
      (user) => {
        if (startedIn !== sessionEpoch()) return
        setState((current) =>
          current.status === 'authenticated' && current.username === user.username && !current.hiddenBecause
            ? current
            : { status: 'authenticated', username: user.username },
        )
      },
      (error: Error) => {
        // 401 já foi tratado por `onSessionLost`. Outra falha não diz nada sobre a sessão.
        if (startedIn !== sessionEpoch() || (error instanceof ApiError && error.status === 401)) return
        // Sem conseguir confirmar a sessão, os dados não ficam na tela. Só um 401 apaga o cache.
        hide(error.message)
      },
    )
  }, [hide])

  useEffect(() => {
    const unsubscribe = onSessionLost(leave)
    check()
    return unsubscribe
  }, [check, leave])

  // Sem o servidor, uma resposta a um envio de treino é o sinal de que ele voltou.
  useEffect(() => (offline ? onAnswer(check) : undefined), [offline, check])

  // A sessão pode expirar, ser encerrada no terminal ou em outra aba com esta parada.
  const watching = state.status === 'authenticated' || state.status === 'unreachable'
  useEffect(() => {
    if (!watching) return
    const onReturn = () => {
      if (document.visibilityState === 'visible') check()
    }
    // No meio da troca de senha não dá para perguntar ao servidor: esconde já e confere no fim.
    const onOffline = () => {
      if (changing.current) hide('Sem conexão. Os dados voltam quando der para conferir a sessão.')
      else check()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_KEY && event.newValue) {
        forgetMemory() // a outra aba apagou o armazenamento; falta o que esta tinha na memória
        leave()
      }
    }
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    window.addEventListener('focus', onReturn)
    window.addEventListener('online', check)
    window.addEventListener('offline', onOffline)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [watching, check, hide, leave])

  // Ao esconder, o foco vai para "Tentar de novo"; ao mostrar, volta para onde estava.
  useLayoutEffect(() => {
    if (hidden) retry.current?.focus()
    else {
      lastFocus.current?.focus()
      lastFocus.current = null
    }
  }, [hidden, changingPassword])

  if (state.status === 'checking') {
    return (
      <div className="mx-auto max-w-sm p-6">
        <StateMessage>Conferindo a sessão…</StateMessage>
      </div>
    )
  }
  if (state.status === 'unreachable') return <Unreachable message={state.message} onRetry={check} />
  if (state.status === 'anonymous') {
    return (
      <LoginScreen
        onLogin={async (username, password, trustedDevice) => {
          const user = await sendJson<User>('POST', '/auth/login', {
            username,
            password,
            trusted_device: trustedDevice,
          })
          startSessionEpoch()
          forget()
          setState({ status: 'authenticated', username: user.username })
        }}
      />
    )
  }

  const signOut = async (path: '/auth/logout' | '/auth/logout-all') => {
    await request(path, { method: 'POST' })
    // Só depois de o logout dar certo: um 401 ou uma falha não apagam rascunho nenhum.
    clearTraining()
    localStorage.setItem(LOGOUT_KEY, String(Date.now()))
    leave()
  }

  return (
    <AuthContext.Provider
      value={{
        username: state.username,
        offline,
        changingPassword,
        logout: () => signOut('/auth/logout'),
        logoutEverywhere: () => signOut('/auth/logout-all'),
        changePassword: async (currentPassword, newPassword) => {
          // A troca derruba a sessão antiga: o 401 de pedidos que já estavam no ar não conta.
          startSessionEpoch()
          setChangingPassword(true)
          changing.current = true
          let sessionOver = false
          try {
            await sendJson('POST', '/auth/password', {
              current_password: currentPassword,
              new_password: newPassword,
            })
          } catch (error) {
            sessionOver =
              error instanceof SessionEndedError || (error instanceof ApiError && error.status === 401)
            // A sessão acabou enquanto a troca rodava, e a troca abriu outra: encerra essa também.
            if (error instanceof SessionEndedError) {
              void request('/auth/logout', { method: 'POST' }).catch(() => {})
            }
            throw error
          } finally {
            startSessionEpoch()
            setChangingPassword(false)
            changing.current = false
            // Recupera a conferência pulada durante a troca. Com a sessão encerrada, não: o
            // `/auth/me` poderia responder antes do logout acima e reabrir o app.
            if (!sessionOver) check()
          }
        },
      }}
    >
      {hidden && (
        <Unreachable
          message={state.hiddenBecause!}
          onRetry={check}
          buttonRef={retry}
          trainingLink
          disabled={changingPassword}
        />
      )}
      {/* O mesmo `div` sempre: criar um só para esconder remontaria o app. */}
      <div ref={content} hidden={hidden} inert={hidden}>
        {children}
      </div>
    </AuthContext.Provider>
  )
}
