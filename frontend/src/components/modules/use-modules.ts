import { useAuth } from '@/components/auth/auth-context'
import type { AppModule } from '@/lib/modules'
import { MOCK_MODULES } from '@/mocks/registry'
import { MODULES } from './registry'

/** O usuário que `python -m app.demo` cria. */
const DEMO_USER = 'demo'

/** Os módulos que esta pessoa vê. Os fictícios, só o usuário da demo. */
export function modulesFor(username: string, mocks: AppModule[] = MOCK_MODULES): AppModule[] {
  return username === DEMO_USER && mocks.length > 0 ? [...MODULES, ...mocks] : MODULES
}

export function useModules(): AppModule[] {
  return modulesFor(useAuth().username)
}

/** As duas travas, para os blocos fictícios dentro de uma tela de verdade. */
export function useDemoMocks(): boolean {
  const { username } = useAuth()
  return import.meta.env.VITE_DEMO_MOCKS === '1' && username === DEMO_USER
}
