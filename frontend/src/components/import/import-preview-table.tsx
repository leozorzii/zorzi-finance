import { Search } from 'lucide-react'
import { Fragment, useMemo, useRef, useState } from 'react'
import { CategoryBadge, CategoryChipSelect } from '@/components/category-chip'
import { DescriptionText } from '@/components/description-text'
import { controlClass } from '@/components/field'
import { RuleForm } from '@/components/rules/rule-form'
import { displayName } from '@/lib/display-name'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { responsiveTable } from '@/lib/responsive-table'
import { draftRule } from '@/lib/rule-text'
import { matchesSearch } from '@/lib/search'
import { cn } from '@/lib/utils'
import type { Category, ImportPreview, ImportPreviewRow } from '@/types/api'

const fmt = makeFormatters()
const EXCLUDED_KINDS = new Set(['transfer', 'investment', 'pending'])

type Direction = 'all' | 'out' | 'in'

interface Line {
  row: ImportPreviewRow
  category: Category | undefined
  amount: number
  /** Fora de dashboard e metas: transferência, investimento, "a confirmar" e pagamento de fatura. */
  excluded: boolean
  haystack: string
}

function totals(lines: Line[]) {
  let income = 0
  let spending = 0
  for (const { amount } of lines) {
    if (amount > 0) income += amount
    else spending += -amount
  }
  return { income, spending }
}

