// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render-app'
import { Redirect } from './redirect'

afterEach(cleanup)

function Address() {
  const { pathname, search, hash } = useLocation()
  return <p>{pathname + search + hash}</p>
}

describe('Redirect', () => {
  it.each([
    ['/gastos-fixos?mes=2026-11', '/compromissos', '/compromissos?mes=2026-11'],
    ['/parcelas?mes=2026-11', '/compromissos?ver=parcelas', '/compromissos?ver=parcelas&mes=2026-11'],
    ['/regras', '/categorias#regras', '/categorias#regras'],
  ])('%s vira %s sem perder a consulta', (from, to, expected) => {
    renderApp(
      <Routes>
        <Route path={from.split('?')[0]} element={<Redirect to={to} />} />
        <Route path="*" element={<Address />} />
      </Routes>,
      from,
    )

    expect(screen.getByText(expected)).toBeInTheDocument()
  })
})
