// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import { template } from '@/test/training-fixture'
import { TemplatesPage } from './templates-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Fichas', () => {
  it('cria a ficha com o exercício digitado ali mesmo', async () => {
    const user = userEvent.setup()
    const calls = mockApi({
      'GET /workouts/templates': () => [],
      'GET /workouts/exercises': () => [],
      'POST /workouts/exercises': () => ({ id: 'novo', name: 'Remada', archived: false }),
      'POST /workouts/templates': () => template(),
    })
    renderApp(<TemplatesPage />)

    await user.click(await screen.findByRole('button', { name: 'Nova ficha' }))
    await user.type(screen.getByLabelText('Nome'), 'Puxar')
    await user.type(screen.getByLabelText('Exercício'), 'Remada{Enter}')
    await screen.findByLabelText('Séries de Remada')
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }))

    await screen.findByRole('button', { name: 'Nova ficha' })
    const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/templates'))
    expect(JSON.parse(String(post?.body))).toEqual({
      name: 'Puxar',
      kind: 'strength',
      exercises: [{ exercise_id: 'novo', sets: 3, target_reps: 10 }],
    })
  })

  it('nome de exercício arquivado oferece reativar', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /workouts/templates': () => [],
      'GET /workouts/exercises': () => [{ id: 'velho', name: 'Remada', archived: true }],
      'POST /workouts/exercises': () =>
        new Response(JSON.stringify({ detail: 'Já existe.', exercise_id: 'velho', archived: true }), { status: 409 }),
      'PATCH /workouts/exercises/velho': () => ({ id: 'velho', name: 'Remada', archived: false }),
    })
    renderApp(<TemplatesPage />)

    await user.click(await screen.findByRole('button', { name: 'Nova ficha' }))
    await user.type(screen.getByLabelText('Exercício'), 'Remada{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Reativar' }))

    expect(await screen.findByLabelText('Séries de Remada')).toBeInTheDocument()
  })

  it('sem servidor, mostra o erro e "Tentar de novo"', async () => {
    mockApi({})
    renderApp(<TemplatesPage />)
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
