// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render-app'
import { AppNav } from './app-nav'

afterEach(cleanup)

const more = () => screen.getByRole('button', { name: 'Mais' })

describe('AppNav', () => {
  it('abre o menu "Mais" e fecha com Esc, devolvendo o foco', async () => {
    const user = userEvent.setup()
    renderApp(<AppNav />)
    expect(more()).toHaveAttribute('aria-expanded', 'false')

    await user.click(more())
    expect(more()).toHaveAttribute('aria-expanded', 'true')
    screen.getByRole('link', { name: 'Regras' }).focus()
    await user.keyboard('{Escape}')

    expect(more()).toHaveAttribute('aria-expanded', 'false')
    expect(more()).toHaveFocus()
  })

  it('fecha ao escolher uma página e ao clicar fora', async () => {
    const user = userEvent.setup()
    renderApp(<AppNav />)

    await user.click(more())
    await user.click(screen.getByRole('link', { name: 'Gastos fixos' }))
    expect(more()).toHaveAttribute('aria-expanded', 'false')

    await user.click(more())
    await user.click(document.body)
    expect(more()).toHaveAttribute('aria-expanded', 'false')
  })
})
