import { lazy } from 'react'
import { Route, Routes } from 'react-router'
import { NotFoundPage } from '@/components/not-found-page'

const TodayPage = lazy(() => import('./today-page'))
const SubjectsPage = lazy(() => import('./subjects-page'))
const SessionsPage = lazy(() => import('./sessions-page'))

export function StudyRoutes() {
  return (
    <Routes>
      <Route path="/estudos" element={<TodayPage />} />
      <Route path="/estudos/materias" element={<SubjectsPage />} />
      <Route path="/estudos/sessoes" element={<SessionsPage />} />
      <Route path="*" element={<NotFoundPage home="/estudos" homeLabel="Estudos" />} />
    </Routes>
  )
}
