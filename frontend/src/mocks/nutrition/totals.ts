import type { Meal } from './data'

export const values = ({ kcal, protein }: Omit<Meal, 'time'>) =>
  [kcal !== undefined && `${kcal} kcal`, protein !== undefined && `${protein} g de proteína`].filter(Boolean).join(' · ')

/** "2 refeições · 520 kcal · 31 g de proteína (1 de 2 com valores)". */
export function totals(meals: Meal[]): string {
  const count = meals.length === 1 ? '1 refeição' : `${meals.length} refeições`
  const filled = meals.filter((meal) => meal.kcal !== undefined || meal.protein !== undefined)
  if (filled.length === 0) return count
  const sum = (key: 'kcal' | 'protein') => filled.reduce((total, meal) => total + (meal[key] ?? 0), 0)
  const partial = filled.length < meals.length ? ` (${filled.length} de ${meals.length} com valores)` : ''
  return `${count} · ${values({ text: '', kcal: sum('kcal'), protein: sum('protein') })}${partial}`
}
