import { HomeCard } from './home-card'
import { categoryColors } from '@/lib/category-style'
import { makeFormatters, toNumber } from '@/lib/format'
import type { DashboardResponse } from '@/types/dashboard'

const fmt = makeFormatters()

/** Gasto líquido do mês por categoria, da maior para a menor. */
export function CategoryBars({ data, search, link = true }: { data: DashboardResponse; search: string; link?: boolean }) {
  const colors = new Map(data.categories.groups.map((group) => [group.id, group.color]))
  const items = data.categories.items
    .map((item) => ({ ...item, value: toNumber(item.values.month) }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
  const largest = items[0]?.value ?? 0

  return (
    <HomeCard title="Gasto por categoria" to={link ? `/analise${search}` : undefined} action="Ver gráficos">
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <div className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{item.name}</span>
                <span className="shrink-0 tabular-nums">{fmt.moneyExact(item.value)}</span>
              </div>
              <div aria-hidden className="mt-1 h-2 rounded-full bg-secondary">
                <div
                  className="h-2 rounded-full"
                  style={{
                    width: `${(item.value / largest) * 100}%`,
                    backgroundColor: categoryColors(colors.get(item.group_id), item.name).color,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}
