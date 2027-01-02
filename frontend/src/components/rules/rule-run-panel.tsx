import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { useRef, useState } from 'react'
import { CategoryBadge } from '@/components/category-chip'
import { ConfirmButton } from '@/components/confirm-button'
import { DescriptionText } from '@/components/description-text'
import { StateMessage, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { Warnings } from '@/components/warnings'
import { applyRuleRun, fetchRuleRunPreview, fetchRuleRuns, undoRuleRun } from '@/lib/api-client'
import { displayName } from '@/lib/display-name'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate, formatDateTime } from '@/lib/format-date'
import { invalidateTransactionData, queryKeys } from '@/lib/query-keys'
import { groupChanges, preselected, toChoices, type ChangeGroup } from '@/lib/rule-run-groups'
import type { Category, RuleRunPreview } from '@/types/api'
import { ItemActions } from '@/components/item-actions'

const fmt = makeFormatters()

/** Leva as regras de hoje para o que já foi importado: prévia, aplicar só o marcado e desfazer. */
export function RuleRunPanel({ categories }: { categories: Category[] }) {
  const queryClient = useQueryClient()
  const runs = useQuery({ queryKey: queryKeys.ruleRuns, queryFn: fetchRuleRuns })
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null) // recebe o foco quando o botão usado some
  const preview = useQuery({
    queryKey: queryKeys.ruleRunPreview,
    queryFn: fetchRuleRunPreview,
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  })

  const undo = useMutation({
    mutationFn: undoRuleRun,
    onSuccess: ({ restored, skipped }) => {
      setNotice(
        `${restored} lançamento(s) voltaram à categoria anterior.` +
          (skipped ? ` ${skipped} ficaram como estão, porque mudaram depois.` : ''),
      )
      heading.current?.focus()
      invalidateTransactionData(queryClient)
    },
  })

  return (
    <section aria-labelledby="reaplicar" className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 ref={heading} tabIndex={-1} id="reaplicar" className="m-0 text-lg font-semibold tracking-[-0.02em] outline-none">
            Aplicar ao que já foi importado
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Mudar uma regra só vale para as próximas importações. Aqui você vê o que mudaria no histórico, escolhe o que
            aceitar e pode desfazer depois. O que você categorizou à mão nunca é tocado.
          </p>
        </div>
        {!open && (
          <button
            type="button"
            className={ghostButtonClass}
            onClick={() => {
              setNotice(null)
              setOpen(true)
              heading.current?.focus()
            }}
          >
            Ver o que mudaria
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-2xl bg-secondary px-4 py-3 text-sm">
          {notice}
        </p>
      )}
      {undo.isError && <StateMessage tone="error">{undo.error.message}</StateMessage>}

      {open && preview.isPending && <StateMessage>Comparando as regras com o histórico…</StateMessage>}
      {open && preview.isError && <StateMessage tone="error">{preview.error.message}</StateMessage>}
      {open && preview.data && (
        <PreviewSelection
          key={preview.dataUpdatedAt} // prévia nova = seleção nova
          preview={preview.data}
          categories={categories}
          onClose={() => {
            setOpen(false)
            heading.current?.focus()
          }}
          onRefresh={() => void preview.refetch()}
          onApplied={(changed) => {
            setOpen(false)
            heading.current?.focus()
            setNotice(`${changed} lançamento(s) mudaram de categoria.`)
            invalidateTransactionData(queryClient)
          }}
        />
      )}

      {runs.data && runs.data.length > 0 && (
        <div>
          <h3 className="m-0 text-sm font-medium">Aplicações anteriores</h3>
          <ul className="mt-2 flex flex-col">
            {runs.data.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-2 text-sm">
                <span>
                  {formatDateTime(run.created_at)} · {run.changed} lançamento(s)
                </span>
                <ItemActions item={`aplicação de ${formatDateTime(run.created_at)}`}>
                  <ConfirmButton
                    label="Desfazer"
                    ariaLabel={`Desfazer aplicação de ${formatDateTime(run.created_at)}`}
                    question="Voltar às categorias anteriores?"
                    confirmLabel="Sim, desfazer"
                    disabled={undo.isPending}
                    onConfirm={() => undo.mutate(run.id)}
                  />
                </ItemActions>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function PreviewSelection({
  preview,
  categories,
  onClose,
  onRefresh,
  onApplied,
}: {
  preview: RuleRunPreview
  categories: Category[]
  onClose: () => void
  onRefresh: () => void
  onApplied: (changed: number) => void
}) {
  const [selected, setSelected] = useState(() => preselected(preview.changes))
  const apply = useMutation({
    mutationFn: () => applyRuleRun(toChoices(preview.changes, selected)),
    onSuccess: (run) => onApplied(run.changed),
  })
  const groups = groupChanges(preview.changes)
  const hasUnknown = groups.some((group) => !group.originKnown)

  function toggle(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <Warnings items={preview.warnings} />
      {groups.length === 0 ? (
        <StateMessage>O histórico já está de acordo com as regras de hoje.</StateMessage>
      ) : (
        <>
          {hasUnknown && (
            <p className="rounded-2xl border border-dashed border-border px-4 py-3 text-sm">
              Os grupos desmarcados são de antes desta versão, quando o app ainda não anotava quem escolheu a categoria.
              Confira antes de marcar: alguma pode ter sido escolhida por você.
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {groups.map((group) => (
              <GroupItem key={group.key} group={group} categories={categories} selected={selected} onToggle={toggle} />
            ))}
          </ul>
        </>
      )}
      {preview.protected > 0 && (
        <p className="text-sm text-muted-foreground">
          {preview.protected} lançamento(s) ficariam diferentes, mas você escolheu a categoria deles: não entram aqui.
        </p>
      )}
      {apply.isError && (
        <StateMessage tone="error">
          {apply.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={onRefresh}>
            Gerar a prévia de novo
          </button>
        </StateMessage>
      )}
      <div className="flex flex-wrap gap-2">
        {groups.length > 0 && (
          <button
            type="button"
            className={primaryButtonClass}
            disabled={selected.size === 0 || apply.isPending}
            onClick={() => apply.mutate()}
          >
            {apply.isPending ? 'Aplicando…' : `Aplicar a ${selected.size} lançamento(s)`}
          </button>
        )}
        <button type="button" className={ghostButtonClass} onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  )
}

function GroupItem({
  group,
  categories,
  selected,
  onToggle,
}: {
  group: ChangeGroup
  categories: Category[]
  selected: ReadonlySet<string>
  onToggle: (ids: string[], on: boolean) => void
}) {
  const find = (id: string | null) => categories.find((item) => item.id === id)
  const from = find(group.fromCategoryId)
  const to = find(group.toCategoryId)
  const ids = group.changes.map((change) => change.transaction_id)
  const count = ids.filter((id) => selected.has(id)).length
  const title = `${from?.name ?? 'Sem categoria'} para ${to?.name ?? '?'}`
  return (
    <li className="rounded-2xl border border-border p-3">
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          aria-label={`${title}, ${ids.length} lançamento(s)`}
          checked={count === ids.length}
          ref={(element) => {
            if (element) element.indeterminate = count > 0 && count < ids.length
          }}
          onChange={(event) => onToggle(ids, event.target.checked)}
          className="size-5 shrink-0 accent-[var(--bank-accent-ink)]"
        />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
          <CategoryBadge name={from?.name ?? 'Sem categoria'} color={from?.color ?? 'neutral'} />
          <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
          <CategoryBadge name={to?.name ?? '?'} color={to?.color ?? 'neutral'} />
          <span className="text-muted-foreground">
            {ids.length} · {group.ruleName ? `regra ${group.ruleName}` : 'nenhuma regra casa mais'}
          </span>
        </div>
      </div>
      <details className="mt-1 pl-8 text-sm">
        <summary className="min-h-9 cursor-pointer py-2 text-muted-foreground">Ver lançamentos</summary>
        <ul className="flex flex-col gap-1">
          {group.changes.map((change) => (
            <li key={change.transaction_id}>
              <label className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-3 py-1.5">
                <input
                  type="checkbox"
                  aria-label={`${displayName(change.description, change.bank_type)}, ${formatDate(change.date)}`}
                  checked={selected.has(change.transaction_id)}
                  onChange={(event) => onToggle([change.transaction_id], event.target.checked)}
                  className="size-4 accent-[var(--bank-accent-ink)]"
                />
                <DescriptionText description={change.description} bankType={change.bank_type} />
                <span className="text-right tabular-nums">
                  {fmt.moneyExact(toNumber(change.amount))}
                  <span className="block text-xs text-muted-foreground">{formatDate(change.date)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </details>
    </li>
  )
}
