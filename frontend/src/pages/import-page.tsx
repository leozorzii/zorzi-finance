import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Field, StateMessage, controlClass, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { ImportHistory } from '@/components/import/import-history'
import { ImportPreviewTable } from '@/components/import/import-preview-table'
import { Warnings } from '@/components/warnings'
import { useAccounts, useCategories } from '@/hooks/use-reference-data'
import { confirmImport, previewImport } from '@/lib/api-client'
import { ACCOUNT_KIND_LABEL, accountKindForCsv, readHead, type AccountKind } from '@/lib/file-kind'
import { buildCategoryOverrides } from '@/lib/import-overrides'
import { invalidateTransactionData, queryKeys } from '@/lib/query-keys'
import type { ImportConfirm, ImportPreview } from '@/types/api'

const MAX_BYTES = 5 * 1024 * 1024

/** De onde veio uma prévia: o que foi enviado e em que "geração" da tela o pedido saiu. */
interface PreviewRequest {
  accountId: string
  file: File
  generation: number
}

export function ImportPage() {
  const queryClient = useQueryClient()
  const accounts = useAccounts()
  const categories = useCategories()

  // null = o usuário ainda não escolheu: vale a conta sugerida pelo tipo do arquivo.
  const [chosenAccountId, setChosenAccountId] = useState<string | null>(null)
  const [fileKind, setFileKind] = useState<AccountKind | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [readingFile, setReadingFile] = useState(false) // a conta sugerida ainda pode mudar
  const [shown, setShown] = useState<(PreviewRequest & { data: ImportPreview }) | null>(null)
  const [chosen, setChosen] = useState<Record<number, string>>({})
  const [result, setResult] = useState<ImportConfirm | null>(null)

  // Sobe toda vez que a prévia deixa de valer (outra conta, outro arquivo, cancelar, confirmar).
  // Uma resposta que chega depois, de um pedido anterior, é ignorada.
  const generation = useRef(0)
  // Separado da geração: trocar a conta não pode descartar a leitura do arquivo escolhido.
  const latestFile = useRef<File | null>(null)
  const preview = shown?.data ?? null

  // O tipo do CSV (fatura do cartão ou extrato) decide a conta sugerida; escolher à mão vence.
  const accountList = accounts.data ?? []
  const suggested = fileKind ? accountList.find((account) => account.type === fileKind) : undefined
  const selectedAccount = chosenAccountId ?? suggested?.id ?? accountList[0]?.id ?? ''
  const selectedType = accountList.find((account) => account.id === selectedAccount)?.type
  const missingAccount = fileKind !== null && !accountList.some((account) => account.type === fileKind)
  const mismatch = fileKind !== null && selectedType !== undefined && selectedType !== fileKind

  const request = ({ accountId, file }: PreviewRequest) => previewImport(accountId, file)
  const isCurrent = (asked: PreviewRequest) => asked.generation === generation.current

  const previewMutation = useMutation({
    mutationFn: request,
    onSuccess: (data, asked) => {
      if (!isCurrent(asked)) return
      setShown({ ...asked, data })
      setChosen({})
      setResult(null)
    },
  })

  const confirmMutation = useMutation({
    // Envia a conta e o arquivo da prévia na tela, nunca o que está selecionado agora.
    mutationFn: ({ accountId, file, data }: PreviewRequest & { data: ImportPreview }) =>
      confirmImport(accountId, file, buildCategoryOverrides(data.rows, chosen)),
    onSuccess: (data) => {
      invalidatePreview()
      setResult(data)
      invalidateTransactionData(queryClient)
    },
  })

  // Depois de criar uma regra: refaz a prévia e mantém as correções já feitas à mão.
  const refreshMutation = useMutation({
    mutationFn: request,
    onSuccess: (data, asked) => {
      if (isCurrent(asked)) setShown({ ...asked, data })
    },
  })

  const canPreview =
    Boolean(selectedAccount && file && !fileError && !mismatch) && !readingFile && !previewMutation.isPending

  /** Descarta a prévia, as escolhas feitas nela e qualquer pedido ainda em andamento. */
  function invalidatePreview() {
    generation.current += 1
    setShown(null)
    setChosen({})
    previewMutation.reset()
    refreshMutation.reset()
    confirmMutation.reset()
  }

  function onFileChange(next: File | null) {
    latestFile.current = next
    invalidatePreview()
    setResult(null)
    setReadingFile(false)
    if (next && next.size > MAX_BYTES) {
      setFile(null)
      setFileError('Arquivo maior que 5 MB.')
      return
    }
    setFileError(null)
    setFile(next)
    setChosenAccountId(null)
    setFileKind(null)
    if (!next) return
    setReadingFile(true)
    void readHead(next)
      .then((head) => {
        if (latestFile.current === next) setFileKind(accountKindForCsv(head))
      })
      .finally(() => {
        if (latestFile.current === next) setReadingFile(false)
      })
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
          if (!file) return
          invalidatePreview()
          previewMutation.mutate({ accountId: selectedAccount, file, generation: generation.current })
        }}
      >
        {accounts.isError && <StateMessage tone="error">{accounts.error.message}</StateMessage>}
        {accounts.data?.length === 0 && (
          <StateMessage>
            Nenhuma conta cadastrada.{' '}
            <Link to="/contas" className="font-medium text-foreground underline">
              Crie uma conta
            </Link>{' '}
            antes de importar.
          </StateMessage>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Conta" htmlFor="import-account">
            <select
              id="import-account"
              className={controlClass}
              value={selectedAccount}
              disabled={accounts.isPending || !accounts.data?.length || confirmMutation.isPending}
              onChange={(event) => {
                invalidatePreview()
                setChosenAccountId(event.target.value)
              }}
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
              accept=".csv,text/csv"
              disabled={confirmMutation.isPending}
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
            {fileKind === 'checking' ? 'conta corrente' : 'conta de cartão'} cadastrada.{' '}
            <Link to="/contas" className="font-medium underline">
              Cadastre uma antes de importar
            </Link>
            .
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

      {shown && preview && (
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
              <button
                type="button"
                className={ghostButtonClass}
                disabled={confirmMutation.isPending}
                onClick={invalidatePreview}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={primaryButtonClass}
                disabled={confirmMutation.isPending || preview.new_count === 0}
                onClick={() => confirmMutation.mutate(shown)}
              >
                {confirmMutation.isPending ? 'Importando…' : 'Confirmar importação'}
              </button>
            </div>
          </div>
          {confirmMutation.isError && <StateMessage tone="error">{confirmMutation.error.message}</StateMessage>}
          {categories.isError && <StateMessage tone="error">{categories.error.message}</StateMessage>}
          <Warnings items={preview.warnings} />
          {refreshMutation.isError && (
            <StateMessage tone="error">A regra foi salva, mas a prévia não: {refreshMutation.error.message}</StateMessage>
          )}
          {refreshMutation.isSuccess && (
            <p role="status" className="px-2 text-sm">
              Regra salva. A prévia abaixo já considera a regra nova.
            </p>
          )}
          <ImportPreviewTable
            preview={preview}
            categories={categories.data ?? []}
            chosen={chosen}
            onChoose={(index, categoryId) => setChosen((current) => ({ ...current, [index]: categoryId }))}
            onRuleCreated={() => {
              void queryClient.invalidateQueries({ queryKey: queryKeys.rules })
              // O formulário da regra pode terminar depois de a conta ou o arquivo terem mudado.
              if (isCurrent(shown)) refreshMutation.mutate(shown)
            }}
          />
        </section>
      )}

      <ImportHistory />
    </div>
  )
}
