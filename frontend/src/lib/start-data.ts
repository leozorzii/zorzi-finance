import * as store from './training-store'
import { getStartData } from './workouts-api'

/**
 * Busca o pacote de registro e grava a cópia do aparelho. Se um exercício mudou enquanto a
 * resposta vinha, ela é descartada e o pacote é pedido outra vez.
 */
export async function refreshStartData() {
  for (;;) {
    const revision = store.startDataRevision()
    const data = await getStartData()
    if (store.saveStartData(data, revision)) return data
  }
}
