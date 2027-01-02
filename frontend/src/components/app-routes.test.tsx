// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppNav } from '@/components/app-nav'
import { financeModule } from '@/components/modules/finance'
import { fakeModule } from '@/test/fake-module'
import { renderApp } from '@/test/render-app'
import { AppRoutes } from './app-routes'

const broken = vi.hoisted(() => ({ value: true }))

vi.mock('@/pages/goals-page', () => ({
  GoalsPage: () => {
    if (broken.value) throw new Error('quebrou de propósito')
    return <h1>Metas</h1>
  },
}))
vi.mock('@/pages/commitments-page', () => ({ CommitmentsPage: () => <h1>Compromissos</h1> }))

const reload = vi.fn(() => {
  broken.value = false
})

function renderAt(route: string) {
  return renderApp(
    <>
      <AppNav />
      <AppRoutes reload={reload} />
    </>,
    route,
  )
}

beforeEach(() => {
  broken.value = true
  // O React relata no console todo erro de renderização, mesmo o que foi tratado.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  reload.mockClear()
  vi.restoreAllMocks()
})

describe('AppRoutes', () => {
  it('carrega a página sob demanda', async () => {
    renderAt('/compromissos')

    expect(screen.getByRole('status')).toHaveTextContent('Carregando')
    expect(await screen.findByRole('heading', { name: 'Compromissos' })).toBeInTheDocument()
  })

  it('mostra o erro de uma página sem derrubar a navegação', async () => {
    const user = userEvent.setup()
    renderAt('/metas')

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível mostrar esta página')
    await user.click(screen.getByRole('link', { name: 'Compromissos' }))

    expect(await screen.findByRole('heading', { name: 'Compromissos' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('tenta de novo recarregando o app', async () => {
    const user = userEvent.setup()
    renderAt('/metas')

    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }))

    expect(reload).toHaveBeenCalledOnce()
  })
})

describe('AppRoutes por módulo', () => {
  function Broken(): never {
    throw new Error('módulo quebrado de propósito')
  }

  function renderModules(route: string, training = fakeModule()) {
    const modules = [financeModule, training]
    return renderApp(
      <>
        <AppNav modules={modules} />
        <AppRoutes modules={modules} reload={reload} />
      </>,
      route,
    )
  }

  it('mostra as abas da seção e marca a página atual', async () => {
    renderModules('/parcelas')

    // O endereço antigo leva a Compromissos, já nas parcelas.
    expect(await screen.findByRole('heading', { name: 'Compromissos' })).toBeInTheDocument()
    const tabs = screen.getByRole('navigation', { name: 'Páginas de Planejar' })
    expect(tabs).toHaveTextContent('MetasCompromissos')
    expect(screen.getByRole('link', { name: 'Compromissos' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: 'Compromissos' })).toBeInTheDocument()
  })

  it('avisa num endereço que não existe, com o caminho de volta', () => {
    renderModules('/saude')

    expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir para Início' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('navigation', { name: /^Páginas de/ })).not.toBeInTheDocument()
  })

  it('abre as telas do módulo do endereço', async () => {
    renderModules('/treinos/historico')

    expect(await screen.findByRole('heading', { name: 'Histórico de treinos' })).toBeInTheDocument()
  })

  it('isola o erro de um módulo: a navegação continua', async () => {
    renderModules('/treinos', fakeModule(Broken))

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível mostrar esta página')
    expect(screen.getByRole('link', { name: 'Histórico' })).toBeInTheDocument()
  })
})
