// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type Auth } from '@/components/auth/auth-context'
import { fakeModule } from '@/test/fake-module'
import { MODULES } from './registry'
import { modulesFor, useDemoMocks } from './use-modules'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const signedIn = (username: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <AuthContext.Provider value={{ username } as Auth}>{children}</AuthContext.Provider>
  }

const demoMocks = (username: string) => renderHook(useDemoMocks, { wrapper: signedIn(username) }).result.current

describe('módulos fictícios', () => {
  const mock = fakeModule()

  it('aparecem só para o usuário demo', () => {
    expect(modulesFor('demo', [mock]).map((module) => module.id)).toEqual([...MODULES, mock].map((module) => module.id))
    expect(modulesFor('leo', [mock])).toBe(MODULES)
    expect(modulesFor('Demo ', [mock])).toBe(MODULES)
  })

  it('a demo ganha a seção Progresso em Treinos, que fora dela não existe', () => {
    const sections = (username: string) =>
      modulesFor(username, [mock], [{ to: '/treinos/progresso', label: 'Progresso', short: 'Progresso', icon: mock.icon }])
        .find((module) => module.id === 'training')!
        .sections.map((section) => section.label)

    expect(sections('demo')).toEqual(['Hoje', 'Histórico', 'Fichas', 'Semana', 'Progresso'])
    expect(sections('leo')).toEqual(['Hoje', 'Histórico', 'Fichas', 'Semana'])
  })

  it('precisam das duas travas', () => {
    expect(demoMocks('demo')).toBe(false)

    vi.stubEnv('VITE_DEMO_MOCKS', '1')
    expect(demoMocks('demo')).toBe(true)
    expect(demoMocks('leo')).toBe(false)
  })
})
