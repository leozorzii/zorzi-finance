import { describe, expect, it } from 'vitest'
import { nearest } from './yesterday'

const meals = [
  { time: '07:15', text: 'café' },
  { time: '12:35', text: 'almoço' },
]
const at = (hour: number, minute = 0) => nearest(meals, new Date(2027, 0, 1, hour, minute))?.text

describe('ontem neste horário', () => {
  it('escolhe a refeição mais próxima, até 3 horas', () => {
    expect(at(9)).toBe('café')
    expect(at(11)).toBe('almoço')
    expect(at(15, 35)).toBe('almoço')
    expect(at(15, 36)).toBeUndefined()
    expect(at(3)).toBeUndefined()
  })
})
