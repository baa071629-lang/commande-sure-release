import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Simulates a device that already migrated to v5 (PIN security) but predates v6's append-only
// transaction history (voidedAt/voidReason), with a real order that already has a transaction.
async function seedV5Database() {
  const legacyDb = new Dexie('CommandeSureDB')
  for (let v = 1; v <= 5; v++) {
    legacyDb.version(v).stores({
      settings: 'id',
      customers: 'id, name, phone, archived, createdAt',
      products: 'id, name, category, archived, createdAt',
      orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
      counters: 'name',
      ...(v >= 3 ? { expenses: 'id, category, date, orderId', deliveryZonePricing: 'id, city, neighborhood', orderStatusHistory: 'id, orderId, changedAt' } : {}),
    })
  }
  await legacyDb.open()
  await legacyDb.table('orders').put({
    id: 'o1',
    orderNumber: 1,
    customerId: null,
    customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    items: [],
    source: 'WhatsApp',
    confirmationStatus: 'pending',
    deliveryStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'Espèces',
    currencyCode: 'XOF',
    transactions: [
      { id: 't1', type: 'full_payment', amount: 10000, date: 0, method: 'Espèces', reference: '' },
      // no voidedAt/voidReason — predates v6
    ],
    deliveryFeeCharged: 0,
    deliveryCost: 0,
    additionalDeliveryCosts: 0,
    packagingCost: 0,
    advertisingAllocation: 0,
    additionalExpenses: 0,
    courier: '',
    dispatchDate: null,
    deliveryDate: null,
    returnDate: null,
    refusalReason: '',
    returnRecovery: null,
    notes: '',
    createdAt: 0,
    updatedAt: 0,
  })
  legacyDb.close()
}

describe('schema migration v5 -> v6 backfills voidedAt/voidReason on existing transactions', () => {
  it('backfills every existing transaction as active (voidedAt: null), without touching its amount/date/method', async () => {
    await seedV5Database()

    const { db } = await import('./schema')

    const order = await db.orders.get('o1')
    expect(order?.transactions).toHaveLength(1)
    const transaction = order!.transactions[0]
    expect(transaction.voidedAt).toBeNull()
    expect(transaction.voidReason).toBe('')
    // The original financial data is completely untouched by the migration.
    expect(transaction.amount).toBe(10000)
    expect(transaction.method).toBe('Espèces')
    expect(transaction.id).toBe('t1')
  })
})
