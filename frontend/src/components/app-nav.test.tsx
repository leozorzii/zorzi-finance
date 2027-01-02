// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { financeModule } from '@/components/modules/finance'
import { fakeModule } from '@/test/fake-module'
import { renderApp } from '@/test/render-app'
import { AppNav } from './app-nav'

afterEach(cleanup)

const links = () => screen.getAllByRole('link').map((link) => link.getAttribute('aria-label'))

describe('AppNav', () => {
  it('mostra as quatro seções de finanças; os ajustes ficam na engrenagem', () => {
    renderApp(<AppNav />)

    expect(links()).toEqual(['Início', 'Lançamentos', 'Planejar', 'Investir'])
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('mantém a seção marcada numa página dela sem aba', () => {
    renderApp(<AppNav />, '/importar')

    expect(screen.getByRole('link', { name: 'Lançamentos' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current')
  })
})

describe('AppNav por módulo', () => {
  const modules = [financeModule, fakeModule()]
  it('mostra só as páginas do módulo ativo', () => {
    renderApp(<AppNav modules={modules} />, '/treinos/historico')

    expect(links()).toEqual(['Hoje', 'Histórico'])
    expect(screen.getByRole('link', { name: 'Histórico' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Hoje' })).not.toHaveAttribute('aria-current')
  })

  it('mantém as páginas de finanças nas rotas de sempre', () => {
    renderApp(<AppNav modules={modules} />, '/metas')

    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Lançamentos' })).toHaveAttribute('href', '/transacoes')
    expect(screen.queryByRole('link', { name: 'Histórico' })).not.toBeInTheDocument()
  })
})
