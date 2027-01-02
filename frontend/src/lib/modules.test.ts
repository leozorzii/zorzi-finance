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

  it('ignora maiúsculas, como o roteador e as seções', () => {
    expect(idFor('/TREINOS')).toBe('training')
    expect(idFor('/Treinos/Historico')).toBe('training')
    expect(idFor('/TREINOSX')).toBe('finance')
  })

  it('compara por trecho inteiro, não por letras', () => {
    expect(idFor('/treinosx')).toBe('finance')
  })

  it('deixa com Finanças as rotas sem prefixo', () => {
    for (const pathname of ['/', '/metas', '/revisar', '/senha', '/nao-existe']) {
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
      ['Início', []],
      ['Lançamentos', []],
      ['Planejar', ['Metas', 'Compromissos']],
      ['Investir', []],
    ])
    expect(finance.settings?.tabs?.map((tab) => tab.label)).toEqual(['Categorias', 'Contas', 'Senha'])
  })

  it('marca a seção pela página dela ou por qualquer aba', () => {
    expect(section('/')).toBe('Início')
    expect(section('/importar')).toBe('Lançamentos')
    expect(section('/revisar')).toBe('Início')
    expect(section('/analise')).toBe('Início')
    expect(section('/compromissos')).toBe('Planejar')
    expect(section('/senha')).toBe('Ajustes')
    // O roteador aceita a barra no fim e maiúsculas.
    expect(section('/Categorias/')).toBe('Ajustes')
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
