// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import { DueCard } from './due-card'
import { GoalsCard } from './goals-card'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('blocos do Início sem dados', () => {
  it('sem meta nenhuma não diz que os limites estão folgados', async () => {
    mockApi({ 'GET /goals': () => ({ goals: [] }) })
    renderApp(<GoalsCard month={null} />)
    expect(await screen.findByText('Nenhuma meta criada ainda.')).toBeInTheDocument()
  })

  it('separa "nada cadastrado" de "tudo pago"', async () => {
    mockApi({ 'GET /fixed-expenses': () => ({ items: [] }) })
    renderApp(<DueCard month={null} />)
    expect(await screen.findByText('Nenhum gasto fixo cadastrado neste mês.')).toBeInTheDocument()
    cleanup()

    mockApi({ 'GET /fixed-expenses': () => ({ items: [{ expense_id: 'a', status: 'paid', due_date: '2026-11-05' }] }) })
    renderApp(<DueCard month={null} />)
    expect(await screen.findByText('Tudo pago neste mês.')).toBeInTheDocument()
  })
})
