import { describe, expect, it } from 'vitest'
import { fakeModule } from '@/test/fake-module'
import { MODULES } from '@/components/modules/registry'
import { moduleForPath, sectionForPath } from './modules'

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

describe('seções do menu', () => {
  const [finance] = MODULES
  const section = (pathname: string) => sectionForPath(pathname, finance)?.label

  it('segue a organização aprovada de finanças', () => {
    const sections = finance.sections.map(({ label, tabs }) => [label, tabs?.map((tab) => tab.label) ?? []])

    expect(sections).toEqual([
      ['Visão geral', []],
      ['Transações', ['Lançamentos', 'Importar', 'Faturas']],
      ['Planejar', ['Metas', 'Gastos fixos', 'Parcelas']],
      ['Investir', []],
      ['Ajustes', ['Categorias', 'Regras', 'Contas', 'Senha']],
    ])
  })

  it('marca a seção pela página dela ou por qualquer aba', () => {
    expect(section('/')).toBe('Visão geral')
    expect(section('/importar')).toBe('Transações')
    expect(section('/faturas')).toBe('Transações')
    expect(section('/parcelas')).toBe('Planejar')
    expect(section('/senha')).toBe('Ajustes')
    // O roteador aceita a barra no fim e maiúsculas.
    expect(section('/Regras/')).toBe('Ajustes')
  })

  it('não marca nada num endereço desconhecido', () => {
    expect(section('/saude')).toBeUndefined()
    expect(section('/metas/x')).toBeUndefined()
  })

  it('cabe no rodapé e começa cada seção pela primeira aba', () => {
    for (const { sections } of modules) {
      expect(sections.length).toBeLessThanOrEqual(5)
      for (const { to, tabs } of sections) if (tabs) expect(tabs[0].to).toBe(to)
    }
  })
})
