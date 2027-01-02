import { describe, expect, it } from 'vitest'
import { evolution, pace, record, suggestLoad, unitOf, type Done } from './rules'

const done = (daysAgo: number, weight: number | null, ...reps: number[]): Done => ({
  daysAgo,
  sets: reps.map((count) => ({ reps: count, weight })),
})
const plan = { sets: 3, reps: 10 }

describe('sugestão de carga', () => {
  it('soma 2,5 kg depois de dois treinos batendo a meta com a mesma carga', () => {
    expect(suggestLoad(plan, [done(2, 37.5, 10, 11, 10), done(9, 37.5, 10, 10, 10)])).toBe(40)
    // Uma série extra, mais leve, não é das previstas.
    const extra: Done = { daysAgo: 2, sets: [...done(2, 40, 10, 10, 10).sets, { reps: 6, weight: 30 }] }
    expect(suggestLoad(plan, [extra, done(9, 40, 10, 10, 10)])).toBe(42.5)
  })

  it.each([
    ['treino livre ou exercício avulso', undefined, [done(2, 40, 10, 10, 10), done(9, 40, 10, 10, 10)]],
    ['ficha sem repetições-alvo', { sets: 3 }, [done(2, 40, 10, 10, 10), done(9, 40, 10, 10, 10)]],
    ['peso do corpo', plan, [done(2, null, 10, 10, 10), done(9, null, 10, 10, 10)]],
    ['um treino só', plan, [done(2, 40, 10, 10, 10)]],
    ['faltou série', plan, [done(2, 40, 10, 10), done(9, 40, 10, 10, 10)]],
    ['não bateu a meta', plan, [done(2, 40, 10, 10, 10), done(9, 40, 10, 9, 10)]],
    ['cargas diferentes entre os treinos', plan, [done(2, 40, 10, 10, 10), done(9, 37.5, 10, 10, 10)]],
    [
      'cargas diferentes entre as séries',
      plan,
      [{ daysAgo: 2, sets: [...done(2, 40, 10, 10).sets, { reps: 10, weight: 42.5 }] }, done(9, 40, 10, 10, 10)],
    ],
    ['passaria de 1000 kg', plan, [done(2, 999, 10, 10, 10), done(9, 999, 10, 10, 10)]],
  ])('não sugere: %s', (_, planned, history) => {
    expect(suggestLoad(planned, history)).toBeNull()
  })
})

describe('recorde e evolução', () => {
  it('no empate fica o mais antigo, e peso do corpo conta repetições', () => {
    expect(record([done(2, 40, 8), done(9, 40, 8), done(16, 35, 12)])).toEqual({ daysAgo: 9, reps: 8, weight: 40 })
    expect(record([done(2, null, 12, 15), done(9, null, 14)])).toEqual({ daysAgo: 2, reps: 15, weight: null })
    expect(record([])).toBeNull()
  })

  it('não mistura quilos com repetições no mesmo exercício', () => {
    // Um dia sem carga (20 repetições) não vira recorde nem ponto da evolução em quilos.
    const history = [done(2, null, 20), done(9, 30, 8), { daysAgo: 16, sets: [...done(0, 20, 10).sets, ...done(0, null, 25).sets] }]
    expect(unitOf(history)).toBe('kg')
    expect(record(history)).toEqual({ daysAgo: 9, reps: 8, weight: 30 })
    expect(evolution(history)).toEqual([
      { daysAgo: 16, value: 20 },
      { daysAgo: 9, value: 30 },
    ])
    expect(unitOf([done(2, null, 12)])).toBe('reps')
  })

  it('mostra o melhor de cada dia, dos 12 mais recentes, em ordem de data', () => {
    const history = Array.from({ length: 14 }, (_, i) => done(i * 3, 50 - i, 10))
    const points = evolution(history)

    expect(points).toHaveLength(12)
    expect(points[0]).toEqual({ daysAgo: 33, value: 39 })
    expect(points.at(-1)).toEqual({ daysAgo: 0, value: 50 })
  })
})

describe('ritmo', () => {
  it('é a duração dividida pela distância', () => {
    expect(pace(30, 5)).toBe('6:00 /km')
    expect(pace(45, 6.2)).toBe('7:15 /km')
    expect(pace(30, 0)).toBeNull()
    expect(pace(30, Number.NaN)).toBeNull()
  })
})
