import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** Bloco do Início: título, um atalho para a tela completa e o conteúdo. */
export function HomeCard({
  title,
  to,
  action,
  children,
}: {
  title: string
  /** Sem `to`, o bloco não tem atalho (já é a tela completa). */
  to?: string
  action?: string
  children: ReactNode
}) {
  return (
    <section aria-label={title} className="min-w-0 rounded-[28px] border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em]">{title}</h2>
        {to && (
          <Link to={to} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">
            {action}
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
