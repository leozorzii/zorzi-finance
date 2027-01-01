import { Component } from 'react'
import type { ReactNode } from 'react'
import { primaryButtonClass, StateMessage } from '@/components/field'

interface Props {
  children: ReactNode
  onRetry: () => void
}

/**
 * Um erro de renderização (ou um pedaço do app que não baixou) troca só a página por um aviso; a
 * navegação fica de pé. React só oferece isso em componente de classe.
 */
export class PageErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-4">
        <StateMessage tone="error">Não foi possível mostrar esta página.</StateMessage>
        <button type="button" className={primaryButtonClass} onClick={this.props.onRetry}>
          Tentar de novo
        </button>
      </div>
    )
  }
}
