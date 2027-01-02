// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import * as store from '@/lib/training-store'
import { draftWorkout, startData, template } from '@/test/training-fixture'
import { TemplatesPage } from './templates-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  store.clearAll()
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

const exercises = [
  { id: 'supino', name: 'Supnio', archived: false },
  { id: 'velho', name: 'Remada', archived: true },
]
const openManager = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: 'Gerenciar exercícios' }))

describe('Gerenciar exercícios', () => {
  it('renomeia, e o rascunho do aparelho passa a mostrar o nome novo', async () => {
    const user = userEvent.setup()
    const draft = draftWorkout()
    draft.exercises[0].name = 'Supnio'
    store.saveDraft({ ...store.newRecord(draft), changedSeq: 1 })
    const calls = mockApi({
      'GET /workouts/templates': () => [],
      'GET /workouts/exercises': () => exercises,
      'GET /workouts/start-data': () => startData(),
      'PATCH /workouts/exercises/supino': () => ({ id: 'supino', name: 'Supino', archived: false }),
    })
    renderApp(<TemplatesPage />)

    await openManager(user)
    await user.click(screen.getByRole('button', { name: 'Renomear Supnio' }))
    const field = screen.getByLabelText('Novo nome de Supnio')
    await user.clear(field)
    await user.type(field, 'Supino{Enter}')

    await waitFor(() => expect(store.readDraft('w1')?.workout.exercises[0].name).toBe('Supino'))
    expect(JSON.parse(String(calls.find((c) => c.method === 'PATCH')?.body))).toEqual({ name: 'Supino' })
    // O rascunho continua pendente como estava: renomear não é mudança do treino.
    expect(store.readDraft('w1')?.changedSeq).toBe(1)
  })

  it('nome que já existe mostra o conflito e mantém o campo aberto', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /workouts/templates': () => [],
      'GET /workouts/exercises': () => exercises,
      'PATCH /workouts/exercises/supino': () =>
        new Response(JSON.stringify({ detail: 'Já existe um exercício chamado "Remada".' }), { status: 409 }),
    })
    renderApp(<TemplatesPage />)

    await openManager(user)
    await user.click(screen.getByRole('button', { name: 'Renomear Supnio' }))
    await user.clear(screen.getByLabelText('Novo nome de Supnio'))
    await user.type(screen.getByLabelText('Novo nome de Supnio'), 'Remada{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe um exercício chamado "Remada".')
    expect(screen.getByLabelText('Novo nome de Supnio')).toHaveValue('Remada')
  })

  it('arquiva e reativa', async () => {
    const user = userEvent.setup()
    const calls = mockApi({
      'GET /workouts/templates': () => [],
      'GET /workouts/exercises': () => exercises,
      'GET /workouts/start-data': () => startData(),
      'PATCH /workouts/exercises/supino': () => ({ id: 'supino', name: 'Supnio', archived: true }),
      'PATCH /workouts/exercises/velho': () => ({ id: 'velho', name: 'Remada', archived: false }),
    })
    renderApp(<TemplatesPage />)

    await openManager(user)
    await user.click(screen.getByRole('button', { name: 'Arquivar Supnio' }))
    await user.click(screen.getByRole('button', { name: 'Reativar Remada' }))

    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'PATCH').map((c) => JSON.parse(String(c.body)))).toEqual([
        { archived: true },
        { archived: false },
      ]),
    )
  })

  it('arquivado some da cópia do aparelho mesmo sem conseguir buscar o pacote de novo', async () => {
    const user = userEvent.setup()
    const data = startData()
    const [exercise] = data.exercises
    store.saveStartData(data)
    mockApi({
      'GET /workouts/templates': () => [],
      'GET /workouts/exercises': () => [exercise],
      'GET /workouts/start-data': () => new Response('{"detail":"Fora do ar."}', { status: 503 }),
      [`PATCH /workouts/exercises/${exercise.id}`]: () => ({ ...exercise, archived: true }),
    })
    renderApp(<TemplatesPage />)

    await openManager(user)
    await user.click(screen.getByRole('button', { name: `Arquivar ${exercise.name}` }))

    await waitFor(() => expect(store.readStartData()?.exercises.map((e) => e.id)).not.toContain(exercise.id))
    expect(
      store.readStartData()?.templates.flatMap((t) => t.exercises).filter((e) => e.exercise_id === exercise.id),
    ).toSatisfy((list: { archived: boolean }[]) => list.every((e) => e.archived))
  })
})
