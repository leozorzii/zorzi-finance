// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import { startData, template } from '@/test/training-fixture'
import { WeekPage } from './week-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Semana', () => {
  it('começa vazia e salva os sete dias', async () => {
    const user = userEvent.setup()
    const calls = mockApi({
      'GET /workouts/schedule': () => startData().schedule,
      'GET /workouts/templates': () => [template()],
      'PUT /workouts/schedule': (call) => JSON.parse(String(call.body)).days,
    })
    renderApp(<WeekPage />)

    expect(await screen.findByLabelText('Segunda')).toHaveValue('')
    await user.selectOptions(screen.getByLabelText('Quinta'), 'Treino A')
    await user.click(screen.getByRole('button', { name: 'Salvar semana' }))

    expect(await screen.findByText('Semana salva.')).toBeInTheDocument()
    const body = JSON.parse(String(calls.find((c) => c.method === 'PUT')?.body))
    expect(body.days).toHaveLength(7)
    expect(body.days[3]).toEqual({ weekday: 3, template_id: 'treino-a' })
    expect(body.days[0]).toEqual({ weekday: 0, template_id: null })
  })

  it('sem servidor, mostra o erro e "Tentar de novo"', async () => {
    mockApi({})
    renderApp(<WeekPage />)
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
