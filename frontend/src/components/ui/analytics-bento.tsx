/**
 * Analytics Bento: quatro cards (tendência, ondas por dia, categorias, sazonalidade).
 * SVG puro, sem biblioteca de gráficos.
 *
 * Componente original: "Analytics Bento", de vasnev.art (21st.dev), https://vasnev.art
 * Adaptado para este projeto:
 *   - sem "use client" (não é Next) e sem <style> embutido (o CSS está em index.css);
 *   - números e textos em pt-BR (Intl + prop `labels`), nenhum texto fixo em inglês;
 *   - delta com semântica de GASTO: subiu = vermelho/seta para cima; caiu = verde/seta para baixo;
 *   - cores vêm de tokens CSS (var(--...)), não de hex soltos;
 *   - card B é genérico (duas ondas, eixo por dia) e os tooltips mostram o dia do mês;
 *   - um terceiro conjunto opcional de ondas (`extra`), para contas de outras instituições;
 *   - mês com um dia só (dia 1º) desenha o ponto, e período sem gasto diz isso no treemap;
 *   - o radar parte do zero (o original partia do menor mês, e zero parecia quase metade);
 *   - acessibilidade: tiles do treemap são texto de verdade, seletor de ano é radiogroup.
 * Nenhum cálculo financeiro acontece aqui: o componente só formata e desenha o que recebe.
 */
import * as React from 'react'
import { deltaSemantics, makeFormatters, type Formatters } from '@/lib/format'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/*  Tipos                                                              */
/* ------------------------------------------------------------------ */

type Point = { label: string; value: number }

/** Textos do componente (pt-BR vêm do chamador; o componente não tem idioma próprio). */
export type BentoLabels = {
  trendSeries: string // "Acumulado"
  day: (day: number) => string // "Dia 12"
  currentPeriod: string // "este mês"
  previousPeriods: string // "Meses anteriores"
  share: string // "Participação"
  spent: string // "Gasto"
  noData: string // "Sem dados"
  yearSelector: string // "Ano"
  increase: string // "aumento" (só leitor de tela)
  decrease: string // "queda"
  unchanged: string // "sem variação"
  trendAria: (from: string, to: string) => string
  wavesAria: (names: string) => string
  categoriesAria: (title: string, period: string) => string
  radarAria: (year: string) => string
}

export type WaveSet = {
  label: string
  /** [início, fim] do gradiente da linha */
  colors: [string, string]
  /** valores dos dias 1..n do período corrente (pode ser mais curto que `days`) */
  current: number[]
  /** períodos anteriores, do mais recente ao mais antigo */
  previous: number[][]
}

export type AnalyticsBentoProps = Omit<React.ComponentPropsWithoutRef<'div'>, 'children'> & {
  locale?: string
  currency?: string
  labels: BentoLabels
  trend: {
    label: string
    value: number
    /** variação em pontos percentuais (2.5 = +2,5%); null = sem comparação */
    delta: number | null
    note?: React.ReactNode
    caption?: string
    series: Point[]
  }
  waves: {
    label: string
    value: number
    delta: number | null
    note?: React.ReactNode
    /** dias do mês (eixo X) */
    days: number
    up?: WaveSet
    down?: WaveSet
    /** desenhado para baixo, junto de `down`, com cor própria */
    extra?: WaveSet
  }
  categories: {
    title: string
    /** índice do período aberto no começo (padrão: o primeiro) */
    initialPeriod?: number
    /** `color` e `ink` aceitam qualquer cor CSS, inclusive var(--cat-1) */
    groups: { id: string; name: string; color: string; ink: string }[]
    periods: { label: string; total: number; delta: number | null; compare: string }[]
    /** um valor por período, na mesma ordem de `periods` */
    items: { name: string; group: string; values: number[] }[]
    table?: { columns: string[]; rows: { label: string; values: string[] }[] }
  }
  seasonality: {
    title: string
    axis: string[]
    years: {
      label: string
      /** 12 posições; null = mês sem dados */
      values: (number | null)[]
      stats: { label: string; value: number; delta: number | null; note: string }[]
      rows: { label: string; value: string }[]
    }[]
  }
  colors?: { trend?: [string, string]; radar?: string }
  fontFamily?: string
  monoFamily?: string
  /** O selo "by vasnev.art" sob a grade. */
  credit?: boolean
}

/* ------------------------------------------------------------------ */
/*  Utilidades                                                         */
/* ------------------------------------------------------------------ */

const ease = (t: number) => 1 - Math.pow(1 - t, 3)

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function useReducedMotion() {
  return React.useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  )
}

