import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 768px)'

const subscribe = (changed: () => void) => {
  const media = window.matchMedia?.(QUERY)
  media?.addEventListener('change', changed)
  return () => media?.removeEventListener('change', changed)
}

/** Tela de computador ou tablet (`md` em diante). Sem `matchMedia`, vale o computador. */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(QUERY).matches ?? true)
}
