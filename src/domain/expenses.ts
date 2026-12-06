import type { MinorUnits } from './money'
import type { Expense, ExpenseCategory } from './types'

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  achat_marchandises: 'Achat de marchandises',
  transport: 'Transport',
  emballage: 'Emballage',
  publicite: 'Publicité',
  livraison: 'Livraison',
  communication: 'Communication',
  autre: 'Autres dépenses',
}

export const EXPENSE_CATEGORIES = Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]

/**
 * Sums general expenses only — this is deliberately separate from any order's own cost fields
 * (packagingCost, deliveryCost, etc. on `Order`) so the same cost is never counted twice. An
 * expense optionally linked to an order (`orderId`) is for traceability/filtering only; it is
 * never subtracted again inside that order's own profitability calculation.
 */
export function totalExpenses(expenses: Expense[]): MinorUnits {
  return expenses.reduce((total, expense) => total + expense.amount, 0)
}

/** Sorted by total descending — the biggest expense category first, so it's immediately visible. */
export function totalByCategory(expenses: Expense[]): { category: ExpenseCategory; total: MinorUnits }[] {
  const byCategory = new Map<ExpenseCategory, MinorUnits>()
  for (const category of EXPENSE_CATEGORIES) byCategory.set(category, 0)
  for (const expense of expenses) byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + expense.amount)
  return EXPENSE_CATEGORIES.map((category) => ({ category, total: byCategory.get(category) ?? 0 }))
    .filter((entry) => entry.total > 0)
    .sort((a, b) => b.total - a.total)
}
