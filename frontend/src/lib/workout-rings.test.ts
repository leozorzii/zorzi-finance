import { describe, expect, it } from 'vitest'
import { draftWorkout, serverWorkout, startData, template } from '@/test/training-fixture'
import { newRecord } from './training-store'
import { mondayOf, weekRings } from './workout-rings'

// 2027-01-01 é sexta (4); a semana vai de 2026-12-28 a 2027-01-03.
const TODAY = '2027-01-01'
const sport = template({ id: 'volei', name: 'Futevôlei', kind: 'activity', exercises: [] })
const schedule = (days: Record<number, string>) =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, template_id: days[weekday] ?? null }))
const record = (over: Parameters<typeof draftWorkout>[0]) => ({ ...newRecord(draftWorkout(over)), changedSeq: 1 })
const done = (id: string, day: string) => serverWorkout({ id, day })

describe('weekRings', () => {
  const data = startData({
    templates: [template(), sport],
    schedule: schedule({ 0: 'treino-a', 1: 'treino-a', 3: 'treino-a', 4: 'treino-a', 5: 'volei' }),
    week: [done('seg', '2026-12-28'), done('ter', '2026-12-29'), done('ter2', '2026-12-29'), done('passada', '2026-12-27')],
  })

  it('conta dias da semana, com os rascunhos, e séries confirmadas da ficha de hoje', () => {
    const rings = weekRings(data, [record({ id: 'hoje', day: TODAY })], TODAY)

    expect(rings.strength).toEqual({ done: 3, planned: 4, text: '3 de 4' })
    expect(rings.activity).toEqual({ done: 0, planned: 1, text: '0 de 1' })
    expect(rings.today).toEqual({ done: 1, planned: 2, text: '1 de 2' })
    expect(rings.list).toEqual([{ name: 'Supino', status: '1/2' }])
  })

  it('rascunho sem série e treino excluído no aparelho não contam', () => {
    const empty = newRecord(draftWorkout({ id: 'vazio', day: TODAY, sets: [] }))
    const removed = { ...record({ id: 'seg', day: '2026-12-28' }), removed: true }
    const rings = weekRings(data, [empty, removed], TODAY)
    expect(rings.strength.done).toBe(1)
    expect(rings.today.done).toBe(0)
  })

  it('passar do previsto mostra o número real', () => {
    const one = startData({ ...data, schedule: schedule({ 0: 'treino-a' }) })
    expect(weekRings(one, [], TODAY).strength).toEqual({ done: 2, planned: 1, text: '2 de 1' })
  })

  it('sem previsto: quantos treinos, ou descanso', () => {
    const none = startData({ ...data, schedule: schedule({}) })
    const rings = weekRings(none, [], TODAY)
    expect(rings.strength).toEqual({ done: 2, planned: 0, text: '2 treinos' })
    expect(rings.activity.text).toBe('descanso')
    expect(rings.today.text).toBe('descanso')
    expect(rings.list).toEqual([])
  })

  it('atividade prevista hoje: pendente, depois feita', () => {
    const friday = startData({ ...data, schedule: schedule({ 4: 'volei' }) })
    expect(weekRings(friday, [], TODAY).today).toEqual({ done: 0, planned: 1, text: '0 de 1' })
    expect(weekRings(friday, [], TODAY).list).toEqual([{ name: 'Futevôlei', status: 'pendente' }])

    const played = record({ id: 'v', day: TODAY, kind: 'activity', template_id: 'volei', sets: [] })
    const after = weekRings(friday, [{ ...played, workout: { ...played.workout, exercises: [] } }], TODAY)
    expect(after.today.text).toBe('1 de 1')
    expect(after.list[0].status).toBe('feita')
  })

  it('a semana começa na segunda', () => {
    expect(mondayOf(TODAY)).toBe('2026-12-28')
    expect(mondayOf('2027-01-04')).toBe('2027-01-04')
  })
})
