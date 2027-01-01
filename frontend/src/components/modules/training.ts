import { CalendarCheck, CalendarDays, ClipboardList, Dumbbell, History } from 'lucide-react'
import type { AppModule, NavItem } from '@/lib/modules'
import { TrainingRoutes } from './training-routes'

const pages: NavItem[] = [
  { to: '/treinos', label: 'Hoje', short: 'Hoje', icon: CalendarCheck },
  { to: '/treinos/historico', label: 'Histórico', short: 'Histórico', icon: History },
  { to: '/treinos/fichas', label: 'Fichas', short: 'Fichas', icon: ClipboardList },
  { to: '/treinos/semana', label: 'Semana', short: 'Semana', icon: CalendarDays },
]

export const trainingModule: AppModule = {
  id: 'training',
  label: 'Treinos',
  icon: Dumbbell,
  home: '/treinos',
  prefix: '/treinos',
  groups: [{ label: 'Treinos', items: pages }],
  main: pages,
  more: [],
  Routes: TrainingRoutes,
}
