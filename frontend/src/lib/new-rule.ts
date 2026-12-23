import type { Rule } from '@/types/api'

export function newRule(categoryId: string): Rule {
  return { id: '', name: '', is_active: true, priority: 1, conditions: [{ field: 'description', op: 'contains', value: '' }], actions: { set_category: categoryId } }
}
