import { CategorySelect } from '@/components/field'
import { DescriptionText } from '@/components/description-text'
import { describe } from '@/lib/describe'
import { cn } from '@/lib/utils'
import { formatDate } from '@/lib/format-date'
import { makeFormatters, toNumber } from '@/lib/format'
import type { Category, ImportPreview } from '@/types/api'

const fmt = makeFormatters()

export function ImportPreviewTable({
  preview,
  categories,
  chosen,
  onChoose,
}: {
  preview: ImportPreview
  categories: Category[]
  chosen: Record<number, string>
  onChoose: (index: number, categoryId: string) => void
}) {
  return (
    <div className="overflow-x-auto rounded-[28px] border border-border bg-card">
      <table className="w-full min-w-[760px] text-left text-sm">
        <caption className="sr-only">Prévia da importação</caption>
        <thead className="text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-3 font-medium">Data</th>
            <th scope="col" className="px-4 py-3 font-medium">Vence na fatura</th>
            <th scope="col" className="px-4 py-3 font-medium">Descrição</th>
            <th scope="col" className="px-4 py-3 font-medium">Categoria</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Valor</th>
            <th scope="col" className="px-4 py-3 font-medium">Situação</th>
          </tr>
        </thead>
        <tbody>
          {preview.rows.map((row) => {
            const isDuplicate = row.status === 'duplicate'
            const amount = toNumber(row.amount)
            return (
              <tr
                key={row.index}
                data-status={row.status}
                className={cn('border-b border-border last:border-0', isDuplicate && 'opacity-55')}
              >
                <td className="whitespace-nowrap px-4 py-3">{formatDate(row.date)}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatDate(row.effective_date)}</td>
                <td className="px-4 py-3">
                  <DescriptionText description={row.description} bankType={row.bank_type} />
                  {row.total_installments && (
                    <span className="ml-2 text-muted-foreground">
                      {row.installment_number}/{row.total_installments}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {isDuplicate || row.is_bill_payment ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <CategorySelect
                      id={`cat-${row.index}`}
                      label={`Categoria de ${describe(row.description, row.bank_type)}`}
                      categories={categories}
                      value={chosen[row.index] ?? row.category_id ?? ''}
                      onChange={(value) => onChoose(row.index, value)}
                      allowEmpty={!row.category_id}
                      compact
                    />
                  )}
                </td>
                <td
                  className={cn(
                    'whitespace-nowrap px-4 py-3 text-right tabular-nums',
                    amount < 0 ? 'text-negative' : 'text-positive',
                  )}
                >
                  {fmt.moneyExact(amount)}
                </td>
                <td className="px-4 py-3">
                  {isDuplicate ? (
                    <span className="text-muted-foreground">Já importada</span>
                  ) : row.is_bill_payment ? (
                    <span className="text-muted-foreground">Pagamento de fatura (não é gasto)</span>
                  ) : row.needs_review ? (
                    <span className="rounded-full border border-bank-accent px-2 py-0.5 text-bank-ink">Revisar</span>
                  ) : (
                    <span>Nova</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
