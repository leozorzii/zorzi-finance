// Tudo inventado.
export interface Meal {
  time: string
  text: string
  kcal?: number
  protein?: number
}

export const TODAY: Meal[] = [
  { time: '12:40', text: 'arroz, feijão e frango', kcal: 520, protein: 31 },
  { time: '07:10', text: 'café com leite e pão' },
]

/** Dias anteriores: quantos dias atrás e as refeições, em ordem de horário. */
export const PAST: { days: number; meals: Meal[] }[] = [
  {
    days: 1,
    meals: [
      { time: '07:15', text: 'café com leite e pão' },
      { time: '12:35', text: 'arroz, feijão e frango', kcal: 520, protein: 31 },
      { time: '16:00', text: 'banana com aveia', kcal: 180, protein: 5 },
      { time: '20:10', text: 'sopa de legumes' },
    ],
  },
  {
    days: 2,
    meals: [
      { time: '12:50', text: 'marmita', kcal: 610, protein: 38 },
      { time: '16:00', text: 'iogurte com banana', kcal: 210, protein: 9 },
    ],
  },
]

export const FAVORITES: Omit<Meal, 'time'>[] = [
  { text: 'café com leite e pão' },
  { text: 'iogurte com banana', kcal: 210, protein: 9 },
  { text: 'marmita', kcal: 610, protein: 38 },
]

export const RECENT = ['omelete', 'salada com atum']
