import { Navigate, useLocation } from 'react-router'

/** Leva um endereço antigo ao novo, sem perder a consulta (`?mes=`) nem prender o botão voltar. */
export function Redirect({ to }: { to: string }) {
  const { search, hash } = useLocation()
  const target = new URL(to, 'http://app')
  for (const [name, value] of new URLSearchParams(search)) {
    if (!target.searchParams.has(name)) target.searchParams.set(name, value)
  }
  return <Navigate replace to={{ pathname: target.pathname, search: target.search, hash: target.hash || hash }} />
}
