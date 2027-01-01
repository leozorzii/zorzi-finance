import type { Ring, weekRings } from '@/lib/workout-rings'

const SIZE = 120
const STROKE = 11
const GAP = 2

const RINGS = [
  { key: 'strength', label: 'Musculação', color: 'var(--training-ring-strength)' },
  { key: 'activity', label: 'Atividade', color: 'var(--training-ring-activity)' },
  { key: 'today', label: 'Hoje', color: 'var(--training-ring-today)' },
] as const

function Arc({ ring, radius, color }: { ring: Ring; radius: number; color: string }) {
  const around = 2 * Math.PI * radius
  const share = ring.planned ? Math.min(1, ring.done / ring.planned) : 0
  const circle = { cx: SIZE / 2, cy: SIZE / 2, r: radius, fill: 'none', strokeWidth: STROKE }
  return (
    <>
      <circle {...circle} stroke="var(--training-ring-track)" />
      {share > 0 && (
        <circle
          {...circle}
          stroke={color}
          strokeLinecap="round"
          strokeDasharray={`${around * share} ${around}`}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          className="motion-safe:transition-[stroke-dasharray] motion-safe:duration-500"
        />
      )}
    </>
  )
}

/** Anéis concêntricos com o número em texto ao lado (a cor nunca é a única informação). */
export function RingsCard({ rings }: { rings: ReturnType<typeof weekRings> }) {
  return (
    <section
      aria-label="Resumo da semana"
      className="flex flex-col gap-4 rounded-3xl bg-[var(--training-card)] p-4 text-[var(--training-card-ink)]"
    >
      <div className="flex items-center gap-4">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="shrink-0">
          {RINGS.map(({ key, color }, index) => (
            <Arc key={key} ring={rings[key]} color={color} radius={(SIZE - STROKE) / 2 - index * (STROKE + GAP)} />
          ))}
        </svg>
        <dl className="flex flex-col gap-2 text-sm">
          {RINGS.map(({ key, label, color }) => (
            <div key={key} className="flex items-center gap-2">
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: color }} />
              <dt className="text-[var(--training-card-muted)]">{label}</dt>
              <dd className="font-semibold tabular-nums">{rings[key].text}</dd>
            </div>
          ))}
        </dl>
      </div>
      {rings.list.length > 0 && (
        <ul aria-label="Lista de hoje" className="flex flex-col gap-1 text-sm">
          {rings.list.map((item) => (
            <li key={item.name} className="flex justify-between gap-3">
              <span>{item.name}</span>
              <span className="tabular-nums text-[var(--training-card-muted)]">{item.status}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
