import { House, PiggyBank, ReceiptText, Settings, Target, Wallet } from 'lucide-react'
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
    { to: '/', label: 'Início', short: 'Início', icon: House, also: ['/analise', '/revisar'] },
    {
      to: '/transacoes',
      label: 'Lançamentos',
      short: 'Lançamentos',
      icon: ReceiptText,
      also: ['/importar'],
    },
    {
      to: '/metas',
      label: 'Planejar',
      short: 'Planejar',
      icon: Target,
      tabs: [
        { to: '/metas', label: 'Metas' },
        { to: '/compromissos', label: 'Compromissos' },
      ],
    },
    { to: '/investimentos', label: 'Investir', short: 'Investir', icon: PiggyBank },
  ],
  settings: {
    to: '/categorias',
    label: 'Ajustes',
    short: 'Ajustes',
    icon: Settings,
    tabs: [
      { to: '/categorias', label: 'Categorias' },
      { to: '/contas', label: 'Contas' },
      { to: '/senha', label: 'Senha' },
    ],
  },
  Routes: FinanceRoutes,
}
