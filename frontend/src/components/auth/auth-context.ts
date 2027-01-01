import { createContext, useContext } from 'react'

export interface Auth {
  username: string
  /** Sair no meio de uma troca de senha deixaria a sessão nova aberta. */
  changingPassword: boolean
  /** A sessão não pôde ser conferida: o servidor não respondeu. */
  offline: boolean
  logout: () => Promise<void>
  /** Encerra todas as sessões, inclusive a deste aparelho e as de confiança. */
  logoutEverywhere: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
}

export const AuthContext = createContext<Auth | null>(null)

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth precisa estar dentro de <AuthGate>')
  return auth
}
