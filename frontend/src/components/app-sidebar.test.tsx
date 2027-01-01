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
  it('mostra as seções de finanças abaixo do módulo, com o nome do produto', () => {
    renderApp(<AppSidebar modules={modules} />, '/')

    expect(screen.getByText(APP_NAME)).toBeInTheDocument()
    expect(linksIn('Finanças')).toEqual(['Visão geral', 'Transações', 'Planejar', 'Investir', 'Ajustes'])
    expect(screen.getByRole('link', { name: 'Visão geral' })).toHaveAttribute('aria-current', 'page')
  })

  it('mantém a seção marcada numa aba dela', () => {
    renderApp(<AppSidebar modules={modules} />, '/parcelas')

    expect(screen.getByRole('link', { name: 'Planejar' })).toHaveAttribute('aria-current', 'true')
  })

  it('lista os módulos e troca as páginas ao escolher outro', async () => {
    const user = userEvent.setup()
    renderApp(<AppSidebar modules={modules} />, '/metas')
    const moduleList = () => screen.getByRole('list', { name: 'Módulos' })
    expect(within(moduleList()).getByRole('link', { name: 'Finanças' })).toHaveAttribute('aria-current', 'true')

    await user.click(within(moduleList()).getByRole('link', { name: 'Treinos' }))

    expect(within(moduleList()).getByRole('link', { name: 'Treinos' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: 'Histórico' })).toHaveAttribute('href', '/treinos/historico')
    expect(screen.queryByRole('list', { name: 'Finanças' })).not.toBeInTheDocument()
  })

  it('não marca nenhuma seção num endereço desconhecido', () => {
    renderApp(<AppSidebar modules={modules} />, '/nao-existe')

    const pages = screen.getByRole('navigation', { name: 'Principal' })
    expect(pages.querySelector('[aria-current]')).toBeNull()
  })

  it('não oferece troca de módulo quando só há um', () => {
    renderApp(<AppSidebar modules={[financeModule]} />, '/')

    expect(screen.queryByRole('list', { name: 'Módulos' })).not.toBeInTheDocument()
  })
})
