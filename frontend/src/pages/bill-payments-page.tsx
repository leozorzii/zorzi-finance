import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ConfirmButton } from '@/components/confirm-button'
import { StateMessage, primaryButtonClass } from '@/components/field'
import { fetchBillPayments, linkBillPayment, unlinkBillPayment } from '@/lib/api-client'
import { makeFormatters, toNumber } from '@/lib/format'
import { formatDate } from '@/lib/format-date'
import { queryKeys } from '@/lib/query-keys'
import type { PaymentSide, PaymentSuggestion } from '@/types/api'

const { moneyExact } = makeFormatters()
const money = (value: string) => moneyExact(toNumber(value))

export function BillPaymentsPage() {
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
  const busy = link.isPending || unlink.isPending

  return (
    <div className="flex flex-col gap-6">
      <header className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Pagamentos de fatura</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ligue o pagamento que saiu da conta ao que o cartão recebeu. O app sugere pelo banco, valor e data, e só liga
          o que você confirmar. Ligado ou não, o pagamento fica fora dos relatórios: as compras já contam no cartão.
        </p>
        <Link to="/transacoes" className="mt-2 inline-flex min-h-11 items-center text-sm underline">
          Voltar para Lançamentos
        </Link>
      </header>

      {link.isError && <StateMessage tone="error">{link.error.message}</StateMessage>}
      {unlink.isError && <StateMessage tone="error">{unlink.error.message}</StateMessage>}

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

/** Um bloco por pagamento da conta: com mais de um candidato, o usuário escolhe. */
function groupByPayment(suggestions: PaymentSuggestion[]): PaymentSuggestion[][] {
  const groups = new Map<string, PaymentSuggestion[]>()
  for (const item of suggestions) {
    const id = item.payment.transaction_id
    groups.set(id, [...(groups.get(id) ?? []), item])
  }
  return [...groups.values()]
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
          label="Ligar"
          question="Ligar estes dois lançamentos?"
          confirmLabel="Sim, ligar"
          className={primaryButtonClass}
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
        className={primaryButtonClass}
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
      <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">{title}</h2>
      {help && <p className="mt-1 text-sm text-muted-foreground">{help}</p>}
      <ul className="mt-2 divide-y divide-border">{children}</ul>
    </section>
  )
}
