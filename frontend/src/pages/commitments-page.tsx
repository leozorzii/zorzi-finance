import { Link, useSearchParams } from 'react-router'
import { FixedExpensesPage } from '@/pages/fixed-expenses-page'
import { InstallmentsPage } from '@/pages/installments-page'
import { cn } from '@/lib/utils'

/** O que ainda vai sair: gastos fixos e parcelas. Cada um com o seu total; os dois não se somam. */
export function CommitmentsPage() {
  const [params] = useSearchParams()
  const installments = params.get('ver') === 'parcelas'
  const month = params.get('mes')
  const address = (view: 'fixos' | 'parcelas') => {
    const next = new URLSearchParams(month ? { mes: month } : {})
    if (view === 'parcelas') next.set('ver', view)
    const query = next.toString()
    return query ? `/compromissos?${query}` : '/compromissos'
  }
  const item = (active: boolean) =>
    cn(
      'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium',
      active ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
    )

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Compromissos" className="inline-flex gap-1 self-start rounded-full border border-border bg-card p-1">
        <Link to={address('fixos')} replace aria-current={installments ? undefined : 'true'} className={item(!installments)}>
          Gastos fixos
        </Link>
        <Link to={address('parcelas')} replace aria-current={installments ? 'true' : undefined} className={item(installments)}>
          Parcelas
        </Link>
      </nav>
      {installments ? <InstallmentsPage /> : <FixedExpensesPage />}
    </div>
  )
}
