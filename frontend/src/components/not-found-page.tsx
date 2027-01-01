import { Link } from 'react-router'
import { primaryButtonClass } from '@/components/field'

/** Endereço que nenhuma rota do módulo atende. */
export function NotFoundPage({ home, homeLabel }: { home: string; homeLabel: string }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">Página não encontrada</h1>
      <p className="text-sm text-muted-foreground">Esse endereço não existe no app.</p>
      <Link to={home} className={`${primaryButtonClass} inline-flex items-center`}>
        Ir para {homeLabel}
      </Link>
    </div>
  )
}
