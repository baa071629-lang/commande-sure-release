import { db } from './schema'
import type { BackupFile } from '../domain/backup'
import type { Settings } from '../domain/types'

/**
 * Confirmed real bug fixed: every table used to be read with its own separate `toArray()` call —
 * if a write landed in between two of those reads (e.g. a new order saved mid-export, or a status
 * change recorded right after its order was already read), the resulting backup could capture a
 * cross-table snapshot that never actually existed at any single instant (an `orderStatusHistory`
 * entry for an order missing from `orders`, or vice versa). Reading every table inside ONE
 * `'r'` (readonly) Dexie transaction gives a single consistent point-in-time snapshot instead.
 */
export async function exportBackup(settings: Settings): Promise<BackupFile> {
  const [customers, products, orders, counters, expenses, deliveryZonePricing, orderStatusHistory] = await db.transaction(
    'r',
    [db.customers, db.products, db.orders, db.counters, db.expenses, db.deliveryZonePricing, db.orderStatusHistory],
    () =>
      Promise.all([
        db.customers.toArray(),
        db.products.toArray(),
        db.orders.toArray(),
        db.counters.toArray(),
        db.expenses.toArray(),
        db.deliveryZonePricing.toArray(),
        db.orderStatusHistory.toArray(),
      ]),
  )
  return {
    version: 3,
    exportedAt: Date.now(),
    settings,
    customers,
    products,
    orders,
    counters,
    expenses,
    deliveryZonePricing,
    orderStatusHistory,
  }
}

/** Replaces all local data with the contents of a validated backup, in one atomic transaction. */
export async function restoreBackup(data: BackupFile): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.customers, db.products, db.orders, db.counters, db.expenses, db.deliveryZonePricing, db.orderStatusHistory],
    async () => {
      await db.customers.clear()
      await db.products.clear()
      await db.orders.clear()
      await db.counters.clear()
      await db.expenses.clear()
      await db.deliveryZonePricing.clear()
      await db.orderStatusHistory.clear()
      await db.settings.put(data.settings)
      await db.customers.bulkAdd(data.customers)
      await db.products.bulkAdd(data.products)
      await db.orders.bulkAdd(data.orders)
      await db.counters.bulkAdd(data.counters)
      await db.expenses.bulkAdd(data.expenses)
      await db.deliveryZonePricing.bulkAdd(data.deliveryZonePricing)
      await db.orderStatusHistory.bulkAdd(data.orderStatusHistory)
    },
  )
}
