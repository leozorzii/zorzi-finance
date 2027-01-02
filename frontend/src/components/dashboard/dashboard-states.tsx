import { Link } from 'react-router'
import { primaryButtonClass } from '@/components/field'

export function DashboardEmpty() {
  return (
    <div className="rounded-[28px] border border-dashed border-border bg-card px-6 py-16 text-center">
      <h2 className="m-0 text-lg font-semibold tracking-[-0.02em]">Ainda não há gastos até este mês</h2>
      <p className="mx-auto mb-5 mt-2 max-w-md text-sm text-muted-foreground">
        Importe a fatura ou o extrato para ver o gasto por dia, por categoria e por mês. Se já importou, escolha outro
        mês ou outro cartão.
      </p>
      <Link to="/importar" className={primaryButtonClass}>
        Importar um CSV
      </Link>
    </div>
  )
}

export function DashboardError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-[28px] border border-border bg-card px-6 py-12 text-center">
      <h2 className="m-0 text-lg font-semibold tracking-[-0.02em]">Não foi possível carregar o dashboard</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Verifique se a API está rodando e tente de novo.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 min-h-11 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-[filter] hover:brightness-110"
      >
        Tentar de novo
      </button>
    </div>
  )
}

export function ErrorBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <span>Não foi possível atualizar. Os números abaixo podem estar desatualizados.</span>
      <button type="button" onClick={onRetry} className="min-h-11 shrink-0 px-2 font-medium text-bank-ink underline underline-offset-4">
        Tentar de novo
      </button>
    </div>
  )
}
