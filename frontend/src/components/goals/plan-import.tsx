import { keepPreviousData, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass, StateMessage } from '@/components/field'
import { confirmPlan, previewPlan } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import { responsiveTable } from '@/lib/responsive-table'
import { cn } from '@/lib/utils'
import type { Category, PlanChoices, PlanImport, PlanLine, PlanPreview, PlanSplit } from '@/types/api'
import { money, plural, startLabel } from './labels'
import { PlanHistory } from './plan-history'

const MAX_BYTES = 5 * 1024 * 1024

// Fora do componente: a prévia fica em cache por este número, e se ele recomeçasse ao reabrir o painel,
// uma planilha apareceria com as linhas da outra.
let lastFileId = 0

const CONFIRM_KEY = ['plan-confirm']

/** Escolher a planilha, conferir a prévia e criar as metas; embaixo, os planos já importados. */
export function PlanImportPanel({ categories, onClose }: { categories: Category[]; onClose: () => void }) {
  const id = useId()
  const [chosen, setChosen] = useState<{ id: number; file: File } | null>(null)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<PlanImport | null>(null)
  const saving = useIsMutating({ mutationKey: CONFIRM_KEY }) > 0
  const latest = useRef(0) // a leitura de um arquivo trocado no meio do caminho é ignorada

  async function onFileChange(next: File | undefined) {
    const fileId = ++lastFileId
    latest.current = fileId
    setChosen(null)
    setCreated(null)
    setError('')
    if (!next) return
    if (next.size > MAX_BYTES) return setError('Arquivo maior que 5 MB.')
    try {
      // Uma cópia na memória: salvar a planilha no Excel depois da prévia não muda o que será enviado.
      const file = new File([await next.arrayBuffer()], next.name)
      if (fileId === latest.current) setChosen({ id: fileId, file })
    } catch {
      if (fileId === latest.current) setError('Não foi possível ler o arquivo. Escolha-o de novo.')
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-5 rounded-[28px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 id={`${id}-title`} className="text-lg font-semibold tracking-[-0.02em]">
            Importar plano anual
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Envie a planilha, escolha o destino de cada linha da aba ANUAL e confira os totais. Nada é salvo antes de
            confirmar.
          </p>
        </div>
        <button type="button" className={ghostButtonClass} onClick={onClose}>
          Fechar
        </button>
      </div>
      <Field label="Planilha do plano (.xlsx)" htmlFor={`${id}-file`}>
        <input
          key={created?.id} // depois de importar, o campo volta vazio e aceita o mesmo arquivo de novo
          id={`${id}-file`}
          type="file"
          disabled={saving}
          accept=".xlsx"
          className={cn(controlClass, 'py-2')}
          onChange={(event) => void onFileChange(event.target.files?.[0])}
        />
      </Field>
      {error && <StateMessage tone="error">{error}</StateMessage>}
      {created && (
        <StateMessage>
          {plural(created.goals, 'meta criada', 'metas criadas')} com o plano de {created.year}. Escolha um mês de{' '}
          {created.year} no alto da página para ver.
        </StateMessage>
      )}
      {/* A chave descarta as escolhas quando o arquivo muda: elas são presas ao número da linha. */}
      {chosen && (
        <Preview
          key={chosen.id}
          fileId={chosen.id}
          file={chosen.file}
          categories={categories}
          onCreated={(result) => {
            setChosen(null)
            setCreated(result)
          }}
        />
      )}
      <PlanHistory />
    </section>
  )
}

function Preview({
  fileId,
  file,
  categories,
  onCreated,
}: {
  fileId: number
  file: File
  categories: Category[]
  onCreated: (result: PlanImport) => void
}) {
  const client = useQueryClient()
  const [choices, setChoices] = useState<PlanChoices>({})
  // As linhas vêm da prévia sem escolhas; o resumo por mês é refeito pelo backend a cada escolha.
  const base = useQuery({
    queryKey: queryKeys.planPreview(fileId, {}),
    queryFn: () => previewPlan(file, {}),
    retry: false,
    staleTime: Infinity,
  })
  const split = useQuery({
    queryKey: queryKeys.planPreview(fileId, choices),
    queryFn: () => previewPlan(file, choices),
    enabled: base.isSuccess,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: Infinity,
  })
  const confirm = useMutation({
    mutationKey: CONFIRM_KEY,
    mutationFn: () => confirmPlan(file, choices),
    onSuccess: onCreated,
    // Mesmo com erro: a conexão pode ter caído depois de gravar, ou um destino ganhou meta.
    onSettled: () => {
      void client.invalidateQueries({ queryKey: queryKeys.goalsAll })
      void client.invalidateQueries({ queryKey: queryKeys.planImports })
      return client.invalidateQueries({ queryKey: queryKeys.planPreviewAll })
    },
  })

  if (base.isPending) return <StateMessage>Lendo a planilha…</StateMessage>
  if (base.isError) return <PreviewError query={base} />

  const { lines, year } = base.data
  const missing = lines.filter((line) => !choices[line.row]).length
  const allSkipped = lines.every((line) => choices[line.row] === 'skip')
  // Cada resposta traz os bloqueios do momento: vale a mais nova.
  const latest = split.data ?? base.data
  const isBlocked = (destination: string | undefined) =>
    destination === 'saving'
      ? latest.saving_blocked
      : latest.blocked_category_ids.some((category) => category === destination)
  const taken = lines.some((line) => isBlocked(choices[line.row]))
  const updating = split.isPlaceholderData || split.isPending

  return (
    <div className="flex flex-col gap-5">
      <div className="flex max-w-3xl flex-col gap-2 text-sm text-muted-foreground">
        <p>
          A planilha conta o mês em que o dinheiro sai, e as metas contam pela data da compra: uma compra no cartão em
          28/12 entra em dezembro aqui, mesmo que na planilha esteja em janeiro.
        </p>
        <p>Destinos que já têm meta mensal, mesmo encerrada, ficam bloqueados: o plano nunca altera uma meta existente.</p>
      </div>

      <LinesTable
        preview={latest}
        categories={categories}
        choices={choices}
        disabled={confirm.isPending}
        onChoose={(row, destination) => {
          confirm.reset()
          setChoices(({ [row]: _old, ...rest }) => (destination ? { ...rest, [row]: destination } : rest))
        }}
      />

      {split.isError ? (
        <PreviewError query={split} />
      ) : (
        split.data && <SplitTable preview={split.data} updating={updating} />
      )}

      {confirm.isError && <StateMessage tone="error">{confirm.error.message}</StateMessage>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={primaryButtonClass}
          disabled={missing > 0 || allSkipped || taken || updating || split.isError || confirm.isPending}
          onClick={() => confirm.mutate()}
        >
          {confirm.isPending ? 'Criando metas…' : 'Criar metas'}
        </button>
        <p role="status" className="text-sm text-muted-foreground">
          {missing > 0
            ? `Falta escolher o destino de ${plural(missing, 'linha', 'linhas')}.`
            : allSkipped
              ? 'Escolha ao menos um limite ou aporte.'
              : taken
                ? 'Troque os destinos que já têm meta mensal.'
                : `Cada destino vira uma meta mensal, só para ${year}.`}
        </p>
      </div>
    </div>
  )
}

function PreviewError({ query }: { query: { error: Error | null; refetch: () => unknown } }) {
  return (
    <StateMessage tone="error">
      {query.error?.message}{' '}
      <button type="button" className="min-h-11 underline" onClick={() => void query.refetch()}>
        Tentar de novo
      </button>
    </StateMessage>
  )
}

function LinesTable({
  preview,
  categories,
  choices,
  disabled,
  onChoose,
}: {
  preview: PlanPreview
  categories: Category[]
  choices: PlanChoices
  disabled: boolean
  onChoose: (row: number, destination: string) => void
}) {
  const blocked = new Set(preview.blocked_category_ids)
  const lineName = (line: PlanLine) => line.name || `Linha ${line.row}`
  return (
    <div className="rounded-[20px] border border-border">
      <table role="table" className={responsiveTable.table}>
        <caption className="sr-only">Linhas do plano de {preview.year}</caption>
        <thead role="rowgroup" className={responsiveTable.head}>
          <tr role="row" className="border-b border-border">
            <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Linha da planilha</th>
            <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Grupo</th>
            <th role="columnheader" scope="col" className="px-4 py-3 text-right font-medium">Total do ano</th>
            <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Destino</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className={responsiveTable.body}>
          {preview.lines.map((line) => (
            <tr key={line.row} role="row" className={responsiveTable.row}>
              <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-1 max-lg:font-medium')}>
                {lineName(line)}
              </td>
              <td role="cell" className={cn(responsiveTable.cell, 'text-muted-foreground max-lg:order-3 max-lg:col-span-2 max-lg:text-xs')}>
                {line.group}
              </td>
              <td role="cell" className={cn(responsiveTable.cell, 'whitespace-nowrap text-right tabular-nums max-lg:order-2')}>
                {money(line.total)}
              </td>
              <td role="cell" className={cn(responsiveTable.cell, 'max-lg:order-4 max-lg:col-span-2')}>
                <select
                  aria-label={`Destino de ${lineName(line)}`}
                  value={choices[line.row] ?? ''}
                  disabled={disabled}
                  onChange={(event) => onChoose(line.row, event.target.value)}
                  className={controlClass}
                >
                  <option value="">Escolha…</option>
                  <option value="skip">Não importar</option>
                  <option value="saving" disabled={preview.saving_blocked}>
                    Meta de aporte{preview.saving_blocked && ' (já tem meta mensal)'}
                  </option>
                  <optgroup label="Limite da categoria">
                    {categories
                      .filter((category) => category.kind === 'expense')
                      .map((category) => (
                        <option key={category.id} value={category.id} disabled={blocked.has(category.id)}>
                          {category.name}
                          {blocked.has(category.id) && ' (já tem meta mensal)'}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const PARTS: { key: keyof PlanSplit; label: string }[] = [
  { key: 'limits', label: 'Limites' },
  { key: 'saving', label: 'Aporte' },
  { key: 'skipped', label: 'De fora' },
  { key: 'pending', label: 'Sem destino' },
]

/** Para onde vai cada mês. Tudo já vem somado do backend, com a mesma conta da gravação. */
function SplitTable({ preview, updating }: { preview: PlanPreview; updating: boolean }) {
  const rows = [
    ...preview.months.map((split) => ({ key: split.month, label: startLabel('month', `${split.month}-01`), split })),
    { key: 'year', label: `Total de ${preview.year}`, split: preview.year_total },
  ]
  return (
    <div className="rounded-[20px] border border-border" aria-busy={updating}>
      <table role="table" className={cn(responsiveTable.table, updating && 'opacity-60')}>
        <caption className="px-4 pt-4 text-left text-sm font-medium max-lg:block">Para onde vai cada mês</caption>
        <thead role="rowgroup" className={responsiveTable.head}>
          <tr role="row" className="border-b border-border">
            <th role="columnheader" scope="col" className="px-4 py-3 font-medium">Mês</th>
            {PARTS.map((part) => (
              <th key={part.key} role="columnheader" scope="col" className="px-4 py-3 text-right font-medium">
                {part.label}
              </th>
            ))}
            <th role="columnheader" scope="col" className="px-4 py-3 text-right font-medium">Total da planilha</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className={responsiveTable.body}>
          {rows.map(({ key, label, split }) => (
            <tr key={key} role="row" className={cn(responsiveTable.row, key === 'year' && 'font-semibold')}>
              <th role="rowheader" scope="row" className={cn(responsiveTable.cell, 'text-left font-medium max-lg:order-1')}>
                <span className="inline-block first-letter:uppercase">{label}</span>
              </th>
              {PARTS.map((part) => (
                <td
                  key={part.key}
                  role="cell"
                  className={cn(
                    responsiveTable.cell,
                    'tabular-nums lg:text-right max-lg:order-3 max-lg:text-xs max-lg:even:text-left max-lg:odd:text-right',
                  )}
                >
                  <span className="text-muted-foreground lg:hidden">{part.label} </span>
                  {money(split[part.key])}
                </td>
              ))}
              <td role="cell" className={cn(responsiveTable.cell, 'text-right tabular-nums max-lg:order-2')}>
                {money(split.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
