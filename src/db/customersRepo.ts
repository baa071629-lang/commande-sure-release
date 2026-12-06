import { db } from './schema'
import { generateId } from '../domain/id'
import type { Customer } from '../domain/types'

export type NewCustomer = Omit<Customer, 'id' | 'createdAt' | 'updatedAt' | 'archived'>

export async function createCustomer(data: NewCustomer): Promise<Customer> {
  const now = Date.now()
  const customer: Customer = { ...data, id: generateId(), archived: false, createdAt: now, updatedAt: now }
  await db.customers.add(customer)
  return customer
}

export async function updateCustomer(id: string, patch: Partial<Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>>): Promise<void> {
  await db.customers.update(id, { ...patch, updatedAt: Date.now() })
}

/**
 * Archiving (not deleting) keeps existing orders' `customerId` valid and their history intact —
 * a hard delete would orphan references and break the customer detail page for past orders.
 */
export async function archiveCustomer(id: string): Promise<void> {
  await db.customers.update(id, { archived: true, updatedAt: Date.now() })
}

export async function unarchiveCustomer(id: string): Promise<void> {
  await db.customers.update(id, { archived: false, updatedAt: Date.now() })
}

export async function listCustomers(): Promise<Customer[]> {
  const all = await db.customers.orderBy('name').toArray()
  return all.filter((customer) => !customer.archived)
}
