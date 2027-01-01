// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { draftWorkout, serverWorkout, startData } from '@/test/training-fixture'
import * as queue from './training-queue'
import * as store from './training-store'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  store.clearAll()
})

const ok = (version = 1) => () => serverWorkout({ version })
const fail = (status: number, body: object = { detail: 'motivo' }) => () => new Response(JSON.stringify(body), { status })
const bodyOf = (call: { body: BodyInit | null | undefined }) => JSON.parse(String(call.body))
const put = 'PUT /workouts/w1'

/** Um rascunho com uma mudança ainda não enviada. */
function pending(over: Parameters<typeof draftWorkout>[0] = {}) {
  const record = store.newRecord(draftWorkout(over))
  record.changedSeq = store.nextStamp().seq
  record.workout.exercises[0]?.sets.forEach((set) => (set.seq = record.changedSeq))
  store.saveDraft(record)
  return record
}
const saved = () => store.readDraft('w1')

describe('envio', () => {
  it('manda só os campos que a API aceita, com as séries numeradas', async () => {
    const calls = mockApi({ [put]: ok() })
    const record = pending({ sets: [{ reps: 10, weight_kg: '40' }, { reps: 8, weight_kg: null }] })

    await queue.flush()

    expect(bodyOf(calls[0])).toEqual({
      device_id: store.deviceId(),
      device_seq: record.changedSeq,
      base_version: 0,
      template_id: 'treino-a',
      kind: 'strength',
      title: 'Treino A',
      day: '2027-01-01',
      started_at: '2027-01-01T10:00:00.000Z',
      finished_at: null,
      duration_minutes: null,
      effort: null,
      note: null,
      sets: [
        { id: 's1', exercise_id: 'supino', exercise_position: 1, set_number: 1, reps: 10, weight_kg: '40' },
        { id: 's2', exercise_id: 'supino', exercise_position: 1, set_number: 2, reps: 8, weight_kg: null },
      ],
    })
    expect(saved()).toMatchObject({ sentSeq: record.changedSeq, baseVersion: 1 })
  })

  it('mudança feita com o envio no ar não é marcada como enviada: envia de novo', async () => {
    let release: (value: unknown) => void = () => {}
    let first = true
    const calls = mockApi({
      [put]: () => {
        if (!first) return serverWorkout({ version: 2 })
        first = false
        return new Promise((resolve) => (release = resolve))
      },
    })
    pending()
    const sending = queue.flush()
    await vi.waitFor(() => expect(calls).toHaveLength(1))

    const record = saved()!
    record.changedSeq = store.nextStamp().seq
    store.saveDraft(record)
    void queue.flush() // um envio por vez por treino
    expect(calls).toHaveLength(1)
    release(serverWorkout({ version: 1 }))
    await sending

    expect(calls).toHaveLength(2)
    expect(bodyOf(calls[1])).toMatchObject({ device_seq: record.changedSeq, base_version: 1 })
    expect(saved()?.sentSeq).toBe(record.changedSeq)
  })

  it.each([
    ['API parada', fail(502)],
    ['sem resposta', () => Promise.reject(new TypeError('rede'))],
    ['corpo ilegível', () => new Response('<html>', { status: 200 })],
    ['sessão encerrada', fail(401)],
  ])('%s: mantém o rascunho pendente e sem bloqueio', async (_label, handler) => {
    mockApi({ [put]: handler })
    pending()

    await queue.flush()

    expect(store.isPending(saved()!)).toBe(true)
    expect(saved()?.block).toBeNull()
  })

  it('409 para e guarda a versão do servidor', async () => {
    const current = serverWorkout()
    const calls = mockApi({ [put]: fail(409, { detail: 'mudou', current }) })
    pending()

    await queue.flush()
    await queue.flush()

    expect(calls).toHaveLength(1)
    expect(saved()?.block).toEqual({ kind: 'conflict', current })
  })

  it('"manter a deste aparelho" reenvia sobre a versão que veio no 409', async () => {
    let conflict = true
    const calls = mockApi({
      [put]: () => (conflict ? fail(409, { current: serverWorkout() })() : serverWorkout({ version: 4 })),
    })
    pending()
    await queue.flush()
    conflict = false

    await queue.keepMine('w1')

    expect(bodyOf(calls[1])).toMatchObject({ base_version: 3 })
    expect(bodyOf(calls[1]).device_seq).toBeGreaterThan(bodyOf(calls[0]).device_seq)
    expect(saved()?.block).toBeNull()
  })

  it('"usar a do servidor" troca o rascunho e não envia', async () => {
    const calls = mockApi({ [put]: fail(409, { current: serverWorkout() }) })
    pending()
    await queue.flush()

    queue.takeServer('w1')

    expect(calls).toHaveLength(1)
    expect(saved()?.workout.exercises[0].sets).toMatchObject([{ id: 'srv', reps: 6, weight_kg: '50.00' }])
    expect(store.isPending(saved()!)).toBe(false)
    expect(saved()?.baseVersion).toBe(3)
  })

  it('"usar a do servidor" não tira da tela os exercícios ainda sem série', async () => {
    mockApi({ [put]: fail(409, { current: serverWorkout() }) })
    const record = pending()
    record.workout.exercises.push({ exercise_id: 'remada', name: 'Remada', planned: 3, target_reps: 10, reference: [], sets: [] })
    store.saveDraft(record)
    await queue.flush()

    queue.takeServer('w1')

    expect(saved()?.workout.exercises.map((e) => [e.name, e.sets.length])).toEqual([
      ['Supino', 1],
      ['Remada', 0],
    ])
  })

  it('410: salvar como novo troca o id do treino e das séries', async () => {
    mockApi({ [put]: fail(410) })
    pending()
    await queue.flush()
    expect(saved()?.block).toEqual({ kind: 'gone' })
    const calls = mockApi({})

    const id = await queue.saveAsNew('w1')

    expect(id).not.toBe('w1')
    expect(saved()).toBeNull()
    expect(calls[0].url).toBe(`/api/workouts/${id}`)
    expect(bodyOf(calls[0])).toMatchObject({ base_version: 0 })
    expect(bodyOf(calls[0]).sets[0].id).not.toBe('s1')
  })

  it.each([403, 413, 422])('%i para com a mensagem, e uma correção volta a enviar', async (status) => {
    const calls = mockApi({ [put]: fail(status) })
    pending()
    await queue.flush()
    await queue.flush()
    expect(calls).toHaveLength(1)
    expect(saved()?.block).toEqual({ kind: 'rejected', message: 'motivo' })

    const again = mockApi({ [put]: ok() })
    await queue.commit({ ...saved()!, block: null, changedSeq: store.nextStamp().seq })
    await vi.waitFor(() => expect(again).toHaveLength(1))
  })

  it('um treino com erro não segura os outros', async () => {
    const calls = mockApi({ [put]: fail(422), 'PUT /workouts/w2': ok() })
    pending()
    pending({ id: 'w2' })

    await queue.flush()

    expect(calls).toHaveLength(2)
    expect(store.readDraft('w2')?.baseVersion).toBe(1)
  })

  it('o pedido pendurado desiste em 8 s', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError')))
          }),
      ),
    )
    pending()
    const sending = queue.flush()

    await vi.advanceTimersByTimeAsync(8_000)
    await sending

    expect(store.isPending(saved()!)).toBe(true)
  })
})

