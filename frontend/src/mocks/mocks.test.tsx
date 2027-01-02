// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { healthModule } from './health/module'

// Um caso por tela: o endereço, o título e o botão que salvaria.
const SCREENS = [[healthModule, '/saude', 'Saúde', 'Salvar peso']] as const

const network = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', network)
  vi.spyOn(Storage.prototype, 'setItem')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe.each(SCREENS)('tela fictícia %#', (module, address, title, save) => {
  const open = (route: string) =>
    renderApp(
      <Suspense fallback={null}>
        <module.Routes />
      </Suspense>,
      route,
    )

  it('avisa que os dados são fictícios e que nada é salvo, sem rede nem armazenamento', async () => {
    const user = userEvent.setup()
    open(address)

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.getByText('Dados fictícios')).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: save })[0])
    expect(screen.getByRole('status')).toHaveTextContent('nada é salvo')
    expect(network).not.toHaveBeenCalled()
    expect(localStorage.setItem).not.toHaveBeenCalled()
  })

  it('tem página não encontrada', () => {
    open(`${address}/nada`)

    expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument()
  })
})
