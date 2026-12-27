import { describe, expect, it } from 'vitest'
import { smoothPath } from './chart-paths'

type Point = [number, number]

/** Cada trecho `C` como [início, controle 1, controle 2, fim]. */
function segments(path: string): Point[][] {
  const numbers = (text: string) => text.split(/[ ,]+/).filter(Boolean).map(Number)
  const [move, ...curves] = path.split('C')
  let [x, y] = numbers(move.slice(1))
  return curves.map((curve) => {
    const [ax, ay, bx, by, cx, cy] = numbers(curve)
    const segment: Point[] = [[x, y], [ax, ay], [bx, by], [cx, cy]]
    ;[x, y] = [cx, cy]
    return segment
  })
}

/** Uma curva de Bézier nunca sai da faixa dos seus pontos de controle: basta conferi-los. */
function expectNoOvershoot(path: string) {
  for (const [start, first, second, end] of segments(path)) {
    const low = Math.min(start[1], end[1])
    const high = Math.max(start[1], end[1])
    for (const [, y] of [first, second]) {
      expect(y).toBeGreaterThanOrEqual(low)
      expect(y).toBeLessThanOrEqual(high)
    }
  }
}

describe('smoothPath', () => {
  // No SVG o y cresce para baixo: aqui 100 é o zero do gráfico.
  const chart = (values: number[]): Point[] => values.map((value, i) => [i * 10, 100 - value])

  it('não desce abaixo de zero em volta de um dia de gasto isolado', () => {
    const path = smoothPath(chart([0, 0, 90, 0, 0]))
    expect(segments(path)).toHaveLength(4)
    expectNoOvershoot(path)
  })

  it('não faz o acumulado cair entre dois dias', () => {
    expectNoOvershoot(smoothPath(chart([10, 10, 60, 60, 61, 95])))
  })

  it('não desenha linha com menos de dois pontos', () => {
    expect(smoothPath([])).toBe('')
    expect(smoothPath([[0, 0]])).toBe('')
  })
})
