import type { ImportPreviewRow } from '@/types/api'

/**
 * Monta o `category_overrides` do POST /imports: só as linhas novas cuja categoria escolhida
 * difere da sugerida pelas regras. Chave = índice da linha na prévia; valor = id da categoria.
 */
export function buildCategoryOverrides(
  rows: ImportPreviewRow[],
  chosen: Record<number, string>,
): Record<string, string> {
  const overrides: Record<string, string> = {}
  for (const row of rows) {
    const choice = chosen[row.index]
    if (row.status === 'new' && choice && choice !== row.category_id) {
      overrides[String(row.index)] = choice
    }
  }
  return overrides
}
