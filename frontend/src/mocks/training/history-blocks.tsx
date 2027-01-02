import { Footprints } from 'lucide-react'
import { cardClass } from '@/components/training/styles'
import { longDate } from '../dates'
import { OUTINGS } from './data'
import { pace } from './rules'

export function HistoryBlocks() {
  return (
    <section aria-label="Corridas e caminhadas" className={cardClass}>
      <h2 className="font-semibold">Corridas e caminhadas</h2>
      <ul>
        {OUTINGS.map((outing) => {
          const km = 'km' in outing ? outing.km : undefined
          return (
            <li key={outing.daysAgo} className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
              <Footprints aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{outing.kind}</p>
                <p className="text-xs text-muted-foreground">
                  {longDate(outing.daysAgo)} · {outing.minutes} min · esforço {outing.effort}
                </p>
              </div>
              <p className="text-right text-sm tabular-nums">
                {km === undefined ? (
                  'sem distância'
                ) : (
                  <>
                    <strong>{km.toLocaleString('pt-BR')} km</strong>
                    <br />
                    <span className="text-muted-foreground">{pace(outing.minutes, km)}</span>
                  </>
                )}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
