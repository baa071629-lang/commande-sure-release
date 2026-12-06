import { describe, expect, it } from 'vitest'
import { totalByCategory, totalExpenses } from './expenses'
import type { Expense } from './types'

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'e1',
    amount: 1000,
    currencyCode: 'XOF',
    category: 'transport',
    date: 0,
    description: '',
    orderId: null,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

describe('expenses', () => {
  it('sums all expenses regardless of category', () => {
    const expenses = [makeExpense({ amount: 1000 }), makeExpense({ id: 'e2', amount: 2000, category: 'emballage' })]
    expect(totalExpenses(expenses)).toBe(3000)
  })

  it('returns zero for an empty list', () => {
    expect(totalExpenses([])).toBe(0)
  })

  it('groups totals by category, omitting categories with nothing spent', () => {
    const expenses = [
      makeExpense({ category: 'transport', amount: 500 }),
      makeExpense({ id: 'e2', category: 'transport', amount: 500 }),
      makeExpense({ id: 'e3', category: 'publicite', amount: 2000 }),
    ]
    const result = totalByCategory(expenses)
    expect(result).toEqual([
      { category: 'publicite', total: 2000 },
      { category: 'transport', total: 1000 },
    ])
  })
})
