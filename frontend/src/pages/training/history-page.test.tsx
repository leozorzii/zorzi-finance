// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as store from '@/lib/training-store'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import { draftWorkout, serverWorkout, startData } from '@/test/training-fixture'
import { HistoryPage } from './history-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  store.clearAll()
})

const page = (workouts: unknown[], next: string | null = null) => ({ workouts, next_before: next })
const workout = serverWorkout({ day: '2026-12-29' })
const routes = {
  'GET /workouts': () => page([workout, serverWorkout({ id: 'w0', day: '2026-12-22', title: 'Treino B' })]),
  'GET /workouts/w1': () => workout,
  'GET /workouts/start-data': () => startData(),
}
const open = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: /Treino A/ }))

describe('Histórico', () => {
  it('agrupa por semana e busca os mais antigos pelo cursor', async () => {
    const user = userEvent.setup()
    let asked = ''
    mockApi({
      'GET /workouts': (call) => {
        if (!call.url.includes('before=')) return page([workout], 'abc~1')
        asked = call.url
        return page([serverWorkout({ id: 'w0', day: '2026-12-22', title: 'Treino B' })])
      },
    })
    renderApp(<HistoryPage />, '/treinos/historico')

    expect(await screen.findByRole('region', { name: 'Semana de 28/12/2026' })).toHaveTextContent('Treino A')
    await user.click(screen.getByRole('button', { name: 'Ver mais antigos' }))
    expect(await screen.findByRole('region', { name: 'Semana de 21/12/2026' })).toHaveTextContent('Treino B')
    expect(asked).toContain('before=abc~1')
  })

  it('vazio aponta para Hoje; sem servidor, "Tentar de novo"', async () => {
    mockApi({ 'GET /workouts': () => page([]) })
    renderApp(<HistoryPage />)
    expect(await screen.findByText('Nenhum treino ainda.')).toBeInTheDocument()
    cleanup()
    mockApi({})
    renderApp(<HistoryPage />)
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('erro ao buscar os mais antigos aparece embaixo da lista, com "Tentar de novo"', async () => {
    const user = userEvent.setup()
    let down = true
    mockApi({
      'GET /workouts': (call) =>
        !call.url.includes('before=')
          ? page([workout], 'abc')
          : down
            ? new Response('{}', { status: 502 })
            : page([serverWorkout({ id: 'w0', day: '2026-12-22', title: 'Treino B' })]),
    })
    renderApp(<HistoryPage />)

    await user.click(await screen.findByRole('button', { name: 'Ver mais antigos' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O servidor falhou')
    expect(screen.getByRole('button', { name: /Treino A/ })).toBeInTheDocument()
    down = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByRole('button', { name: /Treino B/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('mudar o dia tira a hora de início, que era do dia antigo', async () => {
    const user = userEvent.setup()
    const timed = { ...workout, started_at: '2026-12-29T10:00:00Z' }
    const calls = mockApi({ ...routes, 'GET /workouts/w1': () => timed, 'PUT /workouts/w1': () => timed })
    renderApp(<HistoryPage />)
    const sent = () => JSON.parse(String(calls.filter((c) => c.method === 'PUT').at(-1)?.body))
    const correct = async (day?: string) => {
      await user.click(await screen.findByRole('button', { name: 'Corrigir' }))
      if (day) fireEvent.change(screen.getByLabelText('Dia'), { target: { value: day } })
      await user.click(screen.getByRole('button', { name: 'Salvar correção' }))
      await screen.findByRole('button', { name: 'Corrigir' })
    }

    await open(user)
    await correct()
    expect(sent().started_at).toBe('2026-12-29T10:00:00Z')
    await correct('2026-12-28')
    expect(sent()).toMatchObject({ day: '2026-12-28', started_at: null })
  })

  it('tocar no exercício mostra os dias dele', async () => {
    const user = userEvent.setup()
    mockApi({
      ...routes,
      'GET /workouts/exercises/supino/history': () =>
        page([{ workout_id: 'w1', day: '2026-12-29', sets: workout.sets }]),
    })
    renderApp(<HistoryPage />)

    await open(user)
    await user.click(await screen.findByRole('button', { name: 'Supino' }))

    expect(await screen.findByRole('heading', { name: 'Supino' })).toBeInTheDocument()
    expect(screen.getByText('6 × 50 kg')).toBeInTheDocument()
  })

  it('corrigir manda o treino inteiro sobre a versão aberta', async () => {
    const user = userEvent.setup()
    const calls = mockApi({ ...routes, 'PUT /workouts/w1': () => serverWorkout({ version: 4 }) })
    renderApp(<HistoryPage />)

    await open(user)
    await user.click(await screen.findByRole('button', { name: 'Corrigir' }))
    const first = screen.getByRole('group', { name: 'Supino, série 1' })
    await user.clear(within(first).getByLabelText('Carga (kg)'))
    await user.type(within(first).getByLabelText('Carga (kg)'), '52,5')
    await user.click(screen.getByRole('button', { name: '+ série' }))
    await user.click(screen.getByRole('button', { name: 'Salvar correção' }))

    await screen.findByRole('button', { name: 'Corrigir' })
    const put = JSON.parse(String(calls.find((c) => c.method === 'PUT')?.body))
    expect(put).toMatchObject({ base_version: 3, day: '2026-12-29', title: 'Treino A' })
    expect(put.sets.map((s: { set_number: number; weight_kg: string }) => [s.set_number, s.weight_kg])).toEqual([
      [1, '52.5'],
      [2, '52.5'],
    ])
    expect(store.listDrafts()).toEqual([])
  })

  it('acrescenta à correção um exercício que não ficou registrado', async () => {
    const user = userEvent.setup()
    const calls = mockApi({
      ...routes,
      'GET /workouts/exercises': () => [
        { id: 'supino', name: 'Supino', archived: false },
        { id: 'remada', name: 'Remada', archived: false },
        { id: 'velho', name: 'Crucifixo', archived: true },
      ],
      'PUT /workouts/w1': () => serverWorkout({ version: 4 }),
    })
    renderApp(<HistoryPage />)

    await open(user)
    await user.click(await screen.findByRole('button', { name: 'Corrigir' }))
    const select = await screen.findByRole('combobox', { name: '+ exercício' })
    await screen.findByRole('option', { name: 'Remada' })
    // Nem o arquivado, nem o que já está no treino.
    expect(screen.queryByRole('option', { name: 'Crucifixo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Supino' })).not.toBeInTheDocument()
    await user.selectOptions(select, 'remada')
    const added = screen.getByRole('group', { name: 'Remada, série 1' })
    await user.type(within(added).getByLabelText('Repetições (reps)'), '12')
    await user.type(within(added).getByLabelText('Carga (kg)'), '30')
    await user.click(screen.getByRole('button', { name: 'Salvar correção' }))

    await screen.findByRole('button', { name: 'Corrigir' })
    const put = JSON.parse(String(calls.find((c) => c.method === 'PUT')?.body))
    expect(put.sets).toHaveLength(2)
    expect(put.sets[1]).toMatchObject({
      exercise_id: 'remada',
      exercise_position: 2,
      set_number: 1,
      reps: 12,
      weight_kg: '30',
    })
  })

  it('se a lista de exercícios não vem, diz e deixa tentar de novo', async () => {
    let fail = true
    mockApi({
      ...routes,
      'GET /workouts/exercises': () =>
        fail ? new Response('{"detail":"Fora do ar."}', { status: 503 }) : [{ id: 'remada', name: 'Remada', archived: false }],
    })
    const user = userEvent.setup()
    renderApp(<HistoryPage />)

    await open(user)
    await user.click(await screen.findByRole('button', { name: 'Corrigir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível buscar os exercícios.')

    fail = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('option', { name: 'Remada' })).toBeInTheDocument()
  })

  it('mudança em outro aparelho não é sobrescrita: avisa', async () => {
    const user = userEvent.setup()
    mockApi({ ...routes, 'PUT /workouts/w1': () => new Response('{"detail":"mudou"}', { status: 409 }) })
    renderApp(<HistoryPage />)

    await open(user)
    await user.click(await screen.findByRole('button', { name: 'Corrigir' }))
    await user.click(screen.getByRole('button', { name: 'Salvar correção' }))

    expect(await screen.findByText(/mudou em outro aparelho/)).toBeInTheDocument()
  })

  it('excluir pede confirmação e volta para a lista', async () => {
    const user = userEvent.setup()
    const calls = mockApi({ ...routes, 'DELETE /workouts/w1': () => new Response(null, { status: 204 }) })
    renderApp(<HistoryPage />)

    await open(user)
    await user.click(await screen.findByRole('button', { name: 'Excluir treino' }))
    await user.click(screen.getByRole('button', { name: 'Sim, excluir' }))

    expect(await screen.findByText('Treino excluído.')).toBeInTheDocument()
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
  })

  it('treino ainda no aparelho é corrigido no registro, não aqui', async () => {
    const user = userEvent.setup()
    store.saveDraft({ ...store.newRecord(draftWorkout()), changedSeq: 1, sentSeq: 1 })
    mockApi(routes)
    renderApp(<HistoryPage />)

    await open(user)

    expect(await screen.findByRole('link', { name: 'Continuar no registro' })).toHaveAttribute('href', '/treinos?treino=w1')
    expect(screen.queryByRole('button', { name: 'Corrigir' })).not.toBeInTheDocument()
  })
})
