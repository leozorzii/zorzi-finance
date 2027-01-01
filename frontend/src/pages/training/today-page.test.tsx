// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as store from '@/lib/training-store'
import { mockApi } from '@/test/fetch-mock'
import { renderApp } from '@/test/render-app'
import { serverWorkout, startData, template } from '@/test/training-fixture'
import type { StartData } from '@/types/workouts'
import { TodayPage } from './today-page'

// Sexta-feira, meio-dia em São Paulo.
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T15:00:00Z') }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  store.clearAll()
})

const everyDay = (id: string) => Array.from({ length: 7 }, (_, weekday) => ({ weekday, template_id: id }))
const planned = (over: Partial<StartData> = {}) =>
  startData({
    templates: [template()],
    schedule: everyDay('treino-a'),
    recent: [
      {
        exercise_id: 'supino',
        workouts: [{ workout_id: 'antes', day: '2026-12-25', sets: serverWorkout().sets }],
      },
    ],
    ...over,
  })

function open(data: StartData, extra: Parameters<typeof mockApi>[0] = {}) {
  const calls = mockApi({ 'GET /workouts/start-data': () => data, ...extra })
  // O id do treino nasce no aparelho, então qualquer PUT serve.
  const inner = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return inner(url, init)
    calls.push({ url, method: 'PUT', body: init.body })
    return new Response(JSON.stringify(serverWorkout({ version: 1 })))
  })
  renderApp(<TodayPage />, '/treinos')
  return calls
}
const sent = (calls: ReturnType<typeof mockApi>) =>
  calls.filter((c) => c.method === 'PUT').map((c) => JSON.parse(String(c.body)))

describe('Hoje', () => {
  it('um toque confirma a série com os valores da última vez', async () => {
    const user = userEvent.setup()
    const calls = open(planned())

    await user.click(await screen.findByRole('button', { name: 'Começar Treino A' }))
    expect(screen.getByLabelText('Carga (kg)')).toHaveValue('50')
    expect(screen.getByLabelText('Repetições (reps)')).toHaveValue('6')
    expect(screen.getByText('última vez: 6 × 50 kg')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByText('✓ enviada')).toBeInTheDocument()
    expect(sent(calls)).toHaveLength(1)
    expect(sent(calls)[0]).toMatchObject({ title: 'Treino A', day: '2027-01-01', sets: [{ reps: 6, weight_kg: '50' }] })
  })

  it('exercício nunca feito: campos vazios e Confirmar parado até ter repetições', async () => {
    const user = userEvent.setup()
    open(planned({ recent: [] }))

    await user.click(await screen.findByRole('button', { name: 'Começar Treino A' }))

    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled()
    await user.type(screen.getByLabelText('Carga (kg)'), '1,234')
    expect(screen.getByRole('alert')).toHaveTextContent('até 2 casas')
    await user.clear(screen.getByLabelText('Carga (kg)'))
    await user.type(screen.getByLabelText('Repetições (reps)'), '8')
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeEnabled()
  })

  it('atividade em três toques, com a duração da última vez', async () => {
    const user = userEvent.setup()
    const sport = template({ id: 'volei', name: 'Futevôlei', kind: 'activity', exercises: [] })
    const calls = open(
      startData({
        templates: [sport],
        schedule: everyDay('volei'),
        last_durations: [{ template_id: 'volei', title: 'Futevôlei', duration_minutes: 75 }],
      }),
    )

    await user.click(await screen.findByRole('button', { name: 'Registrar Futevôlei' }))
    expect(screen.getByLabelText('Duração (min)')).toHaveValue('75')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Futevôlei registrado.')).toBeInTheDocument()
    await waitFor(() => expect(sent(calls)).toHaveLength(1))
    expect(sent(calls)[0]).toMatchObject({ kind: 'activity', duration_minutes: 75, sets: [] })
  })

  it('descanso esconde as opções até "Treinar mesmo assim"', async () => {
    const user = userEvent.setup()
    open(planned({ schedule: everyDay('treino-a').map((d) => (d.weekday === 4 ? { ...d, template_id: null } : d)) }))

    expect(await screen.findByText('Descanso hoje.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Treino A' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Treinar mesmo assim' }))
    expect(screen.getByRole('button', { name: 'Treino A' })).toBeInTheDocument()
  })

  it('sem ficha nenhuma, convida a criar', async () => {
    open(startData())
    expect(await screen.findByText('Crie sua primeira ficha ou registre uma atividade.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Criar ficha' })).toHaveAttribute('href', '/treinos/fichas')
  })

  it('sem servidor e com a cópia local, dá para registrar', async () => {
    const user = userEvent.setup()
    store.saveStartData(planned())
    mockApi({})
    renderApp(<TodayPage />, '/treinos')

    await user.click(screen.getByRole('button', { name: 'Começar Treino A' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByText('salva no aparelho')).toBeInTheDocument()
    expect(screen.getByText('Sem o servidor. Salvando no aparelho.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toBeInTheDocument()
  })

  it('sem servidor e sem cópia, mostra o erro e "Tentar de novo"', async () => {
    mockApi({})
    renderApp(<TodayPage />, '/treinos')
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('treino de outro dia ainda aberto pede para continuar ou concluir', async () => {
    const { draftWorkout } = await import('@/test/training-fixture')
    store.saveDraft({ ...store.newRecord(draftWorkout({ day: '2026-12-30' })), changedSeq: 1, sentSeq: 1 })
    open(planned())

    const card = await screen.findByRole('region', { name: 'Em andamento: Treino A' })
    expect(card).toHaveTextContent('ainda aberto')
    expect(within(card).getByRole('button', { name: 'Continuar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Começar Treino A' })).toBeInTheDocument()
  })
})
