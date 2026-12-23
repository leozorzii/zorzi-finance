import { useMutation } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Field, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { createAccount, updateAccount } from '@/lib/api-client'
import { INSTITUTION_LABEL } from '@/types/bank'
import type { Account, AccountInput, AccountType, Institution } from '@/types/api'

const INSTITUTION_OPTIONS: Record<Institution, string> = { ...INSTITUTION_LABEL, other: 'Outra instituição' }
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/** Cria (sem `account`) ou edita uma conta. `onSaved` recebe a frase que resume o que aconteceu. */
export function AccountForm({
  account,
  onSaved,
  onCancel,
}: {
  account?: Account
  onSaved: (message: string) => void
  onCancel: () => void
}) {
  const id = useId()
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'credit_card')
  const [institution, setInstitution] = useState<Institution>(account?.institution ?? 'nubank')
  const [closingDay, setClosingDay] = useState(account?.closing_day?.toString() ?? '')
  const [dueDay, setDueDay] = useState(account?.due_day?.toString() ?? '')
  const [recalculate, setRecalculate] = useState(true)

  const isCard = type === 'credit_card'
  const inUse = (account?.transaction_count ?? 0) > 0
  const daysChanged =
    isCard && (closingDay !== String(account?.closing_day ?? '') || dueDay !== String(account?.due_day ?? ''))

  const save = useMutation({
    mutationFn: async () => {
      const data: AccountInput = {
        name,
        type,
        institution,
        closing_day: isCard ? Number(closingDay) : null,
        due_day: isCard ? Number(dueDay) : null,
      }
      if (!account) {
        await createAccount(data)
        return `Conta ${name.trim()} criada.`
      }
      const { recalculated } = await updateAccount(account.id, { ...data, recalculate_effective_dates: recalculate })
      return recalculated
        ? `Conta salva. ${recalculated} lançamento(s) mudaram de data de caixa.`
        : `Conta ${name.trim()} salva.`
    },
    onSuccess: onSaved,
  })

  return (
    <form
      aria-label={account ? `Editar conta ${account.name}` : 'Nova conta'}
      className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-4 sm:p-6"
      onSubmit={(event) => {
        event.preventDefault()
        if (!save.isPending) save.mutate()
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Nome" htmlFor={`${id}-name`}>
          <input
            id={`${id}-name`}
            className={controlClass}
            value={name}
            required
            maxLength={100}
            autoFocus
            placeholder="Ex.: Nubank Cartão"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Instituição" htmlFor={`${id}-institution`}>
          <select
            id={`${id}-institution`}
            className={controlClass}
            value={institution}
            onChange={(event) => setInstitution(event.target.value as Institution)}
          >
            {Object.entries(INSTITUTION_OPTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tipo" htmlFor={`${id}-type`}>
          <select
            id={`${id}-type`}
            className={controlClass}
            value={type}
            disabled={inUse}
            aria-describedby={inUse ? `${id}-type-help` : undefined}
            onChange={(event) => setType(event.target.value as AccountType)}
          >
            <option value="credit_card">Cartão de crédito</option>
            <option value="checking">Conta corrente</option>
          </select>
          {inUse && (
            <p id={`${id}-type-help`} className="text-xs text-muted-foreground">
              Não muda enquanto a conta tiver lançamentos.
            </p>
          )}
        </Field>
        {isCard && (
          <>
            <Field label="Dia do fechamento da fatura" htmlFor={`${id}-closing`}>
              <DaySelect id={`${id}-closing`} value={closingDay} onChange={setClosingDay} />
            </Field>
            <Field label="Dia do vencimento da fatura" htmlFor={`${id}-due`}>
              <DaySelect id={`${id}-due`} value={dueDay} onChange={setDueDay} />
            </Field>
          </>
        )}
      </div>

      {account && inUse && daysChanged && (
        <fieldset className="m-0 flex flex-col gap-1 rounded-2xl border border-border p-4 text-sm">
          <legend className="px-1 font-medium">E os {account.transaction_count} lançamentos já importados?</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`${id}-recalculate`}
              checked={recalculate}
              onChange={() => setRecalculate(true)}
              className="size-4 accent-[var(--bank-accent-ink)]"
            />
            Refazer a data de caixa deles: os dias cadastrados estavam errados
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`${id}-recalculate`}
              checked={!recalculate}
              onChange={() => setRecalculate(false)}
              className="size-4 accent-[var(--bank-accent-ink)]"
            />
            Manter como estão: o banco mudou os dias daqui para a frente
          </label>
        </fieldset>
      )}

      {save.isError && (
        <p role="alert" className="text-sm text-negative">
          {save.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          className={primaryButtonClass}
          disabled={!name.trim() || (isCard && (!closingDay || !dueDay))}
        >
          {save.isPending ? 'Salvando…' : 'Salvar conta'}
        </button>
        <button type="button" className={ghostButtonClass} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

function DaySelect({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <select id={id} className={controlClass} value={value} required onChange={(event) => onChange(event.target.value)}>
      <option value="">Escolha o dia</option>
      {DAYS.map((day) => (
        <option key={day} value={day}>
          {day}
        </option>
      ))}
    </select>
  )
}
