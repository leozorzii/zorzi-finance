import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { groupByPayment } from '@/hooks/use-review-queue'
import { ConfirmButton } from '@/components/confirm-button'
import { StateMessage, ghostButtonClass } from '@/components/field'
import { fetchBillPayments, linkBillPayment, unlinkBillPayment } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { queryKeys } from '@/lib/query-keys'
import type { PaymentSide, PaymentSuggestion } from '@/types/api'

const { moneyExact } = makeFormatters()
const money = (value: string) => moneyExact(toNumber(value))

/** As sugestões sem dúvida: um só candidato, que também não serve para outro pagamento. */
function singlePairs(suggestions: PaymentSuggestion[]): PaymentSuggestion[] {
  const uses = new Map<string, number>()
  for (const { receipt } of suggestions) uses.set(receipt.transaction_id, (uses.get(receipt.transaction_id) ?? 0) + 1)
  return groupByPayment(suggestions)
    .filter(([first, ...rest]) => rest.length === 0 && !first.ambiguous && uses.get(first.receipt.transaction_id) === 1)
    .map(([first]) => first)
}

/** Sugestões, pares ligados e pagamentos sem par. */
export function BillPaymentsPanel() {
  const queryClient = useQueryClient()
  const data = useQuery({ queryKey: queryKeys.billPayments, queryFn: fetchBillPayments })
  // Também relê quando dá erro: o par pode ter mudado em outra aba.
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.billPayments })
  const link = useMutation({
    mutationFn: ({ payment, receipt }: PaymentSuggestion) =>
      linkBillPayment(payment.transaction_id, receipt.transaction_id),
    onSettled: refresh,
  })
  const unlink = useMutation({ mutationFn: unlinkBillPayment, onSettled: refresh })
  // Em sequência, pelo mesmo endereço de sempre: o servidor confere cada par. Para na primeira falha.
  const batch = useMutation({
    mutationFn: async (pairs: PaymentSuggestion[]) => {
      let linked = 0
      for (const { payment, receipt } of pairs) {
        try {
          await linkBillPayment(payment.transaction_id, receipt.transaction_id, true)
        } catch (error) {
          throw new Error(`${linked} de ${pairs.length} ligadas. ${(error as Error).message}`, { cause: error })
        }
        linked += 1
      }
    },
    onSettled: refresh,
  })
  const busy = link.isPending || unlink.isPending || batch.isPending
  const single = data.data ? singlePairs(data.data.suggestions) : []

  return (
    <div className="flex flex-col gap-4">
      {link.isError && <StateMessage tone="error">{link.error.message}</StateMessage>}
      {unlink.isError && <StateMessage tone="error">{unlink.error.message}</StateMessage>}
      {batch.isError && <StateMessage tone="error">{batch.error.message}</StateMessage>}

      {data.isPending ? (
        <StateMessage>Carregando pagamentos…</StateMessage>
      ) : data.isError ? (
        <StateMessage tone="error">
          {data.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void data.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : data.data.suggestions.length + data.data.links.length + data.data.unmatched.length === 0 ? (
        <StateMessage>
          Nenhum pagamento de fatura importado ainda.{' '}
          <Link to="/importar" className="underline">
            Importe o extrato e a fatura
          </Link>
          .
        </StateMessage>
      ) : (
        <>
          {data.data.suggestions.length > 0 && (
            <Section title="Sugestões para confirmar">
              {single.length > 1 && (
                <li className="flex flex-col items-start gap-2 py-4">
                  <ConfirmButton
                    // Lista diferente, confirmação nova: o "Sim" vale só para os pares que estavam na tela.
                    key={single.map((s) => `${s.payment.transaction_id}:${s.receipt.transaction_id}`).join()}
                    label={`Ligar as ${single.length} de par único`}
                    question={`Ligar ${single.length} pagamentos, cada um ao único par sugerido?`}
                    confirmLabel="Sim, ligar todas"
                    disabled={busy}
                    onConfirm={() => batch.mutate(single)}
                  />
                </li>
              )}
              {groupByPayment(data.data.suggestions).map((options) => (
                <SuggestionItem
                  key={options[0].payment.transaction_id}
                  options={options}
                  disabled={busy}
                  onLink={(chosen) => link.mutate(chosen)}
                />
              ))}
            </Section>
          )}
          {data.data.links.length > 0 && (
            <Section title="Ligados">
              {data.data.links.map((pair) => (
                <li key={pair.pair_id} className="flex flex-col items-start gap-3 py-4">
                  <Sides payment={pair.payment} receipt={pair.receipt} />
                  <ConfirmButton
                    label="Desligar"
                    ariaLabel={`Desligar o pagamento de ${money(pair.payment.amount)} de ${formatDate(pair.payment.date)}`}
                    question="Desligar este par?"
                    confirmLabel="Sim, desligar"
                    disabled={busy}
                    onConfirm={() => unlink.mutate(pair.pair_id)}
                  />
                </li>
              ))}
            </Section>
          )}
          {data.data.unmatched.length > 0 && (
            <Section
              title="Sem par no cartão"
              help="Não há “Pagamento recebido” de mesmo valor e data parecida. Ele costuma vir na fatura seguinte: importe-a."
            >
              {data.data.unmatched.map((payment) => (
                <li key={payment.transaction_id} className="py-4 text-sm">
                  <SideLine label="Saiu da conta" side={payment} />
                </li>
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  )
}

function SuggestionItem({
  options,
  disabled,
  onLink,
}: {
  options: PaymentSuggestion[]
  disabled: boolean
  onLink: (chosen: PaymentSuggestion) => void
}) {
  const [chosenId, setChosenId] = useState('')
  const [first] = options
  const { payment } = first

  if (!first.ambiguous) {
    return (
      <li className="flex flex-col items-start gap-3 py-4">
        <Sides payment={payment} receipt={first.receipt} />
        <BillNote suggestion={first} />
        <ConfirmButton
          key={first.receipt.transaction_id}
          label="Ligar"
          question="Ligar estes dois lançamentos?"
          confirmLabel="Sim, ligar"
          className={ghostButtonClass}
          disabled={disabled}
          onConfirm={() => onLink(first)}
        />
      </li>
    )
  }

  const chosen = options.find((option) => option.receipt.transaction_id === chosenId)
  return (
    <li className="flex flex-col items-start gap-3 py-4 text-sm">
      <SideLine label="Saiu da conta" side={payment} />
      <BillNote suggestion={first} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-medium">Mais de uma correspondência. Qual é o par?</legend>
        {options.map((option) => (
          <label key={option.receipt.transaction_id} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name={`par-${payment.transaction_id}`}
              checked={chosenId === option.receipt.transaction_id}
              onChange={() => setChosenId(option.receipt.transaction_id)}
            />
            <span>
              {option.receipt.account_name} · recebido em {formatDate(option.receipt.date)}
            </span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className={ghostButtonClass}
        disabled={disabled || !chosen}
        onClick={() => chosen && onLink(chosen)}
      >
        Ligar o escolhido
      </button>
    </li>
  )
}

/** A fatura de vencimento mais próximo. Só aparece quando não há dúvida de qual cartão é. */
function BillNote({ suggestion }: { suggestion: PaymentSuggestion }) {
  if (suggestion.ambiguous) return null
  return (
    <p className="text-xs text-muted-foreground">
      Vencimento mais próximo: {formatDate(suggestion.bill_due_date)}
      {suggestion.bill_total && ` · compras importadas nessa fatura: ${money(suggestion.bill_total)}`}
      {suggestion.is_partial && ' · Pagamento parcial'}
    </p>
  )
}

function Sides({ payment, receipt }: { payment: PaymentSide; receipt: PaymentSide }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <SideLine label="Saiu da conta" side={payment} />
      <SideLine label="Entrou no cartão" side={receipt} />
    </div>
  )
}

function SideLine({ label, side }: { label: string; side: PaymentSide }) {
  return (
    <p className="break-words">
      <span className="text-muted-foreground">{label}:</span>{' '}
      <span className="font-medium tabular-nums">{money(side.amount)}</span> · {side.account_name} ·{' '}
      {formatDate(side.date)}
    </p>
  )
}

function Section({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-[28px] border border-border bg-card p-5">
      <h3 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">{title}</h3>
      {help && <p className="mt-1 text-sm text-muted-foreground">{help}</p>}
      <ul className="mt-2 divide-y divide-border">{children}</ul>
    </section>
  )
}
