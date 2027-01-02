import { useState } from 'react'

/**
 * Campo de nota do usuário (separado da descrição do banco). Salva ao sair do campo ou com
 * Enter, e só quando o texto mudou.
 */
export function NoteInput({
  id,
  label,
  value,
  onSave,
  unsaved,
  onDraft,
}: {
  id: string
  label: string
  value: string
  onSave: (note: string) => void
  /** Texto digitado que o servidor ainda não confirmou: o campo volta com ele ao ser reaberto. */
  unsaved?: string
  onDraft: (note: string | null) => void
}) {
  const [draft, setDraft] = useState(unsaved ?? value)
  const [lastValue, setLastValue] = useState(value)
  // Se o servidor devolver outro valor (ex.: depois de salvar), o rascunho acompanha.
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(value)
  }

  function commit() {
    if (draft.trim() !== value.trim()) onSave(draft)
  }

  return (
    <input
      id={id}
      type="text"
      aria-label={label}
      placeholder="Adicionar nota"
      maxLength={500}
      value={draft}
      onChange={(event) => {
        const text = event.target.value
        setDraft(text)
        onDraft(text.trim() === value.trim() ? null : text)
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
      className="min-h-9 w-full min-w-[10rem] rounded-lg border border-input bg-card px-2 text-sm placeholder:text-muted-foreground"
    />
  )
}
