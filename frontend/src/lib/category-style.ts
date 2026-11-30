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

/**
 * Cor de uma categoria. O backend manda `tag-N` (um token do tema, ver index.css) ou `neutral`.
 * Sem cor ou com cor desconhecida, a categoria ganha uma etiqueta estável pelo nome: nada fica
 * sem cor. O front nunca usa hex solto.
 */
export function categoryStyle(color: string | null | undefined, name: string): CategoryStyle {
  if (color === 'neutral') return { className: 'bg-secondary text-secondary-foreground' }
  const match = color ? /^tag-(\d{1,2})$/.exec(color) : null
  const index = match && Number(match[1]) >= 1 && Number(match[1]) <= TAG_COUNT ? Number(match[1]) : tagFromName(name)
  return {
    className: '',
    style: { backgroundColor: `var(--tag-${index})`, color: `var(--tag-${index}-ink)` },
  }
}
