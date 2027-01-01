// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { financeModule } from '@/components/modules/finance'
import { APP_NAME } from '@/lib/app-identity'
import { fakeModule } from '@/test/fake-module'
import { renderApp } from '@/test/render-app'
import { AppSidebar } from './app-sidebar'

afterEach(cleanup)

const modules = [financeModule, fakeModule()]
const linksIn = (name: string) =>
  within(screen.getByRole('list', { name })).getAllByRole('link').map((link) => link.getAttribute('aria-label'))

describe('AppSidebar', () => {
  it('agrupa as páginas de finanças, com o nome do produto', () => {
    renderApp(<AppSidebar modules={modules} />, '/')

    expect(screen.getByText(APP_NAME)).toBeInTheDocument()
    expect(linksIn('Dia a dia')).toEqual(['Visão geral', 'Transações', 'Importar'])
    expect(linksIn('Planejamento')).toEqual(['Metas', 'Gastos fixos', 'Parcelas', 'Investimentos'])
    expect(linksIn('Ajustes')).toEqual(['Categorias', 'Regras', 'Contas'])
    expect(screen.getByRole('link', { name: 'Visão geral' })).toHaveAttribute('aria-current', 'page')
  })

  it('lista os módulos e troca as páginas ao escolher outro', async () => {
    const user = userEvent.setup()
    renderApp(<AppSidebar modules={modules} />, '/metas')
    const moduleList = () => screen.getByRole('list', { name: 'Módulos' })
    expect(within(moduleList()).getByRole('link', { name: 'Finanças' })).toHaveAttribute('aria-current', 'true')

    await user.click(within(moduleList()).getByRole('link', { name: 'Treinos' }))

    expect(within(moduleList()).getByRole('link', { name: 'Treinos' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: 'Histórico' })).toHaveAttribute('href', '/treinos/historico')
    expect(screen.queryByRole('list', { name: 'Dia a dia' })).not.toBeInTheDocument()
  })

  it('não marca nenhuma página numa rota fora do menu', () => {
    renderApp(<AppSidebar modules={modules} />, '/senha')

    const pages = screen.getByRole('navigation', { name: 'Principal' })
    expect(pages.querySelector('[aria-current="page"]')).toBeNull()
  })

  it('não oferece troca de módulo quando só há um', () => {
    renderApp(<AppSidebar modules={[financeModule]} />, '/')

    expect(screen.queryByRole('list', { name: 'Módulos' })).not.toBeInTheDocument()
  })
})
