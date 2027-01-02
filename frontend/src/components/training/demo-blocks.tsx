import { Component, Suspense } from 'react'
import type { ReactNode } from 'react'
import { useDemoMocks } from '@/components/modules/use-modules'
import { TrainingDemo, TrainingProgress, TrainingSuggestion } from '@/mocks/registry'

/** Um bloco fictício que falha some: o registro de treino continua de pé. */
class Silent extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function Gate({ children }: { children: ReactNode }) {
  return useDemoMocks() ? children : null
}

/**
 * A carga sugerida dentro do registro, com as duas travas. Sem `VITE_DEMO_MOCKS` nem pergunta quem
 * é o usuário: o registro de verdade não muda em nada.
 */
export function DemoSuggestion({ exercise }: { exercise: string }) {
  if (!TrainingSuggestion || import.meta.env.VITE_DEMO_MOCKS !== '1') return null
  return (
    <Gate>
      <Silent>
        <Suspense fallback={null}>
          <TrainingSuggestion exercise={exercise} />
        </Suspense>
      </Silent>
    </Gate>
  )
}

/** A página Progresso, com as duas travas; sem elas, `fallback`. */
export function DemoProgress({ fallback }: { fallback: ReactNode }) {
  const demo = useDemoMocks()
  return demo && TrainingProgress ? <TrainingProgress /> : fallback
}

/** Os blocos fictícios dos treinos (spec 0101), com as duas travas. No app de uso real, nada. */
export function DemoBlocks({ pathname }: { pathname: string }) {
  if (!TrainingDemo) return null
  return (
    <Gate>
      {/* A `key` dá outra chance ao trocar de página. */}
      <Silent key={pathname}>
        <Suspense fallback={null}>
          <TrainingDemo />
        </Suspense>
      </Silent>
    </Gate>
  )
}
