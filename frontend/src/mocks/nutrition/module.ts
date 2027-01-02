import { CalendarCheck, History, Star, Utensils } from 'lucide-react'
import type { AppModule } from '@/lib/modules'
import { NutritionRoutes } from './routes'

export const nutritionModule: AppModule = {
  id: 'nutrition',
  label: 'Nutrição',
  icon: Utensils,
  home: '/nutricao',
  prefix: '/nutricao',
  sections: [
    { to: '/nutricao', label: 'Hoje', short: 'Hoje', icon: CalendarCheck },
    { to: '/nutricao/historico', label: 'Histórico', short: 'Histórico', icon: History },
    { to: '/nutricao/favoritos', label: 'Favoritos', short: 'Favoritos', icon: Star },
  ],
  Routes: NutritionRoutes,
}
