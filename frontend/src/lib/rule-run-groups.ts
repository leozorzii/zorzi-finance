import type { ProposedChange, RuleChangeChoice } from '@/types/api'

export interface ChangeGroup {
  key: string
  fromCategoryId: string | null
  toCategoryId: string
  ruleName: string | null
  /** false = lançamentos antigos, em que não se sabe quem escolheu a categoria. */
  originKnown: boolean
  changes: ProposedChange[]
}

/** Junta as mudanças iguais (mesmo de → para, mesma regra), das mais numerosas às menores. */
export function groupChanges(changes: ProposedChange[]): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>()
  for (const change of changes) {
    const key = [change.from_category_id, change.to_category_id, change.rule_name, change.origin_known].join('|')
    const group = groups.get(key) ?? {
      key,
      fromCategoryId: change.from_category_id,
      toCategoryId: change.to_category_id,
      ruleName: change.rule_name,
      originKnown: change.origin_known,
      changes: [],
    }
    group.changes.push(change)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.changes.length - a.changes.length)
}

/**
 * Já vem marcado só o que com certeza foi categorizado por regra. Nos lançamentos antigos a
 * categoria atual pode ter sido escolhida à mão, então quem marca é o usuário.
 */
export const preselected = (changes: ProposedChange[]): Set<string> =>
  new Set(changes.filter((change) => change.origin_known).map((change) => change.transaction_id))

export const toChoices = (changes: ProposedChange[], selected: ReadonlySet<string>): RuleChangeChoice[] =>
  changes
    .filter((change) => selected.has(change.transaction_id))
    .map(({ transaction_id, from_category_id, to_category_id }) => ({ transaction_id, from_category_id, to_category_id }))
