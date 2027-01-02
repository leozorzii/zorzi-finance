// Gráficos pequenos em SVG, só para os mocks. Cada ponto tem o valor no `title` (dica do navegador).

interface Point {
  label: string
  value: number
  /** O valor escrito com unidade: `7 h 05`. */
  text: string
}

function Caption({ points }: { points: Point[] }) {
  return (
    <p className="mt-1 flex justify-between gap-2 text-[11px] text-muted-foreground">
      <span>{points[0].label}</span>
      <span>{points.at(-1)!.label}</span>
    </p>
  )
}

const describe = (name: string, points: Point[]) =>
  `${name}: de ${points[0].text} (${points[0].label}) a ${points.at(-1)!.text} (${points.at(-1)!.label})`

export function Bars({ name, points }: { name: string; points: Point[] }) {
  const max = Math.max(...points.map((point) => point.value), 1)
  const width = 300 / points.length
  return (
    <figure className="mt-3">
      <svg viewBox="0 0 300 72" preserveAspectRatio="none" role="img" aria-label={describe(name, points)} className="h-20 w-full">
        {points.map((point, index) => (
          <rect
            key={point.label}
            x={index * width + 1}
            y={72 - (point.value / max) * 72}
            width={width - 2}
            height={(point.value / max) * 72}
            rx={1.5}
            className={index === points.length - 1 ? 'fill-foreground' : 'fill-foreground/35'}
          >
            <title>{`${point.label}: ${point.text}`}</title>
          </rect>
        ))}
      </svg>
      <Caption points={points} />
    </figure>
  )
}

/** Linha entre os valores. A escala começa um pouco abaixo do menor, para a variação aparecer. */
export function Line({ name, points }: { name: string; points: Point[] }) {
  const values = points.map((point) => point.value)
  const min = Math.min(...values) * 0.98
  const max = Math.max(...values)
  const at = (point: Point, index: number) => ({
    x: 6 + (index * 288) / Math.max(points.length - 1, 1),
    y: 66 - ((point.value - min) / (max - min || 1)) * 60,
  })
  return (
    <figure className="mt-3">
      <svg viewBox="0 0 300 72" role="img" aria-label={describe(name, points)} className="w-full">
        <polyline
          points={points.map((point, index) => `${at(point, index).x},${at(point, index).y}`).join(' ')}
          fill="none"
          strokeWidth={2}
          className="stroke-foreground"
        />
        {points.map((point, index) => (
          <circle key={point.label} cx={at(point, index).x} cy={at(point, index).y} r={3.5} className="fill-foreground">
            <title>{`${point.label}: ${point.text}`}</title>
          </circle>
        ))}
      </svg>
      <Caption points={points} />
    </figure>
  )
}
