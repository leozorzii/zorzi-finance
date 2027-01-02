import { Pencil, Star, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { controlClass, Field, ghostButtonClass, primaryButtonClass } from '@/components/field'
import { cardClass } from '@/components/training/styles'
import { cn } from '@/lib/utils'
import { MockPage } from '../mock-page'
import { useNotSaved } from '../not-saved'
import { FAVORITES } from './data'
import { DetailFields } from './meals'
import { values } from './totals'

export default function FavoritesPage() {
  return (
    <MockPage title="Favoritos" subtitle="Um toque em Hoje registra o favorito com o horário de agora"
      empty={{
        first: 'Nenhum favorito ainda. Guarde o que você come sempre.',
        none: 'Nenhum favorito usado neste período.',
        action: <NewFavorite />,
      }}
    >
      <Favorites />
    </MockPage>
  )
}

function Favorites() {
  const say = useNotSaved()
  return (
    <>
      <ul className={cardClass}>
        {FAVORITES.map((favorite, index) => (
          <li key={favorite.text} className="border-t border-border py-2 first:border-t-0">
            <div className="flex items-center gap-3">
              <Star aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{favorite.text}</p>
                <p className="text-xs text-muted-foreground">{values(favorite) || 'sem valores'}</p>
              </div>
            </div>
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                <Pencil aria-hidden className="size-4" />
                Editar
              </summary>
              <div className="flex flex-col gap-3 pb-2">
                <DetailFields id={`favorite-${index}`} meal={favorite} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={ghostButtonClass} onClick={() => say('Salvar favorito')}>
                    Salvar favorito
                  </button>
                  <button type="button" className={cn(ghostButtonClass, 'gap-2')} onClick={() => say('Excluir favorito')}>
                    <Trash2 aria-hidden className="size-4" />
                    Excluir
                  </button>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <NewFavorite />
    </>
  )
}

function NewFavorite() {
  const say = useNotSaved()
  const create = (event: FormEvent) => {
    event.preventDefault()
    say('Criar favorito')
  }
  return (
    <form onSubmit={create} className={cn(cardClass, 'flex flex-col gap-3')}>
      <Field label="Novo favorito" htmlFor="favorite-text">
        <input id="favorite-text" className={cn(controlClass, 'text-base')} />
      </Field>
      <DetailFields id="favorite-new" meal={{}} />
      <button type="submit" className={primaryButtonClass}>
        Criar favorito
      </button>
    </form>
  )
}
