import type { CSSProperties } from 'react'

export const TAG_COUNT = 14

export interface CategoryStyle {
  /** Classes Tailwind (só a categoria neutra usa; as demais vão por `style`). */
  className: string
  style?: CSSProperties
}

/** Hash simples e estável do nome, para categorias criadas pelo usuário sem cor definida. */
function tagFromName(name: string): number {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return (hash % TAG_COUNT) + 1
}

/** Número da etiqueta (1 a 14) de uma categoria, ou null se ela for neutra. */
function tagIndex(color: string | null | undefined, name: string): number | null {
  if (color === 'neutral') return null
  const match = color ? /^tag-(\d{1,2})$/.exec(color) : null
  const index = match ? Number(match[1]) : 0
  return index >= 1 && index <= TAG_COUNT ? index : tagFromName(name)
}

/** Par fundo + texto de uma categoria, para gráficos (que precisam da cor, não de uma classe). */
export function categoryColors(color: string | null | undefined, name: string): { color: string; ink: string } {
  const index = tagIndex(color, name)
  return index === null
    ? { color: 'var(--secondary)', ink: 'var(--secondary-foreground)' }
    : { color: `var(--tag-${index})`, ink: `var(--tag-${index}-ink)` }
}

/**
 * Cor de uma categoria. O backend manda `tag-N` (um token do tema, ver index.css) ou `neutral`.
 * Sem cor ou com cor desconhecida, a categoria ganha uma etiqueta estável pelo nome: nada fica
 * sem cor. O front nunca usa hex solto.
 */
export function categoryStyle(color: string | null | undefined, name: string): CategoryStyle {
  const index = tagIndex(color, name)
  if (index === null) return { className: 'bg-secondary text-secondary-foreground' }
  return {
    className: '',
    style: { backgroundColor: `var(--tag-${index})`, color: `var(--tag-${index}-ink)` },
  }
}
