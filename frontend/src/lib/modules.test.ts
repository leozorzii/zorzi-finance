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

describe('grupos do menu', () => {
  it('segue o agrupamento aprovado de finanças', () => {
    const groups = MODULES[0].groups.map(({ label, items }) => [label, items.map((item) => item.label)])

    expect(groups).toEqual([
      ['Dia a dia', ['Visão geral', 'Transações', 'Importar']],
      ['Planejamento', ['Metas', 'Gastos fixos', 'Parcelas', 'Investimentos']],
      ['Ajustes', ['Categorias', 'Regras', 'Contas']],
    ])
  })

  it('leva às mesmas páginas que o rodapé do celular, sem repetir nenhuma', () => {
    for (const { main, more, groups } of modules) {
      const grouped = groups.flatMap((group) => group.items.map((item) => item.to))

      expect(grouped.toSorted()).toEqual([...main, ...more].map((item) => item.to).toSorted())
    }
  })
})