function useSize() {
  const ref = React.useRef<HTMLDivElement>(null)
  const [size, setSize] = React.useState({ w: 0, h: 0 })
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      const h = Math.round(entry.contentRect.height)
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

/** Curva suave por pontos (Catmull-Rom convertida em béziers cúbicos). */
function smooth(points: [number, number][]) {
  const n = points.length
  if (n < 2) return ''
  const at = (i: number) => points[Math.max(0, Math.min(n - 1, i))]
  let d = `M${points[0][0]},${points[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    const k = 0.18
    d += `C${p1[0] + (p2[0] - p0[0]) * k},${p1[1] + (p2[1] - p0[1]) * k} ${p2[0] - (p3[0] - p1[0]) * k},${p2[1] - (p3[1] - p1[1]) * k} ${p2[0]},${p2[1]}`
  }
  return d
}

function CountUp({
  value,
  format,
  duration = 1100,
}: {
  value: number
  format: (n: number) => string
  duration?: number
}) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const from = React.useRef(0)
  const reduced = useReducedMotion()
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced) {
      el.textContent = format(value)
      from.current = value
      return
    }
    const start = from.current
    const t0 = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / duration)
      const v = start + (value - start) * ease(t)
      el.textContent = format(v)
      from.current = v
      if (t < 1) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [value, format, duration, reduced])
  // Valor final já no HTML inicial: leitor de tela e testes enxergam o número certo.
  return <span ref={ref}>{format(value)}</span>
}

/* ------------------------------------------------------------------ */
/*  Tooltip                                                            */
/* ------------------------------------------------------------------ */

type Tip = { title: string; rows: { label: string; value: string; color?: string }[] }
type TipApi = { show: (x: number, y: number, tip: Tip) => void; hide: () => void }
type TipRef = { current: TipApi | null }

function Tooltip({ mono, api: apiRef }: { mono: string; api: TipRef }) {
  const [tip, setTip] = React.useState<(Tip & { x: number; y: number }) | null>(null)
  const [pos, setPos] = React.useState({ l: 0, t: 0 })
  const box = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    apiRef.current = { show: (x, y, t) => setTip({ ...t, x, y }), hide: () => setTip(null) }
    return () => {
      apiRef.current = null
    }
  }, [apiRef])
  React.useLayoutEffect(() => {
    if (!tip || !box.current) return
    const r = box.current.getBoundingClientRect()
    let l = tip.x + 14
    let t = tip.y - r.height - 12
    if (l + r.width > window.innerWidth - 8) l = tip.x - r.width - 14
    if (t < 8) t = tip.y + 16
    setPos({ l, t })
  }, [tip])
  return (
    <div
      ref={box}
      role="tooltip"
      aria-hidden={!tip}
      className={cn(
        'pointer-events-none fixed z-50 whitespace-nowrap rounded-xl border border-border bg-popover/95 px-2.5 py-2 text-xs text-popover-foreground shadow-lg backdrop-blur-md transition-opacity duration-150',
        tip ? 'opacity-100' : 'opacity-0',
      )}
      style={{ left: pos.l, top: pos.t }}
    >
      {tip && (
        <>
          <div className="mb-1 text-muted-foreground">{tip.title}</div>
          {tip.rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                {row.color && (
                  <i
                    className="inline-block size-2 rounded-[2px]"
                    style={{ background: row.color }}
                  />
                )}
                {row.label}
              </span>
              <b
                className="font-medium"
                style={{ fontFamily: mono, fontVariantNumeric: 'tabular-nums' }}
              >
                {row.value}
              </b>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Peças compartilhadas                                               */
/* ------------------------------------------------------------------ */

function Arrow({ down }: { down: boolean }) {
  return (
    <svg
      viewBox="0 0 12 12"
      className={cn('size-[11px]', down && 'rotate-180')}
      aria-hidden="true"
    >
      <path
        d="M6 10.5V1.5M2 5.5l4-4 4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Variação de gasto: subiu = vermelho + seta para cima; caiu = verde + seta para baixo. */
function Delta({
  value,
  f,
  labels,
  className,
}: {
  value: number | null
  f: Formatters
  labels: BentoLabels
  className?: string
}) {
  if (value === null) return null
  const { direction, tone } = deltaSemantics(value)
  const word =
    direction === 'up' ? labels.increase : direction === 'down' ? labels.decrease : labels.unchanged
  return (
    <span
      className={cn(
        'inline-flex items-center gap-[3px] font-semibold tracking-[-0.02em]',
        tone === 'good' && 'text-positive',
        tone === 'bad' && 'text-negative',
        tone === 'neutral' && 'text-muted-foreground',
        className,
      )}
    >
      {direction !== 'flat' && <Arrow down={direction === 'down'} />}
      {f.percent(Math.abs(value))}
      <span className="sr-only"> ({word})</span>
    </span>
  )
}

function Card({ className, children, ...rest }: React.ComponentPropsWithoutRef<'section'>) {
  return (
    <section
      className={cn(
        'relative min-w-0 overflow-hidden rounded-[28px] border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6',
        className,
      )}
      {...rest}
    >
      {children}
    </section>
  )
}

/** Seletor segmentado (radiogroup): setas movem a seleção, Tab entra/sai do grupo. */
function Segmented({
  items,
  value,
  onChange,
  label,
}: {
  items: string[]
  value: number
  onChange: (index: number) => void
  label: string
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])
  const [thumb, setThumb] = React.useState({ x: 0, w: 0 })
  React.useLayoutEffect(() => {
    const button = refs.current[value]
    if (button) setThumb({ x: button.offsetLeft, w: button.offsetWidth })
  }, [value, items])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = (value + step + items.length) % items.length
    onChange(next)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="relative inline-grid h-11 auto-cols-fr grid-flow-col rounded-[12px] bg-muted p-[3px]"
    >
      <div
        aria-hidden="true"
        className="absolute bottom-[3px] top-[3px] rounded-[9px] bg-background shadow-sm ring-1 ring-border transition-[transform,width] duration-300 [transition-timing-function:cubic-bezier(.2,.9,.25,1)]"
        style={{ width: thumb.w, transform: `translateX(${thumb.x - 3}px)`, left: 3 }}
      />
      {items.map((item, i) => (
        <button
          key={item}
          ref={(el) => {
            refs.current[i] = el
          }}
          role="radio"
          type="button"
          aria-checked={i === value}
          tabIndex={i === value ? 0 : -1}
          onClick={() => onChange(i)}
          className={cn(
            'relative z-10 min-w-11 rounded-[9px] px-3.5 text-[13px] font-medium tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
            i === value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {item}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  A: linha de tendência (gasto acumulado)                            */
/* ------------------------------------------------------------------ */

function TrendChart({
  series,
  caption,
  colors,
  f,
  labels,
  mono,
  tip,
}: {
  series: Point[]
  caption?: string
  colors: [string, string]
  f: Formatters
  labels: BentoLabels
  mono: string
  tip: TipRef
}) {
  const [ref, { w: W, h: H }] = useSize()
  const reduced = useReducedMotion()
  const [drawn, setDrawn] = React.useState(false)
  const [hover, setHover] = React.useState<number | null>(null)
  const id = React.useId().replace(/:/g, '')
  React.useEffect(() => {
    if (!W) return
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)))
    return () => cancelAnimationFrame(raf)
  }, [W])

  const empty = series.length === 0
  const vals = series.map((s) => s.value)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = hi - lo || 1
  const raw = span / 4
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw
  const mn = lo - span * 0.45
  const mx = hi + span * 0.08
  const top = 30
  const bot = 14
  const Y = (v: number) => top + (1 - (v - mn) / (mx - mn)) * (H - top - bot)
  const ticks: number[] = []
  if (!empty) for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(v)
  const P = vals.map((v, i) => [14 + (i / Math.max(1, vals.length - 1)) * (W - 66), Y(v)] as [number, number])
  const d = W && !empty ? smooth(P) : ''
  const last = P[P.length - 1]

  const move = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGRectElement).ownerSVGElement!.getBoundingClientRect()
    const i = Math.max(
      0,
      Math.min(vals.length - 1, Math.round(((e.clientX - r.left - 14) / (W - 66)) * (vals.length - 1))),
    )
    setHover(i)
    tip.current?.show(r.left + P[i][0], r.top + P[i][1], {
      title: series[i].label,
      rows: [{ label: labels.trendSeries, value: f.moneyExact(vals[i]), color: colors[1] }],
    })
  }

  return (
    <div
      ref={ref}
      className="relative min-h-[150px] flex-1 overflow-hidden rounded-[18px] border border-border bg-muted/40 dark:bg-muted/30"
    >
      {caption && (
        <div className="pointer-events-none absolute left-3 top-2.5 text-[11px] tracking-[-0.01em] text-muted-foreground">
          {caption}
        </div>
      )}
      {W > 0 && !empty && (
        <svg
          width={W}
          height={H}
          className="block"
          role="img"
          aria-label={labels.trendAria(f.moneyExact(vals[0]), f.moneyExact(vals[vals.length - 1]))}
        >
          <defs>
            <linearGradient id={`${id}l`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" style={{ stopColor: colors[0] }} />
              <stop offset="1" style={{ stopColor: colors[1] }} />
            </linearGradient>
            <linearGradient id={`${id}a`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style={{ stopColor: colors[1], stopOpacity: 0.22 }} />
              <stop offset="1" style={{ stopColor: colors[1], stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`${id}m`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
              <stop offset="1" stopColor="#fff" stopOpacity="1" />
            </linearGradient>
            <mask id={`${id}k`}>
              <rect width={W} height={H} fill={`url(#${id}m)`} />
            </mask>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={0} x2={W} y1={Y(v)} y2={Y(v)} className="stroke-border" strokeWidth={1} />
              <text
                x={W - 10}
                y={Y(v) - 5}
                textAnchor="end"
                fontSize={10}
                className="fill-muted-foreground"
                style={{ fontFamily: mono }}
              >
                {f.compact(v)}
              </text>
            </g>
          ))}
          {d && <path d={`${d}L${last[0]},${H}L${P[0][0]},${H}Z`} fill={`url(#${id}a)`} mask={`url(#${id}k)`} />}
          <path
            d={d}
            pathLength={1}
            fill="none"
            stroke={`url(#${id}l)`}
            strokeWidth={2.5}
            strokeLinecap="round"
            style={{
              strokeDasharray: 1,
              strokeDashoffset: drawn || reduced ? 0 : 1,
              transition: reduced ? 'none' : 'stroke-dashoffset 1.4s cubic-bezier(.3,.8,.2,1) .2s',
            }}
          />
          <circle cx={last[0]} cy={last[1]} r={4.5} style={{ fill: colors[1] }} className="stroke-card" strokeWidth={2} />
          {hover !== null && (
            <>
              <line x1={P[hover][0]} x2={P[hover][0]} y1={0} y2={H} className="stroke-muted-foreground/50" strokeWidth={1} />
              <circle cx={P[hover][0]} cy={P[hover][1]} r={4.5} style={{ fill: colors[1] }} className="stroke-card" strokeWidth={2} />
            </>
          )}
          <rect
            width={W}
            height={H}
            fill="transparent"
            onPointerMove={move}
            onPointerLeave={() => {
              setHover(null)
              tip.current?.hide()
            }}
          />
        </svg>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  B: duas ondas por dia do mês (uma para cima, outra para baixo)      */
