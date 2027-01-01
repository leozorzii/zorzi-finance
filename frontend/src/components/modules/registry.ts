import type { AppModule } from '@/lib/modules'
import { financeModule } from './finance'

/**
 * Os módulos do app, na ordem do seletor. Um módulo só entra aqui quando tem telas de verdade: com
 * um só, o seletor nem aparece.
 */
export const MODULES: AppModule[] = [financeModule]