export function ImportPreviewTable({
  preview,
  categories,
  chosen,
  onChoose,
  onRuleCreated,
}: {
  preview: ImportPreview
  categories: Category[]
  chosen: Record<number, string>
  onChoose: (index: number, categoryId: string) => void
  /** Uma regra nova pode mudar outras linhas: a página refaz a prévia. */
  onRuleCreated: () => void
}) {
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [direction, setDirection] = useState<Direction>('all')
  const [ruleRow, setRuleRow] = useState<number | null>(null) // linha com o formulário de regra aberto
  const ruleRowElement = useRef<HTMLTableRowElement>(null)
  function closeRuleForm() {
    setRuleRow(null)
    ruleRowElement.current?.querySelector('select')?.focus() // o formulário some; o foco volta à linha
  }

  const lines = useMemo<Line[]>(
    () =>
      preview.rows.map((row) => {
        const category = categories.find((item) => item.id === (chosen[row.index] ?? row.category_id))
        return {
          row,
          category,
          amount: toNumber(row.amount),
          excluded: row.is_bill_payment || (category ? EXCLUDED_KINDS.has(category.kind) : false),
          // Busca pelo nome legível, pelo texto original, pelo tipo, pela categoria, valor e data.
          haystack: [
            displayName(row.description, row.bank_type),
            // Texto original sem CNPJ, CPF e números de conta: buscar "99" não pode achar contas.
            row.description.replace(/[\d•./-]{5,}/g, ' '),
            row.bank_type ?? '',
            category?.name ?? '',
            row.amount,
            row.amount.replace('.', ','),
            formatDate(row.date),
          ].join(' '),
        }
      }),
    [preview.rows, categories, chosen],
  )

  const visible = lines.filter(
    (line) =>
      matchesSearch(line.haystack, query) &&
      (!categoryFilter || line.category?.id === categoryFilter) &&
      (direction === 'all' || (direction === 'out' ? line.amount < 0 : line.amount > 0)),
  )
  const isFiltered = visible.length !== lines.length
  const all = totals(lines)
  const shown = totals(visible)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3 rounded-[28px] border border-border bg-card p-4">
        <div className="relative min-w-0 flex-1 basis-56">
          <label htmlFor="preview-search" className="sr-only">
            Buscar lançamento
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id="preview-search"
            type="search"
            placeholder="Buscar por nome, tipo, categoria, valor ou data"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={cn(controlClass, 'pl-9')}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="preview-category" className="text-xs font-medium text-muted-foreground">
            Categoria
          </label>
          <select
            id="preview-category"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className={cn(controlClass, 'min-w-[12rem]')}
          >
            <option value="">Todas as categorias</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="preview-direction" className="text-xs font-medium text-muted-foreground">
            Movimento
          </label>
          <select
            id="preview-direction"
            value={direction}
            onChange={(event) => setDirection(event.target.value as Direction)}
            className={cn(controlClass, 'min-w-[9rem]')}
          >
            <option value="all">Entradas e saídas</option>
            <option value="out">Só saídas</option>
            <option value="in">Só entradas</option>
          </select>
        </div>
        {isFiltered && (
          <button
            type="button"
            className="min-h-11 rounded-full px-3 text-sm text-muted-foreground underline"
            onClick={() => {
              setQuery('')
              setCategoryFilter('')
              setDirection('all')
            }}
          >
            Limpar filtros
          </button>
        )}
      </div>

      <p className="px-2 text-sm text-muted-foreground" aria-live="polite">
        {isFiltered ? (
          <>
            Mostrando <strong className="text-foreground">{visible.length}</strong> de {lines.length} · Entradas{' '}
            {fmt.moneyExact(shown.income)} · Saídas {fmt.moneyExact(shown.spending)}
          </>
        ) : (
          <>
            {lines.length} lançamentos · Entradas {fmt.moneyExact(all.income)} · Saídas{' '}
            {fmt.moneyExact(all.spending)}
          </>
        )}
      </p>

      {visible.length === 0 ? (
        <div role="status" className="rounded-[28px] border border-border bg-card p-6 text-sm text-muted-foreground">
          Nenhum lançamento encontrado para esse filtro.
        </div>
      ) : (
        <div className="rounded-[28px] border border-border bg-card">
          <table role="table" className={responsiveTable.table}>
            <caption className="sr-only">Prévia da importação</caption>
            <thead role="rowgroup" className={responsiveTable.head}>
              <tr role="row" className="border-b border-border">
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Data</th>
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Vence na fatura</th>
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Lançamento</th>
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Categoria</th>
                <th role="columnheader" scope="col" className="px-4 py-3 text-right font-medium">Valor</th>
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Situação</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className={responsiveTable.body}>
              {visible.map(({ row, category, amount, excluded }) => {
                const isDuplicate = row.status === 'duplicate'
                const label = displayName(row.description, row.bank_type)
                const corrected = !isDuplicate && category !== undefined && category.id !== row.category_id
                return (
                  <Fragment key={row.index}>
                  <tr
                    role="row"
                    data-status={row.status}
                    className={cn(responsiveTable.row, isDuplicate && 'opacity-55')}
                  >
                    <td role="cell" className={cn(responsiveTable.cell, 'whitespace-nowrap max-lg:order-3 max-lg:text-xs max-lg:text-muted-foreground')}>
                      {formatDate(row.date)}
                    </td>
                    <td role="cell" className={cn(responsiveTable.cell, 'whitespace-nowrap max-lg:order-4 max-lg:text-right max-lg:text-xs max-lg:text-muted-foreground')}>
                      <span className="lg:hidden">Sai em </span>
                      {formatDate(row.effective_date)}
                    </td>
                    <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-1')}>
                      <DescriptionText
                        description={row.description}
                        bankType={row.bank_type}
                        suffix={
                          row.total_installments ? `${row.installment_number}/${row.total_installments}` : undefined
                        }
                      />
                    </td>
                    <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-5')}>
                      {isDuplicate || row.is_bill_payment || !category ? (
                        <CategoryBadge name={category?.name ?? 'Sem categoria'} color={category?.color ?? 'neutral'} />
                      ) : (
                        <CategoryChipSelect
                          id={`cat-${row.index}`}
                          label={`Categoria de ${label}`}
                          categories={categories}
                          value={category.id}
                          onChange={(value) => onChoose(row.index, value)}
                        />
                      )}
                      {corrected && ruleRow !== row.index && (
                        <button
                          type="button"
                          aria-label={`Criar regra a partir de ${label}`}
                          onClick={(event) => {
                            ruleRowElement.current = event.currentTarget.closest('tr')
                            setRuleRow(row.index)
                          }}
                          className="mt-1 block min-h-9 text-left text-xs font-medium text-bank-ink underline underline-offset-4"
                        >
                          Fazer sempre assim
                        </button>
                      )}
                    </td>
                    <td
                      role="cell"
                      className={cn(
                        responsiveTable.cell,
                        'whitespace-nowrap text-right tabular-nums max-lg:order-2 max-lg:font-medium',
                        amount < 0 ? 'text-negative' : 'text-positive',
                      )}
                    >
                      {fmt.moneyExact(amount)}
                    </td>
                    <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-6 max-lg:self-center max-lg:text-right max-lg:text-xs')}>
                      {isDuplicate ? (
                        <span className="text-muted-foreground">Já importada</span>
                      ) : excluded ? (
                        <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                          Fora dos relatórios
                        </span>
                      ) : (
                        <span>Nova</span>
                      )}
                    </td>
                  </tr>
                  {corrected && ruleRow === row.index && (
                    <tr role="row" className="max-lg:block">
                      <td role="cell" colSpan={6} className="p-3 max-lg:block">
                        <RuleForm
                          key={category.id}
                          initial={draftRule(row, category.id)}
                          categories={categories}
                          onCancel={closeRuleForm}
                          onSaved={() => {
                            closeRuleForm()
                            onRuleCreated()
                          }}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