/* ------------------------------------------------------------------ */

type Wave = { values: number[]; dir: -1 | 1; k: number; g: 'u' | 'd' | 'e' }

function WavesChart({
  days,
  up,
  down,
  extra,
  f,
  labels,
  tip,
  mono,
}: {
  days: number
  up?: WaveSet
  down?: WaveSet
  extra?: WaveSet
  f: Formatters
  labels: BentoLabels
  tip: TipRef
  mono: string
}) {
  const [ref, { w: W, h: H }] = useSize()
  const reduced = useReducedMotion()
  const id = React.useId().replace(/:/g, '')
  const paths = React.useRef<(SVGPathElement | null)[]>([])
  const [hover, setHover] = React.useState<number | null>(null)

  const sets = React.useMemo<Wave[]>(
    () => [
      ...(up ? [up.current, ...up.previous].map((values, k): Wave => ({ values: values.slice(0, days), dir: -1, k, g: 'u' })) : []),
      ...(down ? [down.current, ...down.previous].map((values, k): Wave => ({ values: values.slice(0, days), dir: 1, k, g: 'd' })) : []),
      ...(extra ? [extra.current, ...extra.previous].map((values, k): Wave => ({ values: values.slice(0, days), dir: 1, k, g: 'e' })) : []),
    ],
    [up, down, extra, days],
  )
  const max = Math.max(1, ...sets.flatMap((s) => s.values))
  const pad = 18
  const mid = H / 2 - 4
  const amp = Math.max(10, H / 2 - 26)
  const X = (i: number) => pad + 6 + (i / Math.max(1, days - 1)) * (W - 2 * pad - 12)

  React.useEffect(() => {
    if (!W || !H) return
    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      const t = (now - t0) / 1000
      const grow = reduced ? 1 : ease(Math.min(1, t / 1.3))
      sets.forEach((s, j) => {
        const breathe = reduced ? 1 : 1 + Math.sin(t * 1.2 + s.k * 0.9) * 0.035
        const pts = s.values.map(
          (v, i) => [X(i), mid + s.dir * (3 + (v / max) * amp * grow * breathe)] as [number, number],
        )
        paths.current[j]?.setAttribute('d', smooth(pts))
      })
      if (!reduced) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
    // X, mid e amp derivam de W, H e days, que já estão nas dependências.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H, sets, reduced, max, days])

  const move = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGRectElement).ownerSVGElement!.getBoundingClientRect()
    const i = Math.max(
      0,
      Math.min(days - 1, Math.round(((e.clientX - r.left - pad - 6) / (W - 2 * pad - 12)) * (days - 1))),
    )
    const rows: Tip['rows'] = []
    for (const set of [up, down, extra]) {
      if (set && set.current[i] !== undefined) rows.push({ label: set.label, value: f.moneyExact(set.current[i]), color: set.colors[1] })
    }
    if (!rows.length) {
      setHover(null)
      tip.current?.hide()
      return
    }
    setHover(i)
    tip.current?.show(r.left + X(i), r.top + 12, {
      title: `${labels.day(i + 1)} · ${labels.currentPeriod}`,
      rows,
    })
  }

  const dayTicks = [1, 5, 10, 15, 20, 25, 30].filter((d) => d <= days)
  const names = [up?.label, down?.label, extra?.label].filter(Boolean).join(' × ')

  return (
    <div
      ref={ref}
      className="relative min-h-[160px] flex-1 overflow-hidden rounded-[18px] border border-border bg-muted/40 dark:bg-muted/30"
    >
      {W > 0 && (
        <svg width={W} height={H} className="block" role="img" aria-label={labels.wavesAria(names)}>
          <defs>
            {(['u', 'd', 'e'] as const).map((g) => {
              const set = { u: up, d: down, e: extra }[g]
              return set ? (
                <linearGradient key={g} id={`${id}${g}`} x1="0" x2="1" y1="0" y2="0">
                  <stop offset=".1" style={{ stopColor: set.colors[0] }} />
                  <stop offset=".9" style={{ stopColor: set.colors[1] }} />
                </linearGradient>
              ) : null
            })}
          </defs>
          {Array.from({ length: 9 }, (_, i) => 10 + ((H - 28) * i) / 8).map((y) => (
            <g key={y} className="stroke-muted-foreground/50">
              <line x1={8} x2={14} y1={y} y2={y} strokeWidth={1} />
              <line x1={W - 14} x2={W - 8} y1={y} y2={y} strokeWidth={1} />
            </g>
          ))}
          <line x1={pad + 6} x2={W - pad - 6} y1={mid} y2={mid} className="stroke-border" strokeWidth={1} />
          {dayTicks.map((day) => (
            <text
              key={day}
              x={X(day - 1)}
              y={H - 6}
              textAnchor="middle"
              fontSize={10}
              className="fill-muted-foreground"
              style={{ fontFamily: mono }}
            >
              {day}
            </text>
          ))}
          {sets.map((s, j) => (
            <path
              key={`${s.g}${s.k}`}
              ref={(el) => {
                paths.current[j] = el
              }}
              fill="none"
              stroke={`url(#${id}${s.g})`}
              strokeWidth={s.k === 0 ? 2.5 : 1.6}
              strokeLinecap="round"
              opacity={s.k === 0 ? 1 : s.k === 1 ? 0.55 : 0.3}
            />
          ))}
          {hover !== null && (
            <line x1={X(hover)} x2={X(hover)} y1={4} y2={H - 16} className="stroke-muted-foreground/60" strokeWidth={1} />
          )}
          <rect
            width={W}
            height={H}
            fill="transparent"
            onPointerMove={move}
            onPointerLeave={() => {
              setHover(null)
              tip.current?.hide()
            }}
          />
        </svg>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  C: treemap de categorias                                           */
/* ------------------------------------------------------------------ */

type Rect = { name: string; group: string; v: number; x: number; y: number; w: number; h: number }

function squarify(
  items: { name: string; group: string; v: number }[],
  x: number,
  y: number,
  w: number,
  h: number,
): Rect[] {
  const total = items.reduce((a, b) => a + b.v, 0) || 1
  const scale = (w * h) / total
  const out: Rect[] = []
  let rest = items.map((i) => ({ ...i, a: i.v * scale }))
  const worst = (row: typeof rest, len: number) => {
    const s = row.reduce((a, b) => a + b.a, 0)
    const mx = Math.max(...row.map((r) => r.a))
    const mn = Math.min(...row.map((r) => r.a))
    return Math.max((len * len * mx) / (s * s), (s * s) / (len * len * mn))
  }
  while (rest.length) {
    const len = Math.min(w, h)
    const row = [rest[0]]
    let i = 1
    while (i < rest.length && worst([...row, rest[i]], len) <= worst(row, len)) row.push(rest[i++])
    rest = rest.slice(i)
    const s = row.reduce((a, b) => a + b.a, 0)
    if (w >= h) {
      const cw = s / h
      let cy = y
      for (const r of row) {
        const rh = r.a / cw
        out.push({ ...r, x, y: cy, w: cw, h: rh })
        cy += rh
      }
      x += cw
      w -= cw
    } else {
      const rh = s / w
      let cx = x
      for (const r of row) {
        const rw = r.a / rh
        out.push({ ...r, x: cx, y, w: rw, h: rh })
        cx += rw
      }
      y += rh
      h -= rh
    }
  }
  return out
}

function TileIcon() {
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 shrink-0" aria-hidden="true">
      <rect x="1" y="1" width="12" height="12" rx="4" fill="currentColor" opacity=".9" />
      <path d="M7 3.6l1 2.4 2.4 1-2.4 1L7 10.4 6 8 3.6 7 6 6z" fill="var(--tile-bg)" />
    </svg>
  )
}

function Treemap({
  data,
  period,
  f,
  labels,
  mono,
  tip,
}: {
  data: AnalyticsBentoProps['categories']
  period: number
  f: Formatters
  labels: BentoLabels
  mono: string
  tip: TipRef
}) {
  const [ref, { w: W, h: H }] = useSize()
  const [placed, setPlaced] = React.useState(false)
  React.useEffect(() => {
    if (!W) return
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setPlaced(true)))
    return () => cancelAnimationFrame(raf)
  }, [W])
  const G = 6
  const items = data.items
    .map((i) => ({ name: i.name, group: i.group, v: i.values[period] ?? 0 }))
    .filter((i) => i.v > 0)
    .sort((a, b) => b.v - a.v)
  const total = items.reduce((a, b) => a + b.v, 0) || 1
  const rects = W && items.length ? squarify(items, 0, 0, W + G, H + G) : []
  const periodLabel = data.periods[period]?.label ?? ''
  return (
    <div
      ref={ref}
      role="list"
      aria-label={labels.categoriesAria(data.title, periodLabel)}
      className="relative mt-1.5 h-[300px] sm:h-[340px]"
    >
      {items.length === 0 && (
        <p className="grid h-full place-items-center rounded-[14px] border border-dashed border-border text-sm text-muted-foreground">
          {labels.noData}
        </p>
      )}
      {rects.map((r) => {
        const g = data.groups.find((x) => x.id === r.group)
        const w = r.w - G
        const h = r.h - G
        const shareValue = (r.v / total) * 100
        const share = f.percent(shareValue)
        const valueText = f.money(r.v)
        const chars = valueText.length
        let fs = Math.min(26, (w - 24 - 58) / (chars * 0.62))
        let showPct = true
        if (fs < 15) {
          showPct = false
          fs = Math.min(26, (w - 24) / (chars * 0.62))
        }
        const tiny = fs < 11 || h < 54 || w < 60
        const showName = h >= 78 && w >= 96
        return (
          <div
            key={r.name}
            role="listitem"
            className="absolute flex flex-col justify-between overflow-hidden rounded-[14px] p-3 transition-[left,top,width,height,filter,background-color] duration-700 [transition-timing-function:cubic-bezier(.2,.9,.25,1)] hover:brightness-[1.08] motion-reduce:transition-none"
            style={{
              left: placed ? r.x : W / 2,
              top: placed ? r.y : H / 2,
              width: placed ? w : 0,
              height: placed ? h : 0,
              background: g?.color,
              color: g?.ink,
              ['--tile-bg' as string]: g?.color,
            }}
            onPointerMove={(e) =>
              tip.current?.show(e.clientX, e.clientY, {
                title: `${periodLabel} · ${g?.name ?? ''}`,
                rows: [
                  { label: r.name, value: valueText, color: g?.color },
                  { label: labels.share, value: share },
                ],
              })
            }
            onPointerLeave={() => tip.current?.hide()}
          >
            <span className="sr-only">
              {r.name}: {valueText}, {share}
            </span>
            <div aria-hidden="true" className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.04em]">
              <TileIcon />
              {showName && <span className="truncate">{r.name}</span>}
            </div>
            {!tiny && (
              <div aria-hidden="true" className="flex items-end justify-between gap-1.5">
                <span
                  className="font-medium leading-[.9] tracking-[-0.04em]"
                  style={{ fontFamily: mono, fontSize: fs, fontVariantNumeric: 'tabular-nums' }}
                >
                  <CountUp value={r.v} format={f.money} duration={900} />
                </span>
                {showPct && (
                  <span
                    className="rounded-md bg-black/80 px-[5px] py-[3px] text-[10px] font-medium tracking-[-0.02em] text-white"
                    style={{ fontFamily: mono }}
                  >
                    {share}
                  </span>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  D: radar de sazonalidade                                           */
/* ------------------------------------------------------------------ */

/** Meses sem dado (null) são preenchidos por interpolação só para fechar a curva; o tooltip diz "sem dados". */
function fillGaps(values: (number | null)[]): number[] {
  const known = values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0)
  if (!known.length) return values.map(() => 0)
  const n = values.length
  return values.map((v, i) => {
    if (v !== null) return v
    let prev = i
    while (values[prev] === null) prev = (prev - 1 + n) % n
    let next = i
    while (values[next] === null) next = (next + 1) % n
    const spanPrev = (i - prev + n) % n
    const spanAll = (next - prev + n) % n || 1
    return (values[prev] as number) + ((values[next] as number) - (values[prev] as number)) * (spanPrev / spanAll)
  })
}

function Radar({
  values,
  axis,
  year,
  color,
  f,
  labels,
  mono,
  tip,
}: {
  values: (number | null)[]
  axis: string[]
  year: string
  color: string
  f: Formatters
  labels: BentoLabels
  mono: string
  tip: TipRef
}) {
  const [ref, { w }] = useSize()
  const reduced = useReducedMotion()
  const line = React.useRef<SVGPathElement>(null)
  const cur = React.useRef<number[] | null>(null)
  const [hover, setHover] = React.useState<number | null>(null)
  const filled = React.useMemo(() => fillGaps(values), [values])
  const N = values.length
  const S = Math.min(w, 420)
  const R = S / 2 - 34
  const C = S / 2
  const ang = (i: number) => -Math.PI / 2 + (i / N) * Math.PI * 2

  /* Um ajuste de Fourier de baixa ordem mantém os lóbulos redondos e uniformes. */
  // A distância do centro é proporcional ao gasto, a partir do zero: mês sem gasto fica no centro.
  const norm = (v: number[]) => {
    const hi = Math.max(...v)
    return v.map((x) => x / (hi || 1))
  }
  const fit = (v: number[]) => {
    const K = Math.min(5, Math.floor(N / 2))
    const co: [number, number][] = []
    for (let k = 0; k <= K; k++) {
      let a = 0
      let b = 0
      v.forEach((x, i) => {
        const th = (i / N) * Math.PI * 2
        a += x * Math.cos(k * th)
        b += x * Math.sin(k * th)
      })
      co.push([(a * (k ? 2 : 1)) / N, (b * (k ? 2 : 1)) / N])
    }
    return (th: number) => co.reduce((r, [a, b], k) => r + a * Math.cos(k * th) + b * Math.sin(k * th), 0)
  }
  const at = (fn: (t: number) => number, th: number): [number, number] => {
    const v = Math.max(0.05, fn(th))
    const a = -Math.PI / 2 + th
    return [C + Math.cos(a) * (R * 0.2 + v * R * 0.8), C + Math.sin(a) * (R * 0.2 + v * R * 0.8)]
  }
  const shape = (v: number[]) => {
    const fn = fit(norm(v))
    let d = ''
    for (let j = 0; j <= 180; j++) {
      const p = at(fn, (j / 180) * Math.PI * 2)
      d += (j ? 'L' : 'M') + p[0].toFixed(2) + ',' + p[1].toFixed(2)
    }
    return d + 'Z'
  }
  const point = (v: number[], i: number) => at(fit(norm(v)), (i / N) * Math.PI * 2)

  React.useEffect(() => {
    if (!S) return
    const from = cur.current ?? filled.map(() => 1)
    const to = filled
    const t0 = performance.now()
    let raf = 0
    const step = (now: number) => {
      const t = reduced ? 1 : ease(Math.min(1, (now - t0) / 900))
      cur.current = from.map((v, i) => v + (to[i] - v) * t)
      line.current?.setAttribute('d', shape(cur.current))
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
    // shape depende de S/R/C, que derivam de S.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filled, S, reduced])

  const move = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGRectElement).ownerSVGElement!.getBoundingClientRect()
    const x = e.clientX - r.left - C
    const y = e.clientY - r.top - C
    if (Math.hypot(x, y) < R * 0.2) {
      setHover(null)
      tip.current?.hide()
      return
    }
    let a = Math.atan2(y, x) + Math.PI / 2
    if (a < 0) a += Math.PI * 2
    const i = Math.round((a / (Math.PI * 2)) * N) % N
    const p = point(filled, i)
    const v = values[i]
    setHover(v === null ? null : i)
    tip.current?.show(r.left + p[0], r.top + p[1], {
      title: `${axis[i]} ${year}`,
      rows: [{ label: labels.spent, value: v === null ? labels.noData : f.moneyExact(v), color }],
    })
  }
  const hp = hover !== null ? point(filled, hover) : null

  return (
    <div ref={ref} className="mx-auto mt-1.5 w-full max-w-[420px]" style={{ height: S || 300 }}>
      {S > 0 && (
        <svg width={S} height={S} className="mx-auto block" role="img" aria-label={labels.radarAria(year)}>
          {[0.33, 0.66, 1].map((k) => (
            <circle key={k} cx={C} cy={C} r={R * k} fill="none" className="stroke-border" strokeWidth={1} />
          ))}
          {axis.map((m, i) => (
            <g key={m}>
              <line
                x1={C + Math.cos(ang(i)) * R * 0.2}
                y1={C + Math.sin(ang(i)) * R * 0.2}
                x2={C + Math.cos(ang(i)) * R}
                y2={C + Math.sin(ang(i)) * R}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={C + Math.cos(ang(i)) * (R + 18)}
                y={C + Math.sin(ang(i)) * (R + 18)}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={11}
                className="fill-muted-foreground"
                style={{ fontFamily: mono }}
              >
                {m}
              </text>
            </g>
          ))}
          <path ref={line} fill="none" strokeWidth={2.5} strokeLinejoin="round" style={{ stroke: color }} />
          <circle cx={C} cy={C} r={R * 0.2} className="fill-card stroke-border" strokeWidth={1} />
          <g transform={`translate(${C - 11} ${C - 11})`} fill="none" className="stroke-muted-foreground" strokeWidth={1.4} strokeLinejoin="round">
            <path d="M11 1.5l8.5 5v9L11 20.5l-8.5-5v-9z M11 1.5v19 M2.5 6.5L19.5 15.5 M19.5 6.5L2.5 15.5" />
          </g>
          {hp && <circle cx={hp[0]} cy={hp[1]} r={4.5} className="stroke-card" strokeWidth={2} style={{ fill: color }} />}
          <rect
            width={S}
            height={S}
            fill="transparent"
            onPointerMove={move}
            onPointerLeave={() => {
              setHover(null)
              tip.current?.hide()
            }}
          />
        </svg>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Selo vasnev.art (crédito do componente de origem; CSS em index.css) */
/* ------------------------------------------------------------------ */

const V_ON = new Set(['0,0', '4,0', '1,1', '3,1', '2,2'])

function VasnevBadge() {
  return (
    <a
      href="https://vasnev.art"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Componente por vasnev.art (abre em nova aba)"
      className="vb-badge"
    >
      <span className="vb-mark" aria-hidden="true">
        {Array.from({ length: 15 }, (_, i) => {
          const x = i % 5
          const y = Math.floor(i / 5)
          return <i key={i} className={V_ON.has(`${x},${y}`) ? 'on' : undefined} style={{ ['--x' as string]: x }} />
        })}
      </span>
      <span>
        <span className="vb-by">por</span> vasnev.art
      </span>
      <svg className="vb-arr" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3.5 8.5l5-5M4.5 3.5h4v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  )
}

/* ------------------------------------------------------------------ */
/*  O bento                                                            */
/* ------------------------------------------------------------------ */

export function AnalyticsBento({
  locale = 'pt-BR',
  currency = 'BRL',
  labels,
  trend,
  waves,
  categories,
  seasonality,
  colors = {},
  fontFamily = 'var(--font-sans)',
  monoFamily = 'var(--font-mono)',
  credit = true,
  className,
  style,
  ...rest
}: AnalyticsBentoProps) {
  const tip = React.useRef<TipApi | null>(null) as TipRef
  const [period, setPeriod] = React.useState(categories.initialPeriod ?? 0)
  const [year, setYear] = React.useState(0)
  const [shown, setShown] = React.useState(false)
  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(raf)
  }, [])

  const f = React.useMemo(() => makeFormatters(locale, currency), [locale, currency])
  const trendColors = colors.trend ?? ['var(--bank-grad-a)', 'var(--bank-grad-b)']
  const radarColor = colors.radar ?? 'var(--bank-accent-ink)'
  const mono: React.CSSProperties = {
    fontFamily: monoFamily,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '-0.04em',
  }
  const safeYear = Math.min(year, seasonality.years.length - 1)
  const Y = seasonality.years[safeYear]
  const enter = (i: number) =>
    cn(
      'transition-[opacity,transform] duration-1000 [transition-timing-function:cubic-bezier(.2,.9,.25,1)] motion-reduce:transition-none',
      shown ? 'translate-y-0 opacity-100' : 'translate-y-3.5 opacity-0',
      ['', 'delay-75', 'delay-150', 'delay-200'][i],
    )
  const hasPrevious = (waves.up?.previous.length ?? 0) > 0 || (waves.down?.previous.length ?? 0) > 0 || (waves.extra?.previous.length ?? 0) > 0

  return (
    <div className={cn('w-full text-foreground', className)} style={{ fontFamily, ...style }} {...rest}>
      <div className="grid grid-cols-12 gap-4">
        {/* A: tendência */}
        <Card className={cn('col-span-12 flex flex-col lg:col-span-5', enter(0))} aria-label={trend.label}>
          <div className="flex flex-1 flex-col gap-5 sm:flex-row">
            <div className="shrink-0">
              <div className="text-[13px] tracking-[-0.01em] text-muted-foreground">{trend.label}</div>
              <div className="mt-2.5 text-[34px] font-medium leading-none sm:text-[40px]" style={mono}>
                <CountUp value={trend.value} format={f.moneyExact} />
                <Delta value={trend.delta} f={f} labels={labels} className="ml-2.5 align-[6px] text-sm" />
              </div>
              {trend.note && <div className="mt-2 text-[13px] tracking-[-0.01em] text-muted-foreground">{trend.note}</div>}
            </div>
            <TrendChart series={trend.series} caption={trend.caption} colors={trendColors} f={f} labels={labels} mono={monoFamily} tip={tip} />
          </div>
        </Card>

        {/* B: ondas por dia */}
        <Card className={cn('col-span-12 flex flex-col lg:col-span-7', enter(1))} aria-label={waves.label}>
          <div className="flex flex-1 flex-col gap-5 sm:flex-row">
            <div className="shrink-0">
              <div className="text-[13px] tracking-[-0.01em] text-muted-foreground">{waves.label}</div>
              <div className="mt-2.5 text-[34px] font-medium leading-none sm:text-[40px]" style={mono}>
                <CountUp value={waves.value} format={f.moneyExact} />
                <Delta value={waves.delta} f={f} labels={labels} className="ml-2.5 align-[6px] text-sm" />
              </div>
              {waves.note && <div className="mt-2 text-[13px] tracking-[-0.01em] text-muted-foreground">{waves.note}</div>}
              <div className="mt-3.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs tracking-[-0.01em] text-muted-foreground">
                {[waves.up, waves.down, waves.extra].map(
                  (set) =>
                    set && (
                      <span key={set.label} className="inline-flex items-center gap-1.5">
                        <i className="h-0.5 w-3.5 rounded-sm" style={{ background: `linear-gradient(90deg,${set.colors[0]},${set.colors[1]})` }} />
                        {set.label}
                      </span>
                    ),
                )}
                {hasPrevious && (
                  <span className="inline-flex items-center gap-1.5">
                    <i className="h-0.5 w-3.5 rounded-sm bg-muted-foreground/50" />
                    {labels.previousPeriods}
                  </span>
                )}
              </div>
            </div>
            <WavesChart days={waves.days} up={waves.up} down={waves.down} extra={waves.extra} f={f} labels={labels} tip={tip} mono={monoFamily} />
          </div>
        </Card>

        {/* C: categorias */}
        <Card className={cn('col-span-12 lg:col-span-7', enter(2))} aria-label={categories.title}>
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="m-0 shrink-0 whitespace-nowrap text-[17px] font-semibold tracking-[-0.02em]">{categories.title}</h2>
            <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs tracking-[-0.01em] text-muted-foreground">
              {categories.groups.map((g) => (
                <span key={g.id} className="inline-flex items-center gap-1.5">
                  <i className="size-2 rounded-[2px]" style={{ background: g.color }} />
                  {g.name}
                </span>
              ))}
            </div>
          </div>
          <div className="my-[18px] grid grid-cols-3 gap-1.5 sm:gap-3">
            {categories.periods.map((p, i) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={i === period}
                onClick={() => setPeriod(i)}
                className="-m-2.5 min-h-11 rounded-[14px] p-2.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[-0.01em]">
                  <i className={cn('size-1.5 rounded-full transition-colors', i === period ? 'bg-bank-ink' : 'bg-muted-foreground/60')} />
                  {p.label}
                </div>
                <div className="mt-1.5 text-lg font-medium leading-none sm:text-[26px]" style={mono}>
                  <CountUp value={p.total} format={f.money} />
                  <Delta value={p.delta} f={f} labels={labels} className="ml-1.5 hidden align-[4px] text-xs sm:inline-flex" />
                </div>
                <div className="mt-1.5 hidden text-xs tracking-[-0.01em] text-muted-foreground sm:block">{p.compare}</div>
              </button>
            ))}
          </div>
          <Treemap data={categories} period={period} f={f} labels={labels} mono={monoFamily} tip={tip} />
          {categories.table && (
            <table className="mt-[18px] w-full border-collapse text-sm">
              <thead>
                <tr>
                  {categories.table.columns.map((h, i) => (
                    <th key={h} scope="col" className={cn('pb-2 text-xs font-medium tracking-[-0.01em] text-muted-foreground', i ? 'text-right' : 'text-left')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {categories.table.rows.map((r) => (
                  <tr key={r.label} className="border-t border-border">
                    <th scope="row" className="py-[11px] text-left font-normal tracking-[-0.01em] text-muted-foreground">
                      {r.label}
                    </th>
                    {r.values.map((v, i) => (
                      <td key={i} className="py-[11px] text-right" style={mono}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {/* D: sazonalidade */}
        <Card className={cn('col-span-12 lg:col-span-5', enter(3))} aria-label={seasonality.title}>
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">{seasonality.title}</h2>
            <Segmented label={labels.yearSelector} items={seasonality.years.map((y) => y.label)} value={safeYear} onChange={setYear} />
          </div>
          <Radar values={Y.values} axis={seasonality.axis} year={Y.label} color={radarColor} f={f} labels={labels} mono={monoFamily} tip={tip} />
          <div className="mt-2 grid grid-cols-2 gap-3">
            {Y.stats.map((s) => (
              <div key={s.label}>
                <div className="text-[13px] tracking-[-0.01em] text-muted-foreground">{s.label}</div>
                <div className="mt-1.5 text-[24px] font-medium leading-none sm:text-[28px]" style={mono}>
                  <CountUp value={s.value} format={f.money} />
                </div>
                <div className="mt-1.5 text-xs text-muted-foreground">
                  <Delta value={s.delta} f={f} labels={labels} className="mr-1.5" />
                  <span style={mono}>{s.note}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3.5">
            {Y.rows.map((r) => (
              <div key={r.label} className="flex justify-between border-t border-border py-[11px] text-sm">
                <span className="tracking-[-0.01em] text-muted-foreground">{r.label}</span>
                <span style={mono}>{r.value}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {credit && (
        <footer className="mt-5 flex justify-end">
          <VasnevBadge />
        </footer>
      )}
      <Tooltip api={tip} mono={monoFamily} />
    </div>
  )
}

export default AnalyticsBento
