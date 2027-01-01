import { CalendarClock, ChartPie, FileUp, ListChecks, PiggyBank, ReceiptText, Repeat, Tags, Target, Wallet, WalletCards } from 'lucide-react'
import type { AppModule, NavItem } from '@/lib/modules'
import { FinanceRoutes } from './finance-routes'

const overview: NavItem = { to: '/', label: 'Visão geral', short: 'Geral', icon: ChartPie }
const transactions: NavItem = { to: '/transacoes', label: 'Transações', short: 'Transações', icon: ReceiptText }
const importFiles: NavItem = { to: '/importar', label: 'Importar', short: 'Importar', icon: FileUp }
const goals: NavItem = { to: '/metas', label: 'Metas', short: 'Metas', icon: Target }
const fixed: NavItem = { to: '/gastos-fixos', label: 'Gastos fixos', short: 'Fixos', icon: Repeat }
const installments: NavItem = { to: '/parcelas', label: 'Parcelas', short: 'Parcelas', icon: CalendarClock }
const investments: NavItem = { to: '/investimentos', label: 'Investimentos', short: 'Investir', icon: PiggyBank }
const categories: NavItem = { to: '/categorias', label: 'Categorias', short: 'Categorias', icon: Tags }
const rules: NavItem = { to: '/regras', label: 'Regras', short: 'Regras', icon: ListChecks }
const accounts: NavItem = { to: '/contas', label: 'Contas', short: 'Contas', icon: WalletCards }

/** As rotas de finanças não têm prefixo: já existiam antes dos módulos e não mudam. */
export const financeModule: AppModule = {
  id: 'finance',
  label: 'Finanças',
  icon: Wallet,
  home: '/',
  prefix: null,
  groups: [
    { label: 'Dia a dia', items: [overview, transactions, importFiles] },
    { label: 'Planejamento', items: [goals, fixed, installments, investments] },
    { label: 'Ajustes', items: [categories, rules, accounts] },
  ],
  main: [overview, transactions, goals, importFiles],
  more: [fixed, investments, installments, categories, rules, accounts],
  Routes: FinanceRoutes,
}
