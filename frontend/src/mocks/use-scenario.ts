import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'

/** Os estados que toda tela fictícia mostra além de "com dados". Saem de `?cenario=`; nada é guardado. */
const SCENARIOS = {
  primeira: 'Primeira visita',
  vazio: 'Sem registros no período',
  carregando: 'Carregando',
  erro: 'Falha',
  offline: 'Sem conexão',
}

export type Scenario = 'dados' | keyof typeof SCENARIOS | 'sem-peso' | 'poucas-series'

/** O que a tela diz sem nada para mostrar, e o que continua à mão (o formulário ou um atalho). */
export interface Empty {
  first: string
  none: string
  action?: ReactNode
}

export function useScenario(extra: Partial<Record<Scenario, string>> = {}) {
  const options: Partial<Record<Scenario, string>> = { dados: 'Com dados', ...SCENARIOS, ...extra }
  const [params, setParams] = useSearchParams()
  const asked = params.get('cenario') ?? ''
  const scenario = (Object.hasOwn(options, asked) ? asked : 'dados') as Scenario
  const choose = (next: string) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === 'dados') updated.delete('cenario')
        else updated.set('cenario', next)
        return updated
      },
      { replace: true },
    )
  return { scenario, options, choose }
}

export type ScenarioState = ReturnType<typeof useScenario>