describe('exclusão', () => {
  it('sem servidor fica na fila; depois vira um DELETE e o rascunho sai', async () => {
    mockApi({ 'DELETE /workouts/w1': fail(502) })
    pending()
    await queue.remove('w1')
    await queue.flush()
    expect(saved()?.removed).toBe(true)

    const calls = mockApi({ 'DELETE /workouts/w1': () => new Response(null, { status: 204 }) })
    await queue.flush()

    expect(calls.map((c) => c.method)).toEqual(['DELETE'])
    expect(saved()).toBeNull()
  })

  it('treino que nunca teve série some sem pedido', async () => {
    const calls = mockApi({})
    store.saveDraft(store.newRecord(draftWorkout({ sets: [] })))
    await queue.remove('w1')
    expect(calls).toHaveLength(0)
    expect(saved()).toBeNull()
  })
})

describe('falha ao gravar no aparelho', () => {
  const full = () =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError')
    })

  it('envia direto e só vale se o servidor confirmar', async () => {
    full()
    const record = { ...store.newRecord(draftWorkout()), changedSeq: store.nextStamp().seq }

    mockApi({ [put]: fail(502) })
    await expect(queue.commit(record)).resolves.toEqual({ stored: false, sent: false })
    expect(saved()).toBeNull()

    mockApi({ [put]: ok() })
    await expect(queue.commit(record)).resolves.toEqual({ stored: false, sent: true })
    expect(saved()).toMatchObject({ baseVersion: 1, sentSeq: record.changedSeq })
  })
})

describe('depois de enviado', () => {
  it('o rascunho sai quando o treino foi concluído, e entra na cópia local', async () => {
    mockApi({ [put]: ok() })
    store.saveStartData(startData())
    pending({ finished_at: '2027-01-01T11:00:00.000Z' })

    await queue.flush()

    expect(saved()).toBeNull()
    expect(store.readStartData()?.week.map((w) => w.id)).toEqual(['w1'])
    expect(store.readStartData()?.recent[0].workouts[0].workout_id).toBe('w1')
  })

  it('em andamento fica; parado há 6 h sai; com envio pendente nunca sai', async () => {
    mockApi({ [put]: fail(502) })
    pending()
    queue.prune(Date.now() + 7 * 3600_000)
    expect(saved()).not.toBeNull()

    mockApi({ [put]: ok() })
    await queue.flush()
    expect(saved()).not.toBeNull()
    queue.prune(Date.now() + 7 * 3600_000)
    expect(saved()).toBeNull()
  })

  it('resposta que chega depois de sair da conta não recria o rascunho', async () => {
    let release: (value: unknown) => void = () => {}
    const calls = mockApi({ [put]: () => new Promise((resolve) => (release = resolve)) })
    pending()
    const sending = queue.flush()
    await vi.waitFor(() => expect(calls).toHaveLength(1))

    store.clearAll()
    release(serverWorkout())
    await sending

    expect(store.listDrafts()).toEqual([])
  })
})
