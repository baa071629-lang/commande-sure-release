import { db } from './schema'
import { generateId } from '../domain/id'
import type { Expense } from '../domain/types'

export type NewExpense = Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>

export async function createExpense(data: NewExpense): Promise<Expense> {
  const now = Date.now()
  const expense: Expense = { ...data, id: generateId(), createdAt: now, updatedAt: now }
  await db.expenses.add(expense)
  return expense
}

export async function updateExpense(id: string, patch: Partial<NewExpense>): Promise<void> {
  await db.expenses.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteExpense(id: string): Promise<void> {
  await db.expenses.delete(id)
}

export async function listExpenses(): Promise<Expense[]> {
  return db.expenses.orderBy('date').reverse().toArray()
}
