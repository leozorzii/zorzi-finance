// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as store from '@/lib/training-store'
import { activityDraft, startStrength } from '@/lib/workout-draft'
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
  vi.restoreAllMocks()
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

  it('os outros treinos ficam atrás de "Outro treino"', async () => {
    const user = userEvent.setup()
    open(planned({ templates: [template(), template({ id: 'treino-b', name: 'Treino B' })] }))

    const other = await screen.findByRole('button', { name: 'Outro treino' })
    expect(screen.queryByRole('button', { name: 'Treino B' })).not.toBeInTheDocument()
    await user.click(other)

    expect(other).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Treino B' })).toBeInTheDocument()
  })

  it('com o previsto já feito, "Outro treino" vira a ação principal', async () => {
    const sport = template({ id: 'volei', name: 'Futevôlei', kind: 'activity', exercises: [] })
    open(
      startData({
        templates: [sport],
        schedule: everyDay('volei'),
        week: [serverWorkout({ template_id: 'volei', title: 'Futevôlei', kind: 'activity', day: '2027-01-01', sets: [] })],
      }),
    )

    const other = await screen.findByRole('button', { name: 'Outro treino' })
    expect(screen.queryByRole('button', { name: 'Registrar Futevôlei' })).not.toBeInTheDocument()
    expect(other).toHaveClass('bg-primary')
  })

  const volei = () => {
    const sport = template({ id: 'volei', name: 'Futevôlei', kind: 'activity', exercises: [] })
    return startData({ templates: [sport], schedule: everyDay('volei') })
  }
  const pickOldDay = async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /mudar dia/ }))
    fireEvent.change(screen.getByLabelText('Dia do registro'), { target: { value: '2026-11-30' } })
  }

  it('num dia fora da semana, ficha já feita não volta como ação principal', async () => {
    const calls = open(volei(), {
      'GET /workouts': () => ({
        workouts: [serverWorkout({ template_id: 'volei', title: 'Futevôlei', kind: 'activity', day: '2026-11-30', sets: [] })],
        next_before: null,
      }),
    })

    await pickOldDay()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Outro treino' })).toHaveClass('bg-primary'))
    expect(screen.queryByRole('button', { name: 'Registrar Futevôlei' })).not.toBeInTheDocument()
    expect(calls.some((c) => c.url.includes('day=2026-11-30'))).toBe(true)
  })

  it('sem conseguir conferir o dia antigo, a ficha continua à mão, mas sem destaque', async () => {
    open(volei(), { 'GET /workouts': () => new Response('{"detail":"Fora do ar."}', { status: 503 }) })

    await pickOldDay()

    expect(await screen.findByText(/não dá para saber se este dia já foi registrado/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar Futevôlei' })).not.toHaveClass('bg-primary')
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

  it('ficha editada depois de abrir o treino sem série vale ao abrir de novo', async () => {
    const user = userEvent.setup()
    store.saveStartData(planned())
    const edited = template()
    edited.exercises.push({ exercise_id: 'remada', name: 'Remada', archived: false, sets: 3, target_reps: 10 })
    const first = startStrength(planned().templates[0], '2027-01-01', planned())
    open(planned({ templates: [edited] }))

    await waitFor(() => expect(store.readStartData()?.templates[0].exercises).toHaveLength(2))
    await user.click(screen.getByRole('button', { name: 'Começar Treino A' }))

    expect(screen.getByRole('region', { name: 'Remada' })).toBeInTheDocument()
    expect(store.listDrafts().map((d) => d.workout.id)).toEqual([first])
  })

  it('exercício arquivado que ainda está na ficha não entra no registro', () => {
    const plan = template({
      exercises: [
        { exercise_id: 'supino', name: 'Supino', archived: false, sets: 2, target_reps: 10 },
        { exercise_id: 'velho', name: 'Crucifixo', archived: true, sets: 2, target_reps: 10 },
      ],
    })

    startStrength(plan, '2027-01-01', startData({ templates: [plan] }))

    expect(store.listDrafts()[0].workout.exercises.map((e) => e.name)).toEqual(['Supino'])
  })

  it('treino sem exercício nenhum aponta para as fichas', async () => {
    const user = userEvent.setup()
    open(startData({ exercises: [] }))

    await user.click(await screen.findByRole('button', { name: 'Treino livre' }))

    expect(screen.getByText('Este treino ainda não tem exercícios.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cadastrar exercícios numa ficha' })).toHaveAttribute('href', '/treinos/fichas')
  })

  it('atividade avulsa recusada pelo nome deixa corrigir o nome', async () => {
    const user = userEvent.setup()
    const workout = activityDraft(null, 'Natação\u200d', '2027-01-01', { duration_minutes: 30, effort: null, note: null })
    store.saveDraft({ ...store.newRecord(workout), changedSeq: 1, block: { kind: 'rejected', message: 'nome' } })
    const calls = open(planned())

    await user.click(screen.getByRole('button', { name: 'Corrigir' }))
    await user.clear(screen.getByLabelText('Nome da atividade'))
    await user.type(screen.getByLabelText('Nome da atividade'), 'Natação')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(sent(calls)).toHaveLength(1))
    expect(sent(calls)[0]).toMatchObject({ title: 'Natação' })
  })

  it('aparelho sem espaço avisa, mesmo com o servidor confirmando', async () => {
    const user = userEvent.setup()
    open(planned())
    await user.click(await screen.findByRole('button', { name: 'Começar Treino A' }))
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError')
    })

    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByText('✓ enviada')).toBeInTheDocument()
    expect(screen.getByText(/Não deu para salvar no aparelho/)).toBeInTheDocument()
  })

  it('os campos do registro têm 16 px, para o iPhone não dar zoom', async () => {
    const user = userEvent.setup()
    open(planned())
    await user.click(await screen.findByRole('button', { name: 'Começar Treino A' }))
    expect(screen.getByLabelText('Carga (kg)')).not.toHaveClass('text-sm')
    expect(screen.getByRole('button', { name: 'Confirmar' })).not.toHaveClass('text-sm')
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
