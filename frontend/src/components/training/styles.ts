import { controlClass, primaryButtonClass } from '@/components/field'
import { cn } from '@/lib/utils'

/** 16 px: abaixo disso o Safari do iPhone dá zoom ao tocar no campo. */
export const fieldClass = cn(controlClass, 'text-base')

/** O botão que registra: maior, ao alcance do polegar. */
export const confirmButtonClass = cn(primaryButtonClass, 'min-h-12 text-base')

/** Alvo de toque quadrado de 44 px, para os botões de −/+ e de ordem. */
export const stepButtonClass =
  'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-card text-lg font-medium text-foreground hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40'

export const cardClass = 'rounded-3xl border border-border bg-card p-4'

export const linkButtonClass = 'inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline'

export const storageWarning = (ok: boolean) =>
  ok
    ? 'Não deu para salvar no aparelho. O servidor recebeu.'
    : 'Não deu para salvar no aparelho, e o servidor não confirmou. Tente de novo.'
