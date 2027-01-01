import { useId } from 'react'
import { cn } from '@/lib/utils'
import { BANK_LABEL, BANKS, type Bank } from '@/types/bank'

/**
 * Seletor de cartão: "Todos" + dois mockups de cartão em CSS (só o nome do banco, sem logo oficial).
 * É um radiogroup nativo (<input type="radio"> escondido dentro de <label>): setas trocam a opção,
 * Tab entra e sai do grupo, e o leitor de tela anuncia "opção X de 3".
 */
export function BankCardSelector({
  value,
  onChange,
  className,
}: {
  value: Bank
  onChange: (bank: Bank) => void
  className?: string
}) {
  const name = useId()
  const legendId = `${name}-legend`

  return (
    <div className={cn('min-w-0', className)}>
      <div id={legendId} className="mb-2.5 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
        Cartão
      </div>
      <div role="radiogroup" aria-labelledby={legendId} className="grid grid-cols-3 gap-2 sm:flex sm:gap-3">
        {BANKS.map((bank) => (
          <label
            key={bank}
            className={cn(
              'group relative block cursor-pointer rounded-[18px] outline-none transition-[transform,box-shadow] duration-300 [transition-timing-function:cubic-bezier(.2,.9,.25,1)] sm:w-[212px] sm:min-w-0',
              'hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background',
              value === bank
                ? 'shadow-[0_0_0_2px_var(--bank-accent-ink),0_14px_32px_-16px_var(--bank-accent-ink)]'
                : 'shadow-sm',
            )}
          >
            <input
              type="radio"
              name={name}
              value={bank}
              checked={value === bank}
              onChange={() => onChange(bank)}
              className="peer sr-only"
            />
            <CardFace bank={bank} selected={value === bank} />
          </label>
        ))}
      </div>
    </div>
  )
}

function CardFace({ bank, selected }: { bank: Bank; selected: boolean }) {
  const base =
    'relative flex aspect-[1.586] w-full flex-col justify-between overflow-hidden rounded-[18px] border p-2.5 sm:p-3.5'

  if (bank === 'all') {
    return (
      <span className={cn(base, 'border-border bg-card text-card-foreground')}>
        <span aria-hidden="true" className="relative h-7 sm:h-9">
          <i className="absolute left-0 top-1 h-5 w-8 -rotate-6 rounded-md bg-[linear-gradient(135deg,var(--art-nubank-a),var(--art-nubank-b))] sm:h-6 sm:w-10" />
          <i className="absolute left-3 top-2 h-5 w-8 rotate-3 rounded-md bg-[linear-gradient(135deg,var(--art-inter-a),var(--art-inter-b))] sm:left-4 sm:h-6 sm:w-10" />
        </span>
        <FaceLabel selected={selected}>{BANK_LABEL.all}</FaceLabel>
      </span>
    )
  }

  const art =
    bank === 'nubank'
      ? 'border-transparent bg-[linear-gradient(135deg,var(--art-nubank-a),var(--art-nubank-b))] text-[var(--art-nubank-ink)]'
      : 'border-transparent bg-[linear-gradient(135deg,var(--art-inter-a),var(--art-inter-b))] text-[var(--art-inter-ink)]'
  return (
    <span className={cn(base, art)}>
      {/* Brilho e chip, só decoração */}
      <i aria-hidden="true" className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full bg-white/15 sm:size-32" />
      <i aria-hidden="true" className="relative h-4 w-6 rounded-[4px] bg-current opacity-30 sm:h-5 sm:w-7" />
      <FaceLabel selected={selected}>{BANK_LABEL[bank]}</FaceLabel>
    </span>
  )
}

function FaceLabel({ children, selected }: { children: string; selected: boolean }) {
  return (
    <span className="relative flex items-center justify-between gap-1">
      <span className="text-[13px] font-semibold tracking-[-0.02em] sm:text-[15px]">{children}</span>
      <span
        aria-hidden="true"
        className={cn(
          'grid size-4 place-items-center rounded-full border border-current text-[10px] leading-none transition-opacity sm:size-[18px]',
          selected ? 'opacity-100' : 'opacity-0',
        )}
      >
        ✓
      </span>
    </span>
  )
}
