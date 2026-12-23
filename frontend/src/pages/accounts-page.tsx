import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { CreditCard, Landmark } from 'lucide-react'
import { Field, StateMessage, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { useAccounts } from '@/hooks/use-reference-data'
import { deleteAccount, saveAccount } from '@/lib/api-client'
import type { Account } from '@/types/api'

const institutions: Record<string, string> = { nubank: 'Nubank', inter: 'Inter', other: 'Outro banco' }
const empty: Account = { id: '', name: '', type: 'checking', institution: 'nubank', closing_day: null, due_day: null }

export function AccountsPage() {
  const accounts = useAccounts()
  const cache = useQueryClient()
  const [draft, setDraft] = useState(empty)
  const [notice, setNotice] = useState('')
  const card = draft.type === 'credit_card'
  const action = useMutation({
    mutationFn: async (removeId?: string) => {
      if (removeId) {
        await deleteAccount(removeId)
        return 'Conta excluída.'
      }
      await saveAccount({ ...draft, name: draft.name.trim() })
      return draft.id ? 'Alterações salvas.' : 'Conta criada.'
    },
    onSuccess: (message) => {
      setDraft(empty)
      setNotice(message)
      void cache.invalidateQueries()
    },
  })
  function edit(account: Account) {
    action.reset()
    setNotice('')
    setDraft(account)
    document.getElementById('account-name')?.focus()
  }
  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight">Contas</h1>
      <p className="mt-2 text-sm text-muted-foreground">Cadastre uma conta corrente ou cartão antes de importar.</p>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
        <form className="grid gap-4 rounded-[28px] border border-border bg-card p-5" onSubmit={e => {
          e.preventDefault()
          setNotice('')
          action.mutate(undefined)
        }}>
          <h2 className="text-lg font-semibold">{draft.id ? 'Editar conta' : 'Nova conta'}</h2>
          <Field label="Nome da conta" htmlFor="account-name">
            <input id="account-name" required maxLength={100} className={controlClass} value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })} />
          </Field>
          <Field label="Banco" htmlFor="institution">
            <select id="institution" className={controlClass} value={draft.institution}
              onChange={e => setDraft({ ...draft, institution: e.target.value })}>
              {Object.entries(institutions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </Field>
          <Field label="Tipo de conta" htmlFor="account-kind">
            <select id="account-kind" className={controlClass} value={draft.type}
              onChange={e => setDraft({ ...draft, type: e.target.value as Account['type'], closing_day: null, due_day: null })}>
              <option value="checking">Conta corrente</option>
              <option value="credit_card">Cartão de crédito</option>
            </select>
          </Field>
          {card && <div className="grid grid-cols-2 gap-3">
            {(['closing_day', 'due_day'] as const).map(key =>
              <Field key={key} htmlFor={key} label={key === 'closing_day' ? 'Dia de fechamento' : 'Dia de vencimento'}>
                <input required type="number" min="1" max="31" id={key} className={controlClass}
                  value={draft[key] ?? ''} onChange={e => setDraft({ ...draft, [key]: e.target.value ? Number(e.target.value) : null })} />
              </Field>
            )}
          </div>}
          {draft.id && <p className="text-sm text-muted-foreground">Para preservar as datas de caixa, contas com histórico só podem mudar de nome.</p>}
          <div className="flex flex-wrap gap-2">
            <button className={primaryButtonClass} disabled={!draft.name.trim() || action.isPending}>
              {draft.id ? 'Salvar alterações' : 'Criar conta'}
            </button>
            {draft.id && <button type="button" className={ghostButtonClass} onClick={() => edit(empty)}>Cancelar</button>}
          </div>
          {action.error && <StateMessage tone="error">{action.error.message}</StateMessage>}
          {notice && <p role="status">{notice} <a href="/importar" className="underline">Importar CSV</a></p>}
        </form>
        <div className="grid gap-3">
          {accounts.isPending && <StateMessage>Carregando contas…</StateMessage>}
          {accounts.error && <StateMessage tone="error">{accounts.error.message}</StateMessage>}
          {accounts.data?.length === 0 && <StateMessage>Nenhuma conta cadastrada.</StateMessage>}
          {accounts.data?.map(a => (
            <article key={a.id} className="flex flex-wrap items-center gap-3 rounded-[24px] border border-border bg-card p-5">
              <span className="rounded-2xl bg-secondary p-3">{a.type === 'checking' ? <Landmark /> : <CreditCard />}</span>
              <div className="min-w-0 flex-1 basis-40">
                <h2 className="font-semibold wrap-anywhere">{a.name}</h2>
                <p className="text-sm text-muted-foreground">{institutions[a.institution]} · {a.type === 'checking' ?
                  'Conta corrente' : `Cartão · fecha dia ${a.closing_day} e vence dia ${a.due_day}`}</p>
              </div>
              <button className={ghostButtonClass} aria-label={`Editar ${a.name}`} disabled={action.isPending} onClick={() => edit(a)}>Editar</button>
              <button className="min-h-11 px-2 text-sm text-negative" aria-label={`Excluir ${a.name}`} disabled={action.isPending}
                onClick={() => {
                  if (window.confirm(`Excluir a conta ${a.name}?`)) {
                    setNotice('')
                    action.mutate(a.id)
                  }
                }}>Excluir</button>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
