import type { AppModule } from '@/lib/modules'

/**
 * Módulos que só têm dados inventados (spec 0131). Nenhum ainda.
 *
 * Primeira trava: sem `VITE_DEMO_MOCKS=1` na compilação, esta lista fica vazia e o código das telas
 * fictícias sai do pacote. A segunda trava (usuário `demo`) está em `use-modules.ts`.
 */
const ALL: AppModule[] = []

// Escrito por extenso, sem função no meio: é assim que o Vite consegue descartar o que não entra.
export const MOCK_MODULES: AppModule[] = import.meta.env.VITE_DEMO_MOCKS === '1' ? ALL : []
