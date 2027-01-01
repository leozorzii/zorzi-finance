import { lazy, useEffect } from 'react'
import { Route, Routes } from 'react-router'
import { useTrainingSync, useTrainingTheme } from '@/hooks/use-training'

const loadToday = () => import('@/pages/training/today-page')
const loadTemplates = () => import('@/pages/training/templates-page')
const TodayPage = lazy(() => loadToday().then((m) => ({ default: m.TodayPage })))
const TemplatesPage = lazy(() => loadTemplates().then((m) => ({ default: m.TemplatesPage })))

export function TrainingRoutes() {
  useTrainingTheme()
  useTrainingSync()
  // Baixa as duas páginas já na entrada: sem o servidor não dá mais para buscá-las.
  useEffect(() => {
    void Promise.all([loadToday(), loadTemplates()]).catch(() => {})
  }, [])
  return (
    <Routes>
      <Route path="/treinos" element={<TodayPage />} />
      <Route path="/treinos/fichas" element={<TemplatesPage />} />
    </Routes>
  )
}
