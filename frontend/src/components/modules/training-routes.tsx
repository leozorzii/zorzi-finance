import { lazy, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import { DemoBlocks, DemoProgress } from '@/components/training/demo-blocks'
// Sem `lazy`: treinos abre sem o servidor, e aí não dá para baixar mais nada.
import { NotFoundPage } from '@/components/not-found-page'
import { useTrainingSync, useTrainingTheme } from '@/hooks/use-training'

const loadToday = () => import('@/pages/training/today-page')
const loadTemplates = () => import('@/pages/training/templates-page')
const loadHistory = () => import('@/pages/training/history-page')
const loadWeek = () => import('@/pages/training/week-page')
const TodayPage = lazy(() => loadToday().then((m) => ({ default: m.TodayPage })))
const TemplatesPage = lazy(() => loadTemplates().then((m) => ({ default: m.TemplatesPage })))

const HistoryPage = lazy(() => loadHistory().then((m) => ({ default: m.HistoryPage })))
const WeekPage = lazy(() => loadWeek().then((m) => ({ default: m.WeekPage })))

export function TrainingRoutes() {
  const { pathname } = useLocation()
  useTrainingTheme()
  useTrainingSync()
  // Baixa todas as páginas já na entrada: sem o servidor não dá mais para buscá-las.
  useEffect(() => {
    void Promise.all([loadToday(), loadTemplates(), loadHistory(), loadWeek()]).catch(() => {})
  }, [])
  return (
    <>
      <Routes>
        <Route path="/treinos" element={<TodayPage />} />
        <Route path="/treinos/historico" element={<HistoryPage />} />
        <Route path="/treinos/fichas" element={<TemplatesPage />} />
        <Route path="/treinos/semana" element={<WeekPage />} />
        <Route
          path="/treinos/progresso"
          element={<DemoProgress fallback={<NotFoundPage home="/treinos" homeLabel="Treinos" />} />}
        />
        <Route path="*" element={<NotFoundPage home="/treinos" homeLabel="Treinos" />} />
      </Routes>
      <DemoBlocks pathname={pathname} />
    </>
  )
}
