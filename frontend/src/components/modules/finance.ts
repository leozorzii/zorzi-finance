import { ChartPie, PiggyBank, ReceiptText, Settings, Target, Wallet } from 'lucide-react'
import type { AppModule } from '@/lib/modules'
import { FinanceRoutes } from './finance-routes'

/** As rotas de finanças não têm prefixo: já existiam antes dos módulos e não mudam. */
export const financeModule: AppModule = {
  id: 'finance',
  label: 'Finanças',
  icon: Wallet,
  home: '/',
  prefix: null,
  sections: [
    { to: '/', label: 'Visão geral', short: 'Geral', icon: ChartPie },
    {
      to: '/transacoes',
      label: 'Transações',
      short: 'Transações',
      icon: ReceiptText,
      tabs: [
        { to: '/transacoes', label: 'Lançamentos' },
        { to: '/importar', label: 'Importar' },
        { to: '/faturas', label: 'Faturas' },
      ],
    },
    {
      to: '/metas',
      label: 'Planejar',
      short: 'Planejar',
      icon: Target,
      tabs: [
        { to: '/metas', label: 'Metas' },
        { to: '/gastos-fixos', label: 'Gastos fixos' },
        { to: '/parcelas', label: 'Parcelas' },
      ],
    },
    { to: '/investimentos', label: 'Investir', short: 'Investir', icon: PiggyBank },
    {
      to: '/categorias',
      label: 'Ajustes',
      short: 'Ajustes',
      icon: Settings,
      tabs: [
        { to: '/categorias', label: 'Categorias' },
        { to: '/regras', label: 'Regras' },
        { to: '/contas', label: 'Contas' },
        { to: '/senha', label: 'Senha' },
      ],
    },
  ],
  Routes: FinanceRoutes,
}
