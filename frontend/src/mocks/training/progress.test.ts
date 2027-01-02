import { describe, expect, it } from 'vitest'
import { level, LIFT_RATIOS, liftRank, personalMark, totalXp, trails, weekOf, type Session } from './progress'

const day = (date: string, weight: number, reps = 10) => ({ date, sets: [{ reps, weight }] })
const weigh = (date: string, kg: number) => ({ date, kg })
const bench = LIFT_RATIOS['Supino reto']
const rankOf = (...args: Parameters<typeof liftRank>) => liftRank(...args)?.index

describe('XP e nível', () => {
  const run = (date: string, completed = false): Session => ({ date, kind: 'Corrida', completed })

  it('a semana vai de segunda a domingo', () => {
    expect(weekOf('2027-01-03')).toBe('2026-12-28') // domingo
    expect(weekOf('2027-01-04')).toBe('2027-01-04')
  })

  it('o sexto registro da semana não dá XP, e a semana seguinte recomeça', () => {
    const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09'].map((d) => run(d))

    expect(totalXp(week)).toBe(500)
    expect(totalXp([...week, run('2027-01-11', true)])).toBe(620)
  })

  it('um nível a cada 600 XP', () => {
    expect(level(599)).toEqual({ level: 1, into: 599 })
    expect(level(1300)).toEqual({ level: 3, into: 100 })
  })

  it('a trilha conta sessões, por grupo e por esporte', () => {
    const squat: Session = {
      date: '2027-01-04',
      kind: 'Musculação',
      exercises: [{ name: 'Agachamento', group: 'Pernas', sets: [] }],
    }
    const list = trails([...Array.from({ length: 8 }, () => squat), run('2027-01-05')])

    expect(list.find((t) => t.name === 'Pernas')).toMatchObject({ sessions: 8, level: 2 })
    expect(list.find((t) => t.name === 'Corrida')).toMatchObject({ sessions: 1, level: 1 })
  })
})

describe('rank', () => {
  // 45 kg × 10 = 60 kg de 1RM: 0,75 de um corpo de 80 kg.
  it('sobe pela 1RM estimada dividida pelo peso', () => {
    expect(rankOf(bench, [day('2027-01-02', 45)], [weigh('2027-01-01', 80)])).toBe(1)
    expect(rankOf(bench, [day('2027-01-02', 44)], [weigh('2027-01-01', 80)])).toBe(0)
  })

  it('sem peso não há rank; com o peso informado depois, vale o melhor que já havia', () => {
    expect(liftRank(bench, [day('2027-01-02', 45)], [])).toBeNull()
    expect(rankOf(bench, [day('2027-01-02', 45)], [weigh('2027-02-01', 80)])).toBe(1)
  })

  it('emagrecer não promove', () => {
    const history = [day('2027-01-02', 44)]
    expect(rankOf(bench, history, [weigh('2027-01-01', 80), weigh('2027-01-10', 70)])).toBe(0)
    // Nem com uma melhor nova: o divisor segue sendo o maior peso desde a última promoção.
    const better = [...history, day('2027-01-12', 44.5)]
    expect(rankOf(bench, better, [weigh('2027-01-01', 80), weigh('2027-01-10', 70)])).toBe(0)
  })

  it('engordar e emagrecer não promove', () => {
    const weighings = [weigh('2027-01-01', 80), weigh('2027-01-05', 90), weigh('2027-01-08', 78)]
    expect(rankOf(bench, [day('2027-01-02', 44), day('2027-01-10', 45)], weighings)).toBe(0)
  })

  it('não cai quando o peso sobe', () => {
    const history = [day('2027-01-02', 45), day('2027-01-20', 46)]
    expect(rankOf(bench, history, [weigh('2027-01-01', 80), weigh('2027-01-10', 100)])).toBe(1)
  })

  it('só séries de 1 a 10 repetições contam', () => {
    expect(liftRank(bench, [day('2027-01-02', 80, 11)], [weigh('2027-01-01', 80)])).toBeNull()
  })
})

describe('marca pessoal', () => {
  it('compara o melhor com o das três primeiras sessões', () => {
    const history = [day('2027-01-01', 20), day('2027-01-02', 22), day('2027-01-03', 21), day('2027-01-04', 30)]
    expect(personalMark(history)).toEqual({ unit: 'kg', base: 22 * (4 / 3), best: 40 })
  })

  it('sessão sem 1RM válida não vira "0 kg" num exercício com carga', () => {
    const history = [
      { date: '2027-01-01', sets: [{ reps: 20, weight: null }] },
      { date: '2027-01-02', sets: [{ reps: 15, weight: 10 }] },
      day('2027-01-03', 15),
    ]
    expect(personalMark(history)).toEqual({ unit: 'kg', base: 20, best: 20 })
    expect(personalMark(history.slice(1, 2))).toBeNull()
  })

  it('com peso do corpo, vale o recorde de repetições', () => {
    const history = [{ date: '2027-01-01', sets: [{ reps: 14, weight: null }] }]
    expect(personalMark(history)).toEqual({ unit: 'reps', base: 14, best: 14 })
  })
})
