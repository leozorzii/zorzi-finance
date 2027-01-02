import { lazy } from 'react'
import { Route, Routes } from 'react-router'
import { NotFoundPage } from '@/components/not-found-page'

const TodayPage = lazy(() => import('./today-page'))
const HistoryPage = lazy(() => import('./history-page'))
const FavoritesPage = lazy(() => import('./favorites-page'))

export function NutritionRoutes() {
  return (
    <Routes>
      <Route path="/nutricao" element={<TodayPage />} />
      <Route path="/nutricao/historico" element={<HistoryPage />} />
      <Route path="/nutricao/favoritos" element={<FavoritesPage />} />
      <Route path="*" element={<NotFoundPage home="/nutricao" homeLabel="Nutrição" />} />
    </Routes>
  )
}
