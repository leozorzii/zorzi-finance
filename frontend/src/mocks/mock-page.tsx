import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { MockBadge } from './mock-badge'
import { NotSavedArea } from './not-saved-area'
import { ScenarioSelect, ScenarioView } from './scenario'
import { useScenario } from './use-scenario'
import type { Empty, Scenario } from './use-scenario'

/** O destaque escolhido para um cartão, em finanças, não colore os outros módulos. */
function useNeutralAccent() {
  useLayoutEffect(() => {
    const root = document.documentElement
    const bank = root.dataset.bank
    root.dataset.bank = 'all'
    return () => {
      root.dataset.bank = bank
    }
  }, [])
}

/** Moldura de toda tela fictícia: título, selo e o aviso de que nada é salvo. */
export function MockPage({
  title,
  subtitle,
  empty,
  extraScenarios,
  children,
}: {
  title: string
  subtitle?: string
  empty: Empty
  extraScenarios?: Partial<Record<Scenario, string>>
  children: ReactNode
}) {
  useNeutralAccent()
  const state = useScenario(extraScenarios)
  return (
    <NotSavedArea>
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ScenarioSelect {...state} />
            <MockBadge />
          </div>
        </div>
        <ScenarioView scenario={state.scenario} empty={empty} onRetry={() => state.choose('dados')}>
          {children}
        </ScenarioView>
      </div>
    </NotSavedArea>
  )
}
