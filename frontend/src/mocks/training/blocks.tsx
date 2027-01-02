import { useLocation } from 'react-router'
import { MockBadge } from '../mock-badge'
import { NotSavedArea } from '../not-saved-area'
import { HistoryBlocks } from './history-blocks'
import { TodayBlocks } from './today-blocks'

const PAGES = { '/treinos': TodayBlocks, '/treinos/historico': HistoryBlocks }

/** Os blocos fictícios da tela de treinos aberta; as outras não têm. */
export default function TrainingBlocks() {
  const { pathname } = useLocation()
  const Blocks = PAGES[pathname.toLowerCase().replace(/\/+$/, '') as keyof typeof PAGES]
  if (!Blocks) return null
  return (
    <NotSavedArea>
      <div className="mx-auto mt-6 flex max-w-5xl flex-col gap-4 border-t border-border pt-4">
        <MockBadge />
        <Blocks />
      </div>
    </NotSavedArea>
  )
}
