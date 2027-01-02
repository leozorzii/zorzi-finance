import { Trophy } from 'lucide-react'
import { lazy } from 'react'
import type { ComponentType } from 'react'
import type { AppModule, NavSection } from '@/lib/modules'
import { healthModule } from './health/module'
import { nutritionModule } from './nutrition/module'
import { studyModule } from './study/module'

/**
 * Módulos que só têm dados inventados (spec 0131). A única porta de entrada deles no app.
 *
 * Primeira trava: sem `VITE_DEMO_MOCKS=1`, o `vite.config.ts` troca este arquivo por
 * `registry.off.ts`, e nada daqui entra no pacote. A segunda (usuário `demo`) está em `use-modules.ts`.
 */
export const MOCK_MODULES: AppModule[] = [healthModule, nutritionModule, studyModule]

/** Blocos fictícios dentro das telas de treino, que são de verdade. */
export const TrainingDemo: ComponentType | null = lazy(() => import('./training/blocks'))

/** A carga sugerida dentro do registro de treino (só texto). */
export const TrainingSuggestion: ComponentType<{ exercise: string }> | null = lazy(() => import('./training/suggestion'))

/** A seção Progresso de Treinos (spec 0101): o item de menu e a página, ainda só com dados inventados. */
export const TRAINING_SECTIONS: NavSection[] = [
  { to: '/treinos/progresso', label: 'Progresso', short: 'Progresso', icon: Trophy },
]
export const TrainingProgress: ComponentType | null = lazy(() => import('./training/progress-page'))
