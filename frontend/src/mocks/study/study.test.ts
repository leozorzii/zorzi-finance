import { describe, expect, it } from 'vitest'
import { sessions, thisWeek, total } from './data'
import { clock, duration } from './format'

describe('estudos fictícios', () => {
  it('não mostram sessão no futuro, e a semana começa na segunda', () => {
    // 4 de janeiro de 2027 é uma segunda-feira.
    const monday = new Date(2027, 0, 4)
    expect(thisWeek(sessions(monday), monday)).toEqual([{ subject: 'calculo', start: '19:00', minutes: 90, daysAgo: 0 }])
    expect(sessions(monday).every((session) => session.daysAgo >= 0)).toBe(true)

    const sunday = new Date(2027, 0, 10)
    expect(total(thisWeek(sessions(sunday), sunday))).toBe(505)
  })

  it('escrevem a duração e o cronômetro', () => {
    expect([duration(0), duration(40), duration(60), duration(90)]).toEqual(['0 h', '40 min', '1 h', '1 h 30'])
    expect(clock(2538)).toBe('00:42:18')
  })
})
