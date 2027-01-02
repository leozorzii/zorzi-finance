import { useEffect } from 'react'
import { useLocation } from 'react-router'

/**
 * O roteador não rola até o `#`. Rola quando o endereço pede o elemento `id` e o que fica acima dele já
 * carregou (`ready`; uma consulta com erro também conta), senão o conteúdo que chega o empurraria.
 */
export function useScrollToHash(id: string, ready: boolean) {
  const wanted = useLocation().hash === `#${id}`
  useEffect(() => {
    if (wanted && ready) document.getElementById(id)?.scrollIntoView?.()
  }, [id, wanted, ready])
  return wanted
}
