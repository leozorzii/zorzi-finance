import { MockBadge } from '../mock-badge'
import { EXERCISES } from './data'
import { suggestLoad } from './rules'

/**
 * A carga sugerida (spec 0101), dentro do registro de verdade. É só texto: um bloco fictício não
 * preenche nem muda o treino.
 */
export default function LoadSuggestion({ exercise }: { exercise: string }) {
  const known = EXERCISES.find((item) => item.name === exercise)
  const load = known ? suggestLoad(known.plan, known.history) : null
  if (load === null) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p>
        Carga sugerida: <strong className="tabular-nums">{load.toLocaleString('pt-BR')} kg</strong>
        <span className="text-muted-foreground"> (dois treinos batendo a meta)</span>
      </p>
      <MockBadge />
    </div>
  )
}
