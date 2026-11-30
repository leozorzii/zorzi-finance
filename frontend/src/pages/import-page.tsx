import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Field, StateMessage, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { ImportHistory } from '@/components/import/import-history'
import { ImportPreviewTable } from '@/components/import/import-preview-table'
import { useAccounts, useCategories } from '@/hooks/use-reference-data'
import { confirmImport, previewImport } from '@/lib/api-client'
import { buildCategoryOverrides } from '@/lib/import-overrides'
import { queryKeys } from '@/lib/query-keys'
import type { ImportConfirm, ImportPreview } from '@/types/api'

const MAX_BYTES = 5 * 1024 * 1024

export function ImportPage() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const categories = useCategories()

  const [accountId, setAccountId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [chosen, setChosen] = useState<Record<number, string>>({})
  const [result, setResult] = useState<ImportConfirm | null>(null)

  // Sem escolha explícita, vale a primeira conta da lista (é o que o select mostra).
  const selectedAccount = accountId || accounts.data?.[0]?.id || ''

  const previewMutation = useMutation({
    mutationFn: () => previewImport(selectedAccount, file as File),
    onSuccess: (data) => {
      setPreview(data)
      setChosen({})
      setResult(null)
    },
  })

  const confirmMutation = useMutation({
    mutationFn: () =>
      confirmImport(selectedAccount, file as File, buildCategoryOverrides(preview?.rows ?? [], chosen)),
    onSuccess: (data) => {
      setResult(data)
      setPreview(null)
      setChosen({})
      void queryClient.invalidateQueries({ queryKey: queryKeys.imports })
      void queryClient.invalidateQueries({ queryKey: queryKeys.transactionsAll })
    },
  })

  const canPreview = Boolean(selectedAccount && file && !fileError) && !previewMutation.isPending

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
          Envie o CSV do banco, confira a prévia e ajuste as categorias. Nada é salvo antes de confirmar.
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
          <StateMessage>Nenhuma conta cadastrada. Crie uma conta de cartão na API antes de importar.</StateMessage>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Conta" htmlFor="import-account">
            <select
              id="import-account"
              className={controlClass}
              value={selectedAccount}
              disabled={accounts.isPending || !accounts.data?.length}
              onChange={(event) => setAccountId(event.target.value)}
            >
              {accounts.data?.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Arquivo CSV" htmlFor="import-file">
            <input
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              className={controlClass + ' py-2'}
              onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
            />
          </Field>
        </div>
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
              <button type="button" className={ghostButtonClass} onClick={cancelPreview}>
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
          <ImportPreviewTable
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
