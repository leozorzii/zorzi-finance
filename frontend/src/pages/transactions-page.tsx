import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { DescriptionText } from '@/components/description-text'
import { CategoryBadge, CategoryChipSelect } from '@/components/category-chip'
import { CategorySelect, Field, StateMessage, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { SegmentedRadio } from '@/components/segmented-radio'
import { NoteInput } from '@/components/transactions/note-input'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { useAccounts, useCategories } from '@/hooks/use-reference-data'
import { fetchTransactions, updateTransactionCategory, updateTransactionNote } from '@/lib/api-client'
import { BASIS_OPTIONS } from '@/lib/date-basis'
import { displayName } from '@/lib/display-name'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDayHeading } from '@/lib/format-date'
import { currentMonth, monthRange } from '@/lib/month-range'
import { invalidateTransactionData, queryKeys } from '@/lib/query-keys'
import { responsiveTable } from '@/lib/responsive-table'
import { cn } from '@/lib/utils'
import type { Transaction, TransactionFilters } from '@/types/api'
import type { DateBasis } from '@/types/dashboard'

const PAGE_SIZE = 50
const fmt = makeFormatters()
const BASIS_HELP: Record<DateBasis, string> = {
  date: 'O mês, a ordem e a data mostrada são os da compra.',
  effective_date: 'O mês, a ordem e a data mostrada são os de caixa: no cartão, o vencimento da fatura.',
}

/** Junta os vizinhos do mesmo dia; a ordem é a que a API mandou. */
function groupByDay(items: Transaction[], basis: DateBasis): [string, Transaction[]][] {
  const days: [string, Transaction[]][] = []
  for (const item of items) {
    const last = days.at(-1)
    if (last && last[0] === item[basis]) last[1].push(item)
    else days.push([item[basis], [item]])
  }
  return days
}

