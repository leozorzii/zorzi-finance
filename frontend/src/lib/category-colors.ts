import { TAG_COUNT } from '@/lib/category-style'

// Na ordem dos tokens `--tag-1` a `--tag-14` do index.css.
const NAMES = [
  'Azul',
  'Verde',
  'Âmbar',
  'Vermelho',
  'Violeta',
  'Turquesa',
  'Laranja',
  'Grafite',
  'Rosa',
  'Lima',
  'Azul-claro',
  'Índigo',
  'Marrom',
  'Ciano',
]

/** Cores que dá para escolher: o token que o backend guarda e o nome em pt-BR. */
export const CATEGORY_COLORS = [
  ...Array.from({ length: TAG_COUNT }, (_, index) => ({ token: `tag-${index + 1}`, name: NAMES[index] })),
  { token: 'neutral', name: 'Cinza' },
]
