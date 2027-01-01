import { CalendarClock, ChartPie, FileUp, ListChecks, PiggyBank, ReceiptText, Repeat, Tags, Target, WalletCards } from 'lucide-react'
import type { AppModule, NavItem } from '@/lib/modules'
import { FinanceRoutes } from './finance-routes'

const main: NavItem[] = [
  { to: '/', label: 'Visão geral', short: 'Geral', icon: ChartPie },
  { to: '/transacoes', label: 'Transações', short: 'Transações', icon: ReceiptText },
  { to: '/metas', label: 'Metas', short: 'Metas', icon: Target },
  { to: '/importar', label: 'Importar', short: 'Importar', icon: FileUp },
]

const more: NavItem[] = [
  { to: '/gastos-fixos', label: 'Gastos fixos', short: 'Fixos', icon: Repeat },
  { to: '/investimentos', label: 'Investimentos', short: 'Investir', icon: PiggyBank },
  { to: '/parcelas', label: 'Parcelas', short: 'Parcelas', icon: CalendarClock },
  { to: '/categorias', label: 'Categorias', short: 'Categorias', icon: Tags },
  { to: '/regras', label: 'Regras', short: 'Regras', icon: ListChecks },
  { to: '/contas', label: 'Contas', short: 'Contas', icon: WalletCards },
]

/** As rotas de finanças não têm prefixo: já existiam antes dos módulos e não mudam. */
export const financeModule: AppModule = {
  id: 'finance',
  label: 'Finanças',
  home: '/',
  prefix: null,
  main,
  more,
  Routes: FinanceRoutes,
}
