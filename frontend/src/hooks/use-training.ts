import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { queryKeys } from '@/lib/query-keys'
import * as queue from '@/lib/training-queue'
import * as store from '@/lib/training-store'
import { getStartData } from '@/lib/workouts-api'
import { syncThemeColor } from '@/theme/theme-color'

const RETRY_EVERY_MS = 30_000

/** Os rascunhos do aparelho, relidos a cada mudança (inclusive de outra aba). */
export function useDrafts() {
  useSyncExternalStore(store.subscribe, store.storeVersion)
  return store.listDrafts()
}

export const useServerReachable = () => useSyncExternalStore(queue.subscribeReachable, queue.isReachable)

/** O pacote para registrar: a cópia do aparelho aparece na hora e o servidor a atualiza. */
export function useStartData() {
  useSyncExternalStore(store.subscribe, store.storeVersion)
  const query = useQuery({
    queryKey: queryKeys.trainingStartData,
    queryFn: async () => {
      const data = await getStartData()
      store.saveStartData(data)
      return data
    },
    // Sem isso o TanStack Query pausa a consulta sem rede, e o esqueleto não acaba.
    networkMode: 'always',
  })
  return { data: store.readStartData() ?? query.data ?? null, error: query.error, retry: () => void query.refetch() }
}

/** Liga a fila enquanto o módulo está aberto: ao abrir, ao voltar, com a rede e a cada 30 s. */
export function useTrainingSync() {
  const client = useQueryClient()
  useEffect(() => {
    const send = () => void queue.flush().then(() => queue.prune())
    const onReturn = () => {
      if (document.visibilityState === 'visible') send()
    }
    const unsubscribe = queue.onAnswer(() => {
      void client.invalidateQueries({ queryKey: queryKeys.trainingStartData })
    })
    const timer = window.setInterval(() => {
      if (queue.unsentCount() > 0) send()
    }, RETRY_EVERY_MS)
    window.addEventListener('focus', onReturn)
    window.addEventListener('online', send)
    document.addEventListener('visibilitychange', onReturn)
    send()
    return () => {
      unsubscribe()
      window.clearInterval(timer)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('online', send)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [client])
}

/** A paleta do módulo vale enquanto ele está aberto (ver `[data-module]` no index.css). */
export function useTrainingTheme() {
  useLayoutEffect(() => {
    document.documentElement.dataset.module = 'training'
    syncThemeColor()
    return () => {
      delete document.documentElement.dataset.module
      syncThemeColor()
    }
  }, [])
}
