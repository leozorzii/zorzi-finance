import { useState } from 'react'
import { ghostButtonClass } from '@/components/field'

/**
 * Botão que pede confirmação ali mesmo, sem janela por cima. Ao abrir, o foco vai para "Cancelar":
 * um Enter repetido sem querer não apaga nada.
 */
export function ConfirmButton({
  label,
  ariaLabel,
  question,
  confirmLabel,
  onConfirm,
  disabled,
  className = ghostButtonClass,
}: {
  label: string
  ariaLabel?: string
  question: string
  confirmLabel: string
  onConfirm: () => void
  disabled?: boolean
  className?: string
}) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button type="button" aria-label={ariaLabel} className={className} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    )
  }
  return (
    <div role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
      <span className="text-sm">{question}</span>
      <button
        type="button"
        className={ghostButtonClass}
        disabled={disabled}
        onClick={() => {
          setAsking(false)
          onConfirm()
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" autoFocus className={ghostButtonClass} onClick={() => setAsking(false)}>
        Cancelar
      </button>
    </div>
  )
}
