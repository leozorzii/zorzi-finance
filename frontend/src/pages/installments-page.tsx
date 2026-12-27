import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { CategoryBadge } from '@/components/category-chip'
import { DescriptionText } from '@/components/description-text'
import { StateMessage } from '@/components/field'
import { fetchInstallments } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { queryKeys } from '@/lib/query-keys'
import type { UpcomingMonth } from '@/types/api'

const { moneyExact } = makeFormatters()
const money = (value: string) => moneyExact(toNumber(value))
// Em UTC dos dois lados: o mês nunca escorrega por causa do fuso do navegador.
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number)
  return monthName.format(Date.UTC(year, number - 1, 1))
}

export function InstallmentsPage() {
  const installments = useQuery({ queryKey: queryKeys.installments, queryFn: fetchInstallments })

  return (
    <div className="flex flex-col gap-6">
      <header className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Parcelas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          O que você já comprou parcelado e ainda vai cair, pelo mês de vencimento da fatura. É uma previsão feita com
          as faturas importadas: não inclui compras novas e não sabe de antecipações ou cancelamentos.
        </p>
      </header>

      {installments.isPending ? (
        <StateMessage>Carregando parcelas…</StateMessage>
      ) : installments.isError ? (
        <StateMessage tone="error">
          {installments.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void installments.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : (
        <>
          {installments.data.past_due_count > 0 && (
            <StateMessage>
              {installments.data.past_due_count} parcela(s) de faturas já vencidas não aparecem aqui.{' '}
              <Link to="/importar" className="underline">
                Importe as faturas mais recentes
              </Link>{' '}
              para atualizar a previsão.
            </StateMessage>
          )}
          {installments.data.months.some((month) => month.items.some((item) => item.ambiguous)) && (
            <StateMessage>
              Algumas parcelas estão marcadas como “fatura incerta”: as datas importadas não deixam claro em que fatura
              elas caem, e o mês ou o total podem estar errados. Confira no app do banco.
            </StateMessage>
          )}
          {installments.data.months.length === 0 ? (
            <StateMessage>Nenhuma parcela a vencer nas faturas importadas.</StateMessage>
          ) : (
            <>
              <p className="rounded-[28px] border border-border bg-card p-5">
                <span className="block text-sm text-muted-foreground">Estimativa em parcelas a vencer</span>
                <span className="text-3xl font-semibold tabular-nums tracking-[-0.03em]">
                  {money(installments.data.total)}
                </span>
              </p>
              {installments.data.months.map((month) => (
                <MonthSection key={month.month} month={month} />
              ))}
            </>
          )}
        </>
      )}
    </div>
  )
}

function MonthSection({ month }: { month: UpcomingMonth }) {
  const titleId = `parcelas-${month.month}`
  return (
    <section aria-labelledby={titleId} className="rounded-[28px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={titleId} className="m-0 text-[17px] font-semibold tracking-[-0.02em] first-letter:uppercase">
          {monthLabel(month.month)}
        </h2>
        <p className="font-semibold tabular-nums">{money(month.total)}</p>
      </div>
      <ul className="mt-3 divide-y divide-border">
        {month.items.map((item, index) => (
          // Duas compras iguais têm todos os campos iguais: a posição é o que as separa.
          <li key={index} className="flex items-start justify-between gap-3 py-3">
            <div className="flex min-w-0 flex-col items-start gap-1.5 break-words">
              <DescriptionText description={item.description} bankType={null} />
              <span className="text-xs text-muted-foreground">
                Parcela {item.installment_number} de {item.total_installments} · {item.account_name} · vence em{' '}
                {formatDate(item.due_date)}
              </span>
              {item.ambiguous && <span className="text-xs font-medium text-negative">Fatura incerta</span>}
              {item.category_name && <CategoryBadge name={item.category_name} color={item.category_color} />}
            </div>
            <span className="shrink-0 text-sm font-medium tabular-nums">{money(item.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
