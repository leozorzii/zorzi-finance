import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmButton } from '@/components/confirm-button'
import { StateMessage } from '@/components/field'
import { fetchPlanImports, undoPlanImport } from '@/lib/api-client'
import { formatDateTime } from '@/lib/format-date'
import { queryKeys } from '@/lib/query-keys'
import { plural } from './labels'
import { ItemActions } from '@/components/item-actions'

/** Planos já importados, com desfazer. Sem nenhum, não ocupa espaço. */
export function PlanHistory() {
  const client = useQueryClient()
  const imports = useQuery({ queryKey: queryKeys.planImports, queryFn: fetchPlanImports })
  const undo = useMutation({
    mutationFn: undoPlanImport,
    onSettled: async () => {
      void client.invalidateQueries({ queryKey: queryKeys.goalsAll })
      // Libera os destinos na prévia aberta. Uma resposta pedida antes de desfazer já nasceu velha:
      // sem cancelar, ela chegaria depois e ficaria valendo.
      await client.cancelQueries({ queryKey: queryKeys.planPreviewAll })
      void client.invalidateQueries({ queryKey: queryKeys.planPreviewAll })
      return client.invalidateQueries({ queryKey: queryKeys.planImports })
    },
  })

  return (
    <div className="flex flex-col gap-3">
      {undo.isSuccess && (
        <StateMessage>
          Plano desfeito: {plural(undo.data.removed, 'meta apagada', 'metas apagadas')}.
          {undo.data.kept > 0 &&
            ` ${plural(undo.data.kept, 'meta editada depois ficou', 'metas editadas depois ficaram')}.`}
        </StateMessage>
      )}
      {undo.isError && <StateMessage tone="error">{undo.error.message}</StateMessage>}
      {imports.isError && <StateMessage tone="error">{imports.error.message}</StateMessage>}
      {imports.data && imports.data.length > 0 && (
        <>
          <h3 className="text-sm font-semibold">Planos importados</h3>
          <ul className="divide-y divide-border rounded-[20px] border border-border">
            {imports.data.map((plan) => (
              <li key={plan.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <span className="min-w-0 break-words">
                  <span className="font-medium">{plan.filename}</span>
                  <span className="block text-muted-foreground">
                    Plano de {plan.year} · {formatDateTime(plan.created_at)} · {plural(plan.goals, 'meta', 'metas')}
                  </span>
                </span>
                <ItemActions item={plan.filename}>
                  <ConfirmButton
                    label="Desfazer"
                    ariaLabel={`Desfazer ${plan.filename}`}
                    question="Apagar as metas deste plano? As que você editou depois ficam."
                    confirmLabel="Sim, desfazer"
                    disabled={undo.isPending}
                    onConfirm={() => undo.mutate(plan.id)}
                  />
                </ItemActions>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
