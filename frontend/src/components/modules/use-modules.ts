import { useMemo } from 'react'
import { useAuth } from '@/components/auth/auth-context'
import type { AppModule, NavSection } from '@/lib/modules'
import { MOCK_MODULES, TRAINING_SECTIONS } from '@/mocks/registry'
import { MODULES } from './registry'
import { trainingModule } from './training'

/** O usuário que `python -m app.demo` cria. */
const DEMO_USER = 'demo'

/** Os módulos que esta pessoa vê. Os fictícios, e as seções fictícias de Treinos, só o usuário da demo. */
export function modulesFor(
  username: string,
  mocks: AppModule[] = MOCK_MODULES,
  training: NavSection[] = TRAINING_SECTIONS,
): AppModule[] {
  if (username !== DEMO_USER || mocks.length === 0) return MODULES
  const real = MODULES.map((module) =>
    module === trainingModule ? { ...module, sections: [...module.sections, ...training] } : module,
  )
  return [...real, ...mocks]
}

export function useModules(): AppModule[] {
  const { username } = useAuth()
  // A lista precisa ser a mesma entre um desenho e outro: as telas comparam módulos por identidade.
  return useMemo(() => modulesFor(username), [username])
}

/** As duas travas, para os blocos fictícios dentro de uma tela de verdade. */
export function useDemoMocks(): boolean {
  const { username } = useAuth()
  return import.meta.env.VITE_DEMO_MOCKS === '1' && username === DEMO_USER
}
