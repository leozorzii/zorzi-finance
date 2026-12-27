import { displayName } from '@/lib/display-name'
import type { RuleCondition, RuleField, RuleInput } from '@/types/api'

export const FIELD_LABEL: Record<RuleField, string> = {
  description: 'Descrição',
  bank_type: 'Tipo no banco',
  amount: 'Valor',
}

const TEXT_OPS = [
  { value: 'contains', label: 'contém' },
  { value: 'equals', label: 'é igual a' },
  { value: 'starts_with', label: 'começa com' },
  { value: 'ends_with', label: 'termina com' },
  { value: 'regex', label: 'combina com o padrão (regex)' },
]
const NUMBER_OPS = [
  { value: 'lt', label: 'menor que' },
  { value: 'lte', label: 'até' },
  { value: 'eq', label: 'igual a' },
  { value: 'gte', label: 'a partir de' },
  { value: 'gt', label: 'maior que' },
]

export const operatorsFor = (field: RuleField) => (field === 'amount' ? NUMBER_OPS : TEXT_OPS)

/** Condição das regras padrão que barra Pix recebido (ver `_shop` em backend/app/seed.py). */
const NOT_RECEIVED_PIX = '^(?!TRANSFERENCIA RECEBIDA)'

/** Uma condição em português: 'Descrição contém “UBER”'. Aceita condições quebradas. */
export function describeCondition(condition: Partial<RuleCondition>): string {
  const { field, op, value } = condition ?? {}
  if (field === 'bank_type' && op === 'regex' && value === NOT_RECEIVED_PIX) return 'Não é Pix recebido'
  if (field === 'amount' && Number(value) === 0) {
    if (op === 'lt') return 'É uma saída'
    if (op === 'gt') return 'É uma entrada'
  }
  const operator = field && FIELD_LABEL[field] ? operatorsFor(field).find((item) => item.value === op) : undefined
  if (!field || !operator) return 'Condição que o app não entende'
  return `${FIELD_LABEL[field]} ${operator.label.replace(' (regex)', '')} “${value}”`
}

/** "-1.234,50" ou "-1234.5" -> "-1234.50" do jeito que a API espera (ponto decimal, sem milhar). */
export function parseAmount(text: string): string {
  const clean = text.replace(/\s|R\$/g, '')
  return clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean
}

/**
 * Rascunho de regra a partir de um lançamento corrigido na prévia: mesmo nome legível (sem CNPJ nem
 * número de conta, que mudam) e a categoria que o usuário acabou de escolher.
 */
export function draftRule(
  row: { description: string; bank_type: string | null; amount: string },
  categoryId: string,
): RuleInput {
  const name = displayName(row.description, row.bank_type)
  const conditions: RuleCondition[] = row.description.trim()
    ? [{ field: 'description', op: 'contains', value: name.slice(0, 300) }]
    : [{ field: 'bank_type', op: 'equals', value: name }]
  // Pix com uma pessoa vai e volta: a regra de quem eu pago não deve pegar o que ela me paga.
  if (row.bank_type?.startsWith('Transferência')) {
    conditions.push({ field: 'amount', op: Number(row.amount) < 0 ? 'lt' : 'gt', value: '0' })
  }
  return { name: name.slice(0, 100), conditions, category_id: categoryId }
}
