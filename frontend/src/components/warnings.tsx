/** Avisos do backend que não impedem a ação (ex.: uma regra quebrada foi ignorada). */
export function Warnings({ items }: { items: string[] }) {
  if (items.length === 0) return null
  return (
    <ul role="status" className="flex flex-col gap-1 rounded-2xl border border-dashed border-negative/50 bg-card px-4 py-3 text-sm">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}
