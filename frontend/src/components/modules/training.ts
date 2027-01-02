import { CalendarCheck, CalendarDays, ClipboardList, Dumbbell, History } from 'lucide-react'
import type { AppModule } from '@/lib/modules'
import { TrainingRoutes } from './training-routes'

export const trainingModule: AppModule = {
  id: 'training',
  label: 'Treinos',
  icon: Dumbbell,
  home: '/treinos',
  prefix: '/treinos',
  sections: [
    { to: '/treinos', label: 'Hoje', short: 'Hoje', icon: CalendarCheck },
    { to: '/treinos/historico', label: 'Histórico', short: 'Histórico', icon: History },
    { to: '/treinos/fichas', label: 'Fichas', short: 'Fichas', icon: ClipboardList },
    { to: '/treinos/semana', label: 'Semana', short: 'Semana', icon: CalendarDays },
  ],
  Routes: TrainingRoutes,
}
