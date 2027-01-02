import type { Meal } from './data'

export const values = ({ kcal, protein }: Omit<Meal, 'time'>) =>
  [kcal !== undefined && `${kcal} kcal`, protein !== undefined && `${protein} g de proteína`].filter(Boolean).join(' · ')

/**
 * "3 refeições · 700 kcal (em 2 de 3) · proteína —". Cada nutriente soma só o que é conhecido: sem valor não é
 * zero, e a soma parcial diz de quantas refeições saiu.
 */
export function totals(meals: Meal[]): string {
  const count = meals.length === 1 ? '1 refeição' : `${meals.length} refeições`
  const part = (key: 'kcal' | 'protein', unit: string, missing: string) => {
    const known = meals.flatMap((meal) => meal[key] ?? [])
    if (known.length === 0) return `${missing} —`
    const sum = known.reduce((total, value) => total + value, 0)
    const partial = known.length < meals.length ? ` (em ${known.length} de ${meals.length})` : ''
    return `${sum} ${unit}${partial}`
  }
  return [count, part('kcal', 'kcal', 'calorias'), part('protein', 'g de proteína', 'proteína')].join(' · ')
}