export function TransactionsPage() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const categories = useCategories()

  const [month, setMonth] = useState(currentMonth())
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [search, setSearch] = useState('')
  const [reportScope, setReportScope] = useState<'' | 'excluded' | 'counted'>('')
  const [page, setPage] = useState(0)
  const [filtersOpen, setFiltersOpen] = useState(false)
  // Categoria e nota só são editáveis na linha que a pessoa abrir.
  const [openRow, setOpenRow] = useState('')
  const q = useDebouncedValue(search, 300)
  // Como no painel, a visão fica no endereço (?visao=caixa): dá para recarregar e salvar.
  const [params, setParams] = useSearchParams()
  const basis: DateBasis = params.get('visao') === 'caixa' ? 'effective_date' : 'date'

  function changeBasis(next: DateBasis) {
    setPage(0)
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === 'effective_date') updated.set('visao', 'caixa')
        else updated.delete('visao')
        return updated
      },
      { replace: true },
    )
  }

  const activeFilters = [accountId, categoryId, reportScope, basis === 'effective_date'].filter(Boolean).length
  const range = monthRange(month)
  const filters: TransactionFilters = {
    accountId: accountId || undefined,
    categoryId: categoryId || undefined,
    dateFrom: range?.from,
    dateTo: range?.to,
    basis,
    q: q.trim() || undefined,
    excludeFromReports: reportScope === '' ? undefined : reportScope === 'excluded',
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  }

  const list = useQuery({
    queryKey: queryKeys.transactions(filters),
    // A visão vai junto da resposta: enquanto o filtro novo carrega, as linhas antigas seguem agrupadas por ela.
    queryFn: async () => ({ ...(await fetchTransactions(filters)), basis: filters.basis }),
    placeholderData: keepPreviousData,
  })

  const changeCategory = useMutation({
    mutationFn: ({ id, category }: { id: string; category: string }) =>
      updateTransactionCategory(id, category || null),
    onSuccess: () => invalidateTransactionData(queryClient),
  })

  // A nota digitada fica aqui, por lançamento, até o servidor confirmar: fechar a linha desmonta o campo.
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [failedNotes, setFailedNotes] = useState<string[]>([])
  const setNoteDraft = (id: string, note: string | null) =>
    setNoteDrafts((drafts) => {
      const next = { ...drafts }
      if (note === null) delete next[id]
      else next[id] = note
      return next
    })
  const changeNote = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      updateTransactionNote(id, note.trim() || null),
    onMutate: ({ id }) => setFailedNotes((ids) => ids.filter((other) => other !== id)),
    onError: (_error, { id }) => setFailedNotes((ids) => [...ids, id]),
    onSuccess: (_saved, { id, note }) => {
      // Se a pessoa seguiu digitando, o rascunho novo continua.
      setNoteDrafts((drafts) => {
        if (drafts[id] !== note) return drafts
        const next = { ...drafts }
        delete next[id]
        return next
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.transactionsAll })
    },
  })

  // Qualquer mudança de filtro volta para a primeira página.
  const withReset = (setter: (value: string) => void) => (value: string) => {
    setter(value)
    setPage(0)
  }

  const total = list.data?.total ?? 0
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1)
  const accountName = (id: string) => accounts.data?.find((account) => account.id === id)?.name ?? '—'

  return (
    <div className="flex flex-col gap-6">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Lançamentos</h1>
          <Link to="/importar" className={primaryButtonClass}>
            Importar CSV
          </Link>
        </div>
      </header>

      <form
        className="grid grid-cols-2 items-end gap-x-3 gap-y-4 rounded-[28px] border border-border bg-card p-4 sm:p-6 lg:grid-cols-[2fr_1fr_auto]"
        onSubmit={(event) => event.preventDefault()}
        aria-label="Filtros"
      >
        <Field label="Buscar" htmlFor="filter-search">
          <input
            id="filter-search"
            type="search"
            placeholder="Nome, tipo ou nota"
            className={controlClass}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
          />
        </Field>
        <Field label="Mês" htmlFor="filter-month">
          <input
            id="filter-month"
            type="month"
            className={controlClass}
            value={month}
            onChange={(event) => withReset(setMonth)(event.target.value)}
          />
        </Field>
        <button
          type="button"
          className={cn(ghostButtonClass, 'col-span-2 gap-2 lg:col-span-1')}
          aria-expanded={filtersOpen}
          aria-controls="more-filters"
          onClick={() => setFiltersOpen((value) => !value)}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          Filtros{activeFilters > 0 && ` (${activeFilters})`}
        </button>

        <div
          id="more-filters"
          className={cn(
            'col-span-2 grid-cols-2 gap-x-3 gap-y-4 border-t border-border pt-4 lg:col-span-3 lg:grid-cols-3',
            filtersOpen ? 'grid' : 'hidden',
          )}
        >
        <Field label="Conta" htmlFor="filter-account">
          <select
            id="filter-account"
            className={controlClass}
            value={accountId}
            onChange={(event) => withReset(setAccountId)(event.target.value)}
          >
            <option value="">Todas as contas</option>
            {accounts.data?.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Categoria" htmlFor="filter-category">
          <CategorySelect
            id="filter-category"
            label="Categoria"
            categories={categories.data ?? []}
            value={categoryId}
            onChange={withReset(setCategoryId)}
            allowEmpty
            emptyLabel="Todas as categorias"
          />
        </Field>
        <Field label="Relatórios" htmlFor="filter-scope">
          <select
            id="filter-scope"
            className={controlClass}
            value={reportScope}
            onChange={(event) => {
              setReportScope(event.target.value as '' | 'excluded' | 'counted')
              setPage(0)
            }}
          >
            <option value="">Todos os lançamentos</option>
            <option value="counted">Só os que entram nos relatórios</option>
            <option value="excluded">Fora dos relatórios (transferência, investimento, a confirmar)</option>
          </select>
        </Field>
        <div className="col-span-2 lg:col-span-3">
          <SegmentedRadio legend="Filtrar o mês pela" options={BASIS_OPTIONS} value={basis} onChange={changeBasis} />
          <p className="mt-2 text-xs text-muted-foreground">{BASIS_HELP[basis]}</p>
        </div>
        </div>
      </form>

      {changeCategory.isError && <StateMessage tone="error">{changeCategory.error.message}</StateMessage>}
      {changeNote.isError && <StateMessage tone="error">{changeNote.error.message}</StateMessage>}

      {list.isPending ? (
        <StateMessage>Carregando lançamentos…</StateMessage>
      ) : list.isError ? (
        <StateMessage tone="error">
          {list.error.message}{' '}
          <button type="button" className="underline" onClick={() => void list.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : list.data.items.length === 0 ? (
        <StateMessage>
          {accountId || categoryId || reportScope || q.trim()
            ? 'Nenhum lançamento para esses filtros.'
            : `Nenhum lançamento ${month ? 'neste mês' : 'ainda'}. Traga os do banco em “Importar CSV”.`}
        </StateMessage>
      ) : (
        <>
          <section
            aria-label="Totais do filtro"
            aria-busy={list.isPlaceholderData}
            className="rounded-[28px] border border-border bg-card p-4 sm:px-6"
          >
            {/* Enquanto o filtro novo não responde, estes números ainda são do anterior. */}
            {list.isPlaceholderData && (
              <p role="status" className="mb-2 text-xs font-medium text-muted-foreground">
                Atualizando…
              </p>
            )}
            <dl className={`flex flex-wrap gap-x-8 gap-y-2 ${list.isPlaceholderData ? 'opacity-50' : ''}`}>
              <div>
                <dt className="text-xs text-muted-foreground">Lançamentos</dt>
                <dd className="text-lg font-semibold tabular-nums">{total}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Entradas</dt>
                <dd className="text-lg font-semibold tabular-nums text-positive">
                  {fmt.moneyExact(toNumber(list.data.total_in))}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Saídas</dt>
                <dd className="text-lg font-semibold tabular-nums text-negative">
                  {fmt.moneyExact(toNumber(list.data.total_out))}
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">
              Soma tudo o que o filtro encontra, inclusive o que fica fora dos relatórios.
            </p>
          </section>
        <div className="rounded-[28px] border border-border bg-card" aria-busy={list.isFetching}>
          <table role="table" className={responsiveTable.table}>
            <caption className="sr-only">Lançamentos</caption>
            <thead role="rowgroup" className={responsiveTable.head}>
              <tr role="row" className="border-b border-border">
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Descrição</th>
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Conta</th>
                <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Categoria e nota</th>
                <th role="columnheader" scope="col" className="px-4 py-3 text-right font-medium">Valor</th>
              </tr>
            </thead>
            {/* Um bloco por dia. Sem soma por dia: uma página pode cortar o dia no meio. */}
            {groupByDay(list.data.items, list.data.basis ?? basis).map(([day, items]) => (
              <tbody key={day} role="rowgroup" className={responsiveTable.body}>
                <tr role="row" className="border-b border-border max-lg:block">
                  <th
                    role="rowheader"
                    scope="rowgroup"
                    colSpan={4}
                    className="px-4 pb-1 pt-4 text-left text-xs font-medium text-muted-foreground max-lg:block"
                  >
                    {formatDayHeading(day)}
                  </th>
                </tr>
                {items.map((transaction) => {
                  const amount = toNumber(transaction.amount)
                  const name = displayName(transaction.description, transaction.bank_type)
                  const category = categories.data?.find((item) => item.id === transaction.category_id)
                  const expanded = openRow === transaction.id
                  return (
                    <Fragment key={transaction.id}>
                      <tr role="row" className={cn(responsiveTable.row, expanded && 'border-b-0')}>
                        <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-1')}>
                          <DescriptionText description={transaction.description} bankType={transaction.bank_type} />
                          {transaction.total_installments && (
                            <span className="mr-2 text-muted-foreground">
                              {transaction.installment_number}/{transaction.total_installments}
                            </span>
                          )}
                          {transaction.exclude_from_reports && (
                            <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                              Fora dos relatórios
                            </span>
                          )}
                          {failedNotes.includes(transaction.id) && !expanded && (
                            <span className="block text-xs text-negative">Nota não salva</span>
                          )}
                          {transaction.note && !expanded && (
                            <span className="line-clamp-1 break-all text-xs text-muted-foreground">
                              Nota: {transaction.note}
                            </span>
                          )}
                        </td>
                        <td role="cell" className={cn(responsiveTable.cell, 'text-muted-foreground max-lg:order-4 max-lg:self-center max-lg:text-right max-lg:text-xs')}>
                          {accountName(transaction.account_id)}
                        </td>
                        <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-3')}>
                          <button
                            type="button"
                            className="flex min-h-11 items-center gap-2"
                            aria-expanded={expanded}
                            aria-label={`Categoria e nota: ${name}`}
                            onClick={() => setOpenRow(expanded ? '' : transaction.id)}
                          >
                            <CategoryBadge name={category?.name ?? 'Sem categoria'} color={category ? category.color : 'neutral'} />
                            <ChevronDown aria-hidden className={cn('size-4', expanded && 'rotate-180')} />
                          </button>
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
                      </tr>
                      {expanded && (
                        <tr role="row" className="border-b border-border max-lg:block">
                          <td role="cell" colSpan={4} className="px-4 pb-4 pt-1 max-lg:block">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <CategoryChipSelect
                                id={`tx-${transaction.id}`}
                                label={`Categoria de ${name}`}
                                categories={categories.data ?? []}
                                value={transaction.category_id ?? ''}
                                onChange={(value) => changeCategory.mutate({ id: transaction.id, category: value })}
                                allowEmpty
                              />
                              <div className="min-w-0 sm:flex-1">
                                <NoteInput
                                  id={`note-${transaction.id}`}
                                  label={`Nota de ${name}`}
                                  value={transaction.note ?? ''}
                                  onSave={(note) => changeNote.mutate({ id: transaction.id, note })}
                                  unsaved={noteDrafts[transaction.id]}
                                  onDraft={(note) => setNoteDraft(transaction.id, note)}
                                />
                                {failedNotes.includes(transaction.id) && noteDrafts[transaction.id] !== undefined && (
                                  <button
                                    type="button"
                                    className="min-h-11 text-sm underline"
                                    onClick={() =>
                                      changeNote.mutate({ id: transaction.id, note: noteDrafts[transaction.id] })
                                    }
                                  >
                                    Tentar salvar a nota
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            ))}
          </table>
        </div>
        </>
      )}

      {total > PAGE_SIZE && (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-4">
          <button
            type="button"
            className={ghostButtonClass}
            disabled={page === 0}
            onClick={() => setPage((current) => current - 1)}
          >
            Anterior
          </button>
          <span className="text-sm text-muted-foreground">
            Página {page + 1} de {lastPage + 1} · {total} lançamentos
          </span>
          <button
            type="button"
            className={ghostButtonClass}
            disabled={page >= lastPage}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima
          </button>
        </nav>
      )}

      <Link to="/revisar#faturas" className={cn(ghostButtonClass, 'self-start')}>
        Ligar pagamentos de fatura
      </Link>
    </div>
  )
}
