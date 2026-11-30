/**
 * Mostra a descrição original do banco. Quando o banco não manda descrição (ex.: "Pagamento de
 * fatura"), mostra o tipo do lançamento, em estilo mais discreto, sem inventar texto.
 */
export function DescriptionText({
  description,
  bankType,
}: {
  description: string
  bankType: string | null
}) {
  if (description.trim()) return <>{description}</>
  return <span className="italic text-muted-foreground">{bankType ?? 'Sem descrição'}</span>
}
