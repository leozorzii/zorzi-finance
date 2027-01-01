import { BookOpen, NotebookPen } from 'lucide-react'
import { Route, Routes } from 'react-router'
import type { AppModule } from '@/lib/modules'

/** Segundo módulo de mentira: só existe nos testes, porque o app ainda tem um módulo. */
export function fakeModule(screens: AppModule['Routes'] = FakeRoutes): AppModule {
  const pages = [
    { to: '/treinos', label: 'Hoje', short: 'Hoje', icon: BookOpen },
    { to: '/treinos/historico', label: 'Histórico', short: 'Histórico', icon: NotebookPen },
  ]
  return {
    id: 'training',
    label: 'Treinos',
    home: '/treinos',
    prefix: '/treinos',
    icon: BookOpen,
    groups: [{ label: 'Treinos', items: pages }],
    main: pages,
    more: [],
    Routes: screens,
  }
}

// oxlint-disable-next-line react/only-export-components -- apoio de teste, sem fast refresh
function FakeRoutes() {
  return (
    <Routes>
      <Route path="/treinos" element={<h1>Treino de hoje</h1>} />
      <Route path="/treinos/historico" element={<h1>Histórico de treinos</h1>} />
    </Routes>
  )
}
