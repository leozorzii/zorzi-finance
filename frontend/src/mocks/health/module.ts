import { Activity, HeartPulse } from 'lucide-react'
import type { AppModule } from '@/lib/modules'
import { HealthRoutes } from './routes'

export const healthModule: AppModule = {
  id: 'health',
  label: 'Saúde',
  icon: HeartPulse,
  home: '/saude',
  prefix: '/saude',
  sections: [{ to: '/saude', label: '30 dias', short: '30 dias', icon: Activity }],
  Routes: HealthRoutes,
}
