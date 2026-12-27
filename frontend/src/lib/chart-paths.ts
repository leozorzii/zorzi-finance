/** Desenho dos caminhos SVG dos gráficos, em funções puras (dá para testar sem navegador). */

/**
 * Curva suave que passa por todos os pontos, sem inventar valores entre eles.
 *
 * Em cada trecho os dois pontos de controle ficam no meio do caminho na horizontal e na altura das
 * pontas. Como uma curva de Bézier não sai da faixa dos pontos de controle, ela nunca desce abaixo
 * de zero em volta de um gasto isolado nem faz o acumulado cair.
 */
export function smoothPath(points: [number, number][]) {
  if (points.length < 2) return ''
  let d = `M${points[0][0]},${points[0][1]}`
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]
    const [x1, y1] = points[i]
    const middle = (x0 + x1) / 2
    d += `C${middle},${y0} ${middle},${y1} ${x1},${y1}`
  }
  return d
}

/** Miolo do radar (fração do raio): é onde fica o zero. */
export const RADAR_HOLE = 0.2

/**
 * Posição de cada mês no radar, a partir das 12h no sentido horário. A distância do centro é
 * proporcional ao gasto, a partir do zero. Mês sem dado (null) não tem posição.
 */
export function radarPoints(
  values: (number | null)[],
  { center, radius }: { center: number; radius: number },
): ([number, number] | null)[] {
  const max = Math.max(0, ...values.map((value) => value ?? 0)) || 1
  return values.map((value, i) => {
    if (value === null) return null
    const angle = -Math.PI / 2 + (i / values.length) * Math.PI * 2
    const distance = radius * (RADAR_HOLE + (Math.max(0, value) / max) * (1 - RADAR_HOLE))
    return [center + Math.cos(angle) * distance, center + Math.sin(angle) * distance]
  })
}

/**
 * Linhas retas só entre meses vizinhos que têm dado. A volta só fecha quando todos têm: senão o
 * desenho passaria por cima de meses que ainda não chegaram.
 */
export function radarPath(points: ([number, number] | null)[]): string {
  let d = ''
  points.forEach((point, i) => {
    if (!point) return
    d += `${i > 0 && points[i - 1] ? 'L' : 'M'}${point[0]},${point[1]}`
  })
  return points.every(Boolean) && points.length > 1 ? `${d}Z` : d
}
