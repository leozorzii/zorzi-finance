import { BookOpen, GraduationCap, History, Timer } from 'lucide-react'
import type { AppModule } from '@/lib/modules'
import { StudyRoutes } from './routes'

export const studyModule: AppModule = {
  id: 'study',
  label: 'Estudos',
  icon: GraduationCap,
  home: '/estudos',
  prefix: '/estudos',
  sections: [
    { to: '/estudos', label: 'Hoje', short: 'Hoje', icon: Timer },
    { to: '/estudos/materias', label: 'Matérias', short: 'Matérias', icon: BookOpen },
    { to: '/estudos/sessoes', label: 'Sessões', short: 'Sessões', icon: History },
  ],
  Routes: StudyRoutes,
}
