/** Texto para identificar um lançamento: a descrição do banco ou, se vier vazia, o tipo dele. */
export function describe(description: string, bankType: string | null): string {
  return description.trim() ? description : (bankType ?? 'Sem descrição')
}
