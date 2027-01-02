// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/fetch-mock'
import { startData } from '@/test/training-fixture'
import { refreshStartData } from './start-data'
import * as store from './training-store'

afterEach(() => {
  vi.unstubAllGlobals()
  store.clearAll()
  localStorage.clear()
})

describe('refreshStartData', () => {
  it('uma resposta pedida antes de arquivar não devolve o exercício à cópia', async () => {
    const before = startData()
    const [exercise] = before.exercises
    const after = { ...before, exercises: before.exercises.slice(1) }
    let release = () => {}
    let requests = 0
    mockApi({
      'GET /workouts/start-data': () =>
        ++requests === 1 ? new Promise((resolve) => (release = () => resolve(before))) : after,
    })

    const pending = refreshStartData()
    await vi.waitFor(() => expect(requests).toBe(1))
    store.applyExercise({ ...exercise, archived: true })
    release()
    await pending

    expect(store.readStartData()?.exercises.map((e) => e.id)).not.toContain(exercise.id)
    expect(requests).toBe(2)
  })
})
