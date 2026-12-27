import type { ImportPreviewRow } from '@/types/api'

/**
 * Monta o `category_overrides` do POST /imports: toda escolha feita à mão em linha nova, mesmo que
 * coincida com a sugestão (criar uma regra refaz a prévia e a sugestão passa a ser a escolha). É
 * assim que o backend sabe que a categoria é do usuário e não a troca ao reaplicar regras.
 * Chave = índice da linha na prévia; valor = id da categoria.
 */
export function buildCategoryOverrides(
  rows: ImportPreviewRow[],
  chosen: Record<number, string>,
): Record<string, string> {
  const overrides: Record<string, string> = {}
  for (const row of rows) {
    const choice = chosen[row.index]
    if (row.status === 'new' && choice) {
      overrides[String(row.index)] = choice
    }
  }
  return overrides
}
