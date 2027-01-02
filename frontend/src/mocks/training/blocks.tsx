import { useLocation } from 'react-router'
import { MockBadge } from '../mock-badge'
import { NotSavedArea } from '../not-saved-area'
import { ScenarioSelect, ScenarioView } from '../scenario'
import { useScenario } from '../use-scenario'
import { HistoryBlocks } from './history-blocks'
import { TodayBlocks } from './today-blocks'

const PAGES = {
  '/treinos': {
    Blocks: TodayBlocks,
    empty: {
      first: 'Nenhum treino com carga ainda: a sugestão, a evolução e os recordes aparecem depois dos primeiros.',
      none: 'Nenhum treino com carga neste período.',
    },
  },
  '/treinos/historico': {
    Blocks: HistoryBlocks,
    empty: { first: 'Nenhuma corrida ou caminhada registrada ainda.', none: 'Nenhuma corrida ou caminhada neste período.' },
  },
}

/** Os blocos fictícios da tela de treinos aberta; as outras não têm. */
export default function TrainingBlocks() {
  const { pathname } = useLocation()
  const page = PAGES[pathname.toLowerCase().replace(/\/+$/, '') as keyof typeof PAGES]
  const state = useScenario()
  if (!page) return null
  const { Blocks, empty } = page
  return (
    <NotSavedArea>
      <div className="mx-auto mt-6 flex max-w-5xl flex-col gap-4 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MockBadge />
          {/* Só os blocos fictícios mudam: o registro de treino acima é de verdade. */}
          <ScenarioSelect {...state} />
        </div>
        <ScenarioView scenario={state.scenario} empty={empty} onRetry={() => state.choose('dados')}>
          <Blocks />
        </ScenarioView>
      </div>
    </NotSavedArea>
  )
}
