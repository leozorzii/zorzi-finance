import type { AppModule, NavSection } from '@/lib/modules'
import type * as real from './registry'

// O que o app de uso real recebe no lugar de `registry.ts` (ver `vite.config.ts`). Os tipos saem
// de lá, para os dois não divergirem.
export const MOCK_MODULES: AppModule[] = []
export const TrainingDemo: typeof real.TrainingDemo = null
export const TrainingSuggestion: typeof real.TrainingSuggestion = null
export const TRAINING_SECTIONS: NavSection[] = []
export const TrainingProgress: typeof real.TrainingProgress = null
