import { createContext, useContext } from 'react'

export const NotSavedContext = createContext<(action: string) => void>(() => {})

/** Para os botões que salvariam: avisa, em vez de salvar. */
export const useNotSaved = () => useContext(NotSavedContext)
