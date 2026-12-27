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
