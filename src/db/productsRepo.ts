import { db } from './schema'
import { generateId } from '../domain/id'
import type { Product } from '../domain/types'

export type NewProduct = Omit<Product, 'id' | 'createdAt' | 'updatedAt'>

export async function createProduct(data: NewProduct): Promise<Product> {
  const now = Date.now()
  const product: Product = { ...data, id: generateId(), createdAt: now, updatedAt: now }
  await db.products.add(product)
  return product
}

export async function updateProduct(id: string, patch: Partial<NewProduct>): Promise<void> {
  await db.products.update(id, { ...patch, updatedAt: Date.now() })
}

export async function archiveProduct(id: string): Promise<void> {
  await db.products.update(id, { archived: true, updatedAt: Date.now() })
}

/**
 * A product referenced by at least one order (its historical cost/price snapshot lives on that
 * order's `items`, not on the product itself — see `OrderItem`) is never hard-deleted: doing so
 * wouldn't erase the order's own figures, but it would break "view this product" links and make a
 * reused product impossible to tell apart from one that never existed. It's archived instead — it
 * disappears from `listActiveProducts` (so it can't be picked for a new order) while every past
 * order referencing it stays fully intact. Returns which outcome actually happened, so the caller
 * can tell the user.
 */
export async function deleteProduct(id: string): Promise<'deleted' | 'archived'> {
  const isReferenced = (await db.orders.filter((order) => order.items.some((item) => item.productId === id)).count()) > 0
  if (isReferenced) {
    await archiveProduct(id)
    return 'archived'
  }
  await db.products.delete(id)
  return 'deleted'
}

export async function listActiveProducts(): Promise<Product[]> {
  return db.products.filter((product) => !product.archived).sortBy('name')
}

export async function listAllProducts(): Promise<Product[]> {
  return db.products.orderBy('name').toArray()
}
