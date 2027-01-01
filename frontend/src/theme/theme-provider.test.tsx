// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from './theme-context'
import { ThemeProvider } from './theme-provider'

function Toggle() {
  const { resolved, setTheme } = useTheme()
  return <button onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}>alternar</button>
}

const colors = () =>
  [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.getAttribute('content'))

beforeEach(() => {
  // O sistema está no claro; o app, no escuro, escolhido pela pessoa.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  localStorage.setItem('zf-theme', 'dark')
  document.head.innerHTML = `
    <style>:root { --background: #f5f5f6; } .dark { --background: #0b0b0d; }</style>
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f5f5f6" />
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0b0b0d" />`
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  document.head.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('ThemeProvider', () => {
  it('pinta a barra do navegador com o tema do app, não o do sistema', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <Toggle />
      </ThemeProvider>,
    )
    expect(colors()).toEqual(['#0b0b0d', '#0b0b0d'])

    await user.click(screen.getByRole('button'))

    expect(colors()).toEqual(['#f5f5f6', '#f5f5f6'])
  })
})
