import { describe, expect, it } from 'vitest'
import { fakeModule } from '@/test/fake-module'
import { MODULES } from '@/components/modules/registry'
import { moduleForPath } from './modules'

const modules = [...MODULES, fakeModule()]
const idFor = (pathname: string) => moduleForPath(pathname, modules).id

describe('moduleForPath', () => {
  it('escolhe o módulo pelo começo do endereço', () => {
    expect(idFor('/treinos')).toBe('training')
    expect(idFor('/treinos/historico')).toBe('training')
  })

  it('compara por trecho inteiro, não por letras', () => {
    expect(idFor('/treinosx')).toBe('finance')
  })

  it('deixa com Finanças as rotas sem prefixo', () => {
    for (const pathname of ['/', '/metas', '/faturas', '/senha', '/nao-existe']) {
      expect(idFor(pathname)).toBe('finance')
    }
  })

  it('só mostra módulos que têm telas', () => {
    expect(MODULES.map((module) => module.id)).toEqual(['finance', 'training'])
  })
})
