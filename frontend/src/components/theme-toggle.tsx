import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/theme/theme-context'

/** Alterna claro/escuro. Fica no slot da navbar enquanto ela não existe. */
export function ThemeToggle() {
  const { resolved, setTheme } = useTheme()
  const dark = resolved === 'dark'
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'}
      className="grid size-11 place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
    >
      {dark ? <Sun className="size-[18px]" aria-hidden="true" /> : <Moon className="size-[18px]" aria-hidden="true" />}
    </button>
  )
}
