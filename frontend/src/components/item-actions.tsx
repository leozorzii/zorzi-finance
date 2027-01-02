import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Editar, excluir, desfazer e afins de um item de lista: só aparecem depois de abrir o item.
 * É um `<details>` do próprio navegador, que já responde ao teclado e avisa se está aberto.
 */
export function ItemActions({ item, children, className }: { item: string; children: ReactNode; className?: string }) {
  // Fechar o item remonta o conteúdo: uma confirmação esquecida não fica armada para a próxima vez.
  const [closings, setClosings] = useState(0)
  return (
    <details
      className={cn('group min-w-0', className)}
      onToggle={(event) => !event.currentTarget.open && setClosings((count) => count + 1)}
    >
      <summary
        aria-label={`Opções de ${item}`}
        className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-secondary [&::-webkit-details-marker]:hidden"
      >
        Opções
        <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
      </summary>
      <div key={closings} className="flex flex-wrap items-center gap-2 pt-2">
        {children}
      </div>
    </details>
  )
}
