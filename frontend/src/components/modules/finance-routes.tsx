import { lazy } from 'react'
import { Route, Routes } from 'react-router'
import { NotFoundPage } from '@/components/not-found-page'
import { Redirect } from '@/components/redirect'

// Cada página é um pedaço à parte, baixado na primeira visita.
const AccountsPage = lazy(() => import('@/pages/accounts-page').then((m) => ({ default: m.AccountsPage })))
const AnalysisPage = lazy(() => import('@/pages/analysis-page').then((m) => ({ default: m.AnalysisPage })))
const CategoriesPage = lazy(() => import('@/pages/categories-page').then((m) => ({ default: m.CategoriesPage })))
const HomePage = lazy(() => import('@/pages/home-page').then((m) => ({ default: m.HomePage })))
const CommitmentsPage = lazy(() => import('@/pages/commitments-page').then((m) => ({ default: m.CommitmentsPage })))
const GoalsPage = lazy(() => import('@/pages/goals-page').then((m) => ({ default: m.GoalsPage })))
const ImportPage = lazy(() => import('@/pages/import-page').then((m) => ({ default: m.ImportPage })))
const InvestmentsPage = lazy(() => import('@/pages/investments-page').then((m) => ({ default: m.InvestmentsPage })))
const PasswordPage = lazy(() => import('@/pages/password-page').then((m) => ({ default: m.PasswordPage })))
const ReviewPage = lazy(() => import('@/pages/review-page').then((m) => ({ default: m.ReviewPage })))
const TransactionsPage = lazy(() => import('@/pages/transactions-page').then((m) => ({ default: m.TransactionsPage })))

export function FinanceRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/importar" element={<ImportPage />} />
      <Route path="/transacoes" element={<TransactionsPage />} />
      <Route path="/analise" element={<AnalysisPage />} />
      <Route path="/revisar" element={<ReviewPage />} />
      <Route path="/metas" element={<GoalsPage />} />
      <Route path="/compromissos" element={<CommitmentsPage />} />
      <Route path="/investimentos" element={<InvestmentsPage />} />
      <Route path="/categorias" element={<CategoriesPage />} />
      <Route path="/contas" element={<AccountsPage />} />
      <Route path="/senha" element={<PasswordPage />} />
      {/* Endereços de antes da spec 0140: favoritos continuam valendo. */}
      <Route path="/faturas" element={<Redirect to="/revisar#faturas" />} />
      <Route path="/gastos-fixos" element={<Redirect to="/compromissos" />} />
      <Route path="/parcelas" element={<Redirect to="/compromissos?ver=parcelas" />} />
      <Route path="/regras" element={<Redirect to="/categorias#regras" />} />
      <Route path="*" element={<NotFoundPage home="/" homeLabel="Início" />} />
    </Routes>
  )
}
