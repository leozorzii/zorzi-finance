import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { newRule } from '@/lib/new-rule'
import { RuleEditor } from '@/components/rule-editor'
import type { Rule } from '@/types/api'
import { Field, StateMessage, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { ImportHistory } from '@/components/import/import-history'
import { ImportPreviewTable } from '@/components/import/import-preview-table'
import { useAccounts, useCategories } from '@/hooks/use-reference-data'
import { confirmImport, previewImport } from '@/lib/api-client'
import { ACCOUNT_KIND_LABEL, accountKindForCsv, readHead, type AccountKind } from '@/lib/file-kind'
import { buildCategoryOverrides } from '@/lib/import-overrides'
import { queryKeys } from '@/lib/query-keys'
import type { ImportConfirm, ImportPreview } from '@/types/api'

const MAX_BYTES = 5 * 1024 * 1024

export function ImportPage() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const categories = useCategories()

  // null = o usuário ainda não escolheu: vale a conta sugerida pelo tipo do arquivo.
  const [chosenAccountId, setChosenAccountId] = useState<string | null>(null)
  const [fileKind, setFileKind] = useState<AccountKind | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [chosen, setChosen] = useState<Record<number, string>>({})
  const [draft, setDraft] = useState<Rule | null>(null)
  const [ruleSaved, setRuleSaved] = useState(false)
  const [result, setResult] = useState<ImportConfirm | null>(null)

  // O tipo do CSV (fatura do cartão ou extrato) decide a conta sugerida; escolher à mão vence.
  const accountList = accounts.data ?? []
  const suggested = fileKind ? accountList.find((account) => account.type === fileKind) : undefined
  const selectedAccount = chosenAccountId ?? suggested?.id ?? accountList[0]?.id ?? ''
  const selectedType = accountList.find((account) => account.id === selectedAccount)?.type
  const missingAccount = fileKind !== null && !accountList.some((account) => account.type === fileKind)
  const mismatch = fileKind !== null && selectedType !== undefined && selectedType !== fileKind

  const previewMutation = useMutation({
    mutationFn: () => previewImport(selectedAccount, file as File),
    onSuccess: (data) => {
      setPreview(data)
      setRuleSaved(false)
      setChosen({})
      setResult(null)
    },
  })

  const confirmMutation = useMutation({
    mutationFn: () =>
      confirmImport(selectedAccount, file as File, ruleSaved ? Object.fromEntries(
        (preview?.rows ?? []).filter(row => row.status === 'new' && row.category_id && !row.is_bill_payment)
          .map(row => [String(row.index), chosen[row.index] ?? row.category_id!]),
      ) : buildCategoryOverrides(preview?.rows ?? [], chosen)),
    onSuccess: (data) => {
      setResult(data)
      setPreview(null)
      setChosen({})
      void queryClient.invalidateQueries({ queryKey: queryKeys.imports })
      void queryClient.invalidateQueries({ queryKey: queryKeys.transactionsAll })
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard })
    },
  })

  const canPreview =
    Boolean(selectedAccount && file && !fileError && !mismatch) && !previewMutation.isPending && !confirmMutation.isPending

  function onFileChange(next: File | null) {
    setPreview(null)
    setResult(null)
    previewMutation.reset()
    confirmMutation.reset()
    if (next && next.size > MAX_BYTES) {
      setFile(null)
      setFileError('Arquivo maior que 5 MB.')
      return
    }
    setFileError(null)
    setFile(next)
    setChosenAccountId(null)
    setFileKind(null)
    if (next) void readHead(next).then((head) => setFileKind(accountKindForCsv(head)))
  }

  function cancelPreview() {
    setPreview(null)
    setChosen({})
    confirmMutation.reset()
  }

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">Importar</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Envie o CSV do banco, confira a prévia e ajuste as categorias. Os lançamentos só são salvos ao confirmar.
        </p>
      </header>

      <form
        className="flex flex-col gap-4 rounded-[28px] border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault()
          previewMutation.mutate()
        }}
      >
        {accounts.isError && <StateMessage tone="error">{accounts.error.message}</StateMessage>}
        {accounts.data?.length === 0 && (
          <StateMessage>Nenhuma conta cadastrada. <a href="/contas" className="underline">Criar conta</a></StateMessage>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Conta" htmlFor="import-account">
            <select
              id="import-account"
              className={controlClass}
              value={selectedAccount}
              disabled={accounts.isPending || !accounts.data?.length || previewMutation.isPending || confirmMutation.isPending}
              onChange={(event) => { cancelPreview(); setChosenAccountId(event.target.value) }}
            >
              {accounts.data?.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {account.type === 'checking' ? 'conta corrente' : 'cartão'}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Arquivo CSV" htmlFor="import-file">
            <input
              id="import-file"
              type="file"
              disabled={previewMutation.isPending || confirmMutation.isPending}
              accept=".csv,text/csv"
              className={controlClass + ' py-2'}
              onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
            />
          </Field>
        </div>
        {fileKind && !missingAccount && (
          <p className="text-sm text-muted-foreground" data-testid="file-kind">
            Arquivo reconhecido: {ACCOUNT_KIND_LABEL[fileKind]}.
          </p>
        )}
        {missingAccount && fileKind && (
          <StateMessage tone="error">
            Este arquivo é {ACCOUNT_KIND_LABEL[fileKind]}, mas não há{' '}
            {fileKind === 'checking' ? 'conta corrente' : 'conta de cartão'} cadastrada. Cadastre uma antes de importar.
          </StateMessage>
        )}
        {mismatch && !missingAccount && fileKind && (
          <p role="alert" className="text-sm text-negative">
            Este arquivo é {ACCOUNT_KIND_LABEL[fileKind]}. Escolha {fileKind === 'checking' ? 'uma conta corrente' : 'uma conta de cartão'}.
          </p>
        )}
        {fileError && (
          <p role="alert" className="text-sm text-negative">
            {fileError}
          </p>
        )}
        {previewMutation.isError && <StateMessage tone="error">{previewMutation.error.message}</StateMessage>}
        <div>
          <button type="submit" className={primaryButtonClass} disabled={!canPreview}>
            {previewMutation.isPending ? 'Gerando prévia…' : 'Gerar prévia'}
          </button>
        </div>
      </form>

      {result && (
        <StateMessage>
          {result.import_id
            ? `${result.imported} lançamento(s) importado(s); ${result.skipped_duplicates} duplicado(s) pulado(s).`
            : 'Nada de novo para importar: todas as linhas já existiam.'}
        </StateMessage>
      )}

      {preview && (
        <section aria-labelledby="previa" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="previa" className="text-lg font-semibold tracking-[-0.02em]">
                Prévia
              </h2>
              <p className="text-sm text-muted-foreground">
                {preview.new_count} nova(s) · {preview.duplicate_count} já importada(s)
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" className={ghostButtonClass} disabled={confirmMutation.isPending} onClick={cancelPreview}>
                Cancelar
              </button>
              <button
                type="button"
                className={primaryButtonClass}
                disabled={confirmMutation.isPending || preview.new_count === 0}
                onClick={() => confirmMutation.mutate()}
              >
                {confirmMutation.isPending ? 'Importando…' : 'Confirmar importação'}
              </button>
            </div>
          </div>
          {confirmMutation.isError && <StateMessage tone="error">{confirmMutation.error.message}</StateMessage>}
          {categories.isError && <StateMessage tone="error">{categories.error.message}</StateMessage>}
          {draft && <RuleEditor rule={draft} categories={categories.data ?? []} fromPreview close={saved => {
            setDraft(null)
            if (saved) setRuleSaved(true)
          }} />}
          {ruleSaved && <p role="status">Regra salva para as próximas importações.</p>}
          <ImportPreviewTable
            onRule={(row, categoryId) => {
              const value = row.description || row.bank_type || ''
              setDraft({ ...newRule(categoryId), conditions: [{
                field: row.description ? 'description' : 'bank_type', op: 'equals', value,
              }] })
            }}
            preview={preview}
            categories={categories.data ?? []}
            chosen={chosen}
            onChoose={(index, categoryId) => setChosen((current) => ({ ...current, [index]: categoryId }))}
          />
        </section>
      )}

      <ImportHistory />
    </div>
  )
}
