/** Minúsculas e sem acentos, para buscar "farmacia" e achar "FARMÁCIA". */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Todas as palavras da busca precisam aparecer em algum lugar do texto (qualquer ordem). */
export function matchesSearch(haystack: string, query: string): boolean {
  const words = normalizeSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return true
  const text = normalizeSearch(haystack)
  return words.every((word) => text.includes(word))
}
