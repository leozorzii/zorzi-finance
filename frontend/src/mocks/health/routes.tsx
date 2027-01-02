import { lazy } from 'react'
import { Route, Routes } from 'react-router'
import { NotFoundPage } from '@/components/not-found-page'

const HealthPage = lazy(() => import('./health-page'))

export function HealthRoutes() {
  return (
    <Routes>
      <Route path="/saude" element={<HealthPage />} />
      <Route path="*" element={<NotFoundPage home="/saude" homeLabel="Saúde" />} />
    </Routes>
  )
}
