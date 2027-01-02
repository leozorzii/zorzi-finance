import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { AccountForm } from '@/components/accounts/account-form'
import { ConfirmButton } from '@/components/confirm-button'
import { ImportHistory } from '@/components/import/import-history'
import { StateMessage, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { useAccounts } from '@/hooks/use-reference-data'
import { deleteAccount } from '@/lib/api-client'
import { invalidateTransactionData } from '@/lib/query-keys'
import { INSTITUTION_LABEL } from '@/types/bank'
import type { Account } from '@/types/api'
import { ItemActions } from '@/components/item-actions'

export function AccountsPage() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const [editing, setEditing] = useState<string | 'new' | null>(null) // id da conta em edição
  const [notice, setNotice] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null) // recebe o foco quando o que o tinha some

  const remove = useMutation({
    mutationFn: (account: Account) => deleteAccount(account.id),
    onSuccess: (_data, account) => {
      setNotice(`Conta ${account.name} excluída.`)
      heading.current?.focus()
      invalidateTransactionData(queryClient)
    },
  })

  function open(target: string | 'new') {
    setNotice(null)
    remove.reset()
    setEditing(target)
  }
  function close() {
    setEditing(null)
    heading.current?.focus()
  }
  function saved(message: string) {
    close()
    setNotice(message)
    invalidateTransactionData(queryClient)
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.03em] outline-none">
            Contas
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cada CSV entra em uma conta. No cartão, o fechamento e o vencimento dizem em que mês cada compra sai do bolso.
          </p>
        </div>
        {editing !== 'new' && (
          <button type="button" className={primaryButtonClass} onClick={() => open('new')}>
            Nova conta
          </button>
        )}
      </header>

      {notice && <StateMessage>{notice}</StateMessage>}
      {remove.isError && <StateMessage tone="error">{remove.error.message}</StateMessage>}
      {editing === 'new' && <AccountForm onSaved={saved} onCancel={close} />}

      {accounts.isPending ? (
        <StateMessage>Carregando contas…</StateMessage>
      ) : accounts.isError ? (
        <StateMessage tone="error">
          {accounts.error.message}{' '}
          <button type="button" className="min-h-11 underline" onClick={() => void accounts.refetch()}>
            Tentar de novo
          </button>
        </StateMessage>
      ) : accounts.data.length === 0 ? (
        editing !== 'new' && <StateMessage>Nenhuma conta ainda. Crie a primeira para poder importar um CSV.</StateMessage>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {accounts.data.map((account) =>
            editing === account.id ? (
              <li key={account.id} className="lg:col-span-2">
                <AccountForm account={account} onSaved={saved} onCancel={close} />
              </li>
            ) : (
              <AccountCard
                key={account.id}
                account={account}
                busy={remove.isPending}
                onEdit={() => open(account.id)}
                onDelete={() => {
                  setNotice(null)
                  remove.mutate(account)
                }}
              />
            ),
          )}
        </ul>
      )}

      <ImportHistory />
    </div>
  )
}

/** Faixa com as cores do banco, a mesma arte dos cartões do seletor do Início. */
const STRIPE: Record<Account['institution'], string> = {
  nubank: 'bg-[linear-gradient(180deg,var(--art-nubank-a),var(--art-nubank-b))]',
  inter: 'bg-[linear-gradient(180deg,var(--art-inter-a),var(--art-inter-b))]',
  other: 'bg-[linear-gradient(180deg,var(--wave-other-a),var(--wave-other-b))]',
}

function AccountCard({
  account,
  busy,
  onEdit,
  onDelete,
}: {
  account: Account
  busy: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const count = account.transaction_count
  return (
    <li className="relative flex flex-col gap-4 overflow-hidden rounded-[28px] border border-border bg-card p-5 pl-8">
      <i aria-hidden className={`absolute inset-y-0 left-0 w-3 ${STRIPE[account.institution]}`} />
      <div>
        <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">{account.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {account.institution === 'other' ? 'Outra instituição' : INSTITUTION_LABEL[account.institution]} ·{' '}
          {account.type === 'credit_card' ? 'cartão de crédito' : 'conta corrente'}
        </p>
        {account.type === 'credit_card' && (
          <p className="mt-1 text-sm">
            Fecha no dia {account.closing_day}, vence no dia {account.due_day}
          </p>
        )}
        <p className="mt-1 text-sm text-muted-foreground">{count === 0 ? 'Sem lançamentos' : `${count} lançamento(s)`}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ItemActions item={account.name}>
          <button type="button" aria-label={`Editar ${account.name}`} className={ghostButtonClass} onClick={onEdit}>
            Editar
          </button>
          {count === 0 ? (
            <ConfirmButton
              label="Excluir"
              ariaLabel={`Excluir ${account.name}`}
              question="Excluir esta conta?"
              confirmLabel="Sim, excluir"
              disabled={busy}
              onConfirm={onDelete}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Para excluir, desfaça antes as importações dela, no histórico abaixo.
            </p>
          )}
        </ItemActions>
      </div>
    </li>
  )
}
