import type { Meal } from './data'

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

/** A refeição de ontem de horário mais próximo do atual, se estiver a até 3 horas (spec 0104). */
export function nearest(meals: Meal[], now: Date): Meal | undefined {
  const at = now.getHours() * 60 + now.getMinutes()
  const distance = (meal: Meal) => Math.abs(minutes(meal.time) - at)
  const best = [...meals].sort((a, b) => distance(a) - distance(b))[0]
  return best && distance(best) <= 180 ? best : undefined
}
