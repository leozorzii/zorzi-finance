import { displayName } from '@/lib/display-name'
import { cn } from '@/lib/utils'

/**
 * Identifica o lançamento com um nome legível (sem CNPJ, agência e conta). O texto original do
 * banco fica no tooltip e nunca é alterado; o tipo do banco aparece como segunda linha. Quando o
 * banco não manda descrição (ex.: "Pagamento de fatura"), o nome é o próprio tipo.
 */
export function DescriptionText({
  description,
  bankType,
  suffix,
}: {
  description: string
  bankType: string | null
  suffix?: string
}) {
  const hasDescription = description.trim().length > 0
  return (
    <div className="flex flex-col">
      <span
        title={hasDescription ? description : undefined}
        className={cn('font-medium', !hasDescription && 'italic text-muted-foreground')}
      >
        {displayName(description, bankType)}
        {suffix && <span className="ml-2 font-normal text-muted-foreground">{suffix}</span>}
      </span>
      {hasDescription && bankType && <span className="text-xs text-muted-foreground">{bankType}</span>}
    </div>
  )
}
