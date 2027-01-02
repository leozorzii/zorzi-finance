// As regras da spec 0101 ("Novo escopo: carga e recordes"), puras. Aqui só calculam sobre dados
// inventados; quando forem ligadas aos treinos de verdade, mudam para `lib/`.

export interface DoneSet {
  reps: number
  /** Quilos; `null` é peso do corpo. */
  weight: number | null
}

export interface Done {
  daysAgo: number
  sets: DoneSet[]
}

export const STEP_KG = 2.5
const MAX_KG = 1000

/**
 * A carga sugerida, ou `null`. `history` vem do mais recente para o mais antigo e só tem os treinos
 * com o exercício; `plan` é o que a ficha prevê (treino livre ou exercício avulso não têm).
 */
export function suggestLoad(plan: { sets: number; reps?: number } | undefined, history: Done[]): number | null {
  if (!plan?.reps || history.length < 2) return null
  const target = plan.reps
  const loads = history.slice(0, 2).flatMap(({ sets }) => {
    const planned = sets.slice(0, plan.sets)
    const hit = planned.length === plan.sets && planned.every((set) => set.reps >= target)
    return hit ? planned.map((set) => set.weight) : [null]
  })
  const load = loads[0]
  if (load === null || loads.some((other) => other !== load)) return null
  return load + STEP_KG > MAX_KG ? null : load + STEP_KG
}

const heaviest = (sets: DoneSet[]) =>
  sets.reduce((best, set) =>
    (set.weight ?? 0) > (best.weight ?? 0) || (set.weight === best.weight && set.reps > best.reps) ? set : best,
  )

/** Uma unidade por exercício: se alguma série dele teve carga, é em quilos; senão, em repetições. */
export function unitOf(history: Done[]): 'kg' | 'reps' {
  return history.some((day) => day.sets.some((set) => set.weight !== null)) ? 'kg' : 'reps'
}

/** Os dias que entram na comparação: em quilos, só as séries com carga (e os dias que têm alguma). */
function comparable(history: Done[]): Done[] {
  if (unitOf(history) === 'reps') return history
  return history
    .map(({ daysAgo, sets }) => ({ daysAgo, sets: sets.filter((set) => set.weight !== null) }))
    .filter((day) => day.sets.length > 0)
}

/** A maior carga (peso do corpo: mais repetições numa série). No empate, fica o mais antigo. */
export function record(history: Done[]): (DoneSet & { daysAgo: number }) | null {
  let best: (DoneSet & { daysAgo: number }) | null = null
  for (const { daysAgo, sets } of [...comparable(history)].sort((a, b) => b.daysAgo - a.daysAgo)) {
    const top = heaviest(sets)
    const value = (set: DoneSet) => set.weight ?? set.reps
    if (!best || value(top) > value(best)) best = { ...top, daysAgo }
  }
  return best
}

/** O melhor de cada um dos últimos 12 dias em que o exercício foi feito, do mais antigo ao mais recente. */
export function evolution(history: Done[]): { daysAgo: number; value: number }[] {
  return [...comparable(history)]
    .sort((a, b) => a.daysAgo - b.daysAgo)
    .slice(0, 12)
    .reverse()
    .map(({ daysAgo, sets }) => {
      const top = heaviest(sets)
      return { daysAgo, value: top.weight ?? top.reps }
    })
}

/** Ritmo em `min:ss /km`. Sem distância, ou com valor que não é positivo, não há ritmo. */
export function pace(minutes: number, km: number): string | null {
  if (!(minutes > 0) || !(km > 0)) return null
  const seconds = Math.round((minutes * 60) / km)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} /km`
}
