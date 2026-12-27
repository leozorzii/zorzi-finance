import { UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from './auth-context'

const itemClass =
  'flex min-h-11 w-full cursor-pointer items-center rounded-xl px-3 text-left text-sm font-medium text-foreground hover:bg-secondary'

/** Botão do topo com "Trocar senha" e "Sair". */
export function AccountMenu() {
  const { username, logout, changingPassword } = useAuth()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelId = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    const onOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label="Minha conta"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setError(null)
          setOpen((value) => !value)
        }}
        className="grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
      >
        <UserRound className="size-[18px]" aria-hidden="true" />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 top-full z-50 mt-2 w-52 rounded-2xl border border-border bg-popover p-2 shadow-lg"
      >
        <p className="truncate px-3 py-1 text-xs text-muted-foreground">{username}</p>
        <Link to="/senha" className={itemClass} onClick={() => setOpen(false)}>
          Trocar senha
        </Link>
        <button
          type="button"
          className={itemClass + ' disabled:cursor-not-allowed disabled:opacity-50'}
          disabled={changingPassword}
          onClick={() => void logout().catch((failure: Error) => setError(failure.message))}
        >
          Sair
        </button>
        {error && (
          <p role="alert" className="px-3 py-1 text-xs text-negative">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
