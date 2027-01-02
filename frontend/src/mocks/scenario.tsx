import type { ReactNode } from 'react'
import type { Empty, Scenario, ScenarioState } from './use-scenario'
import { controlClass, ghostButtonClass, StateMessage } from '@/components/field'
import { cn } from '@/lib/utils'

export function ScenarioSelect({ scenario, options, choose }: ScenarioState) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      Cenário
      <select value={scenario} onChange={(event) => choose(event.target.value)} className={cn(controlClass, 'w-auto text-base')}>
        {Object.entries(options).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}

const FAILURES = {
  erro: 'Não foi possível carregar.',
  offline: 'Sem conexão com o servidor.',
}

/** O conteúdo da tela ou, nos outros cenários, o aviso do estado. */
export function ScenarioView({
  scenario,
  empty,
  onRetry,
  children,
}: {
  scenario: Scenario
  empty: Empty
  onRetry: () => void
  children: ReactNode
}) {
  if (scenario === 'carregando') return <StateMessage>Carregando…</StateMessage>
  if (scenario === 'erro' || scenario === 'offline') {
    return (
      <>
        <StateMessage tone="error">{FAILURES[scenario]}</StateMessage>
        <button type="button" onClick={onRetry} className={cn(ghostButtonClass, 'self-start')}>
          Tentar de novo
        </button>
      </>
    )
  }
  if (scenario === 'primeira' || scenario === 'vazio') {
    return (
      <>
        <StateMessage>{scenario === 'primeira' ? empty.first : empty.none}</StateMessage>
        {empty.action}
      </>
    )
  }
  return children
}
