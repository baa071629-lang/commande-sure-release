import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Simulates a device that already migrated to v8 (per-product currency) but predates v9's
// dedicated `reason` field on transactions, with a real refund transaction whose "reason" was
// previously (incorrectly) written into `reference`.
async function seedV8Database() {
  const legacyDb = new Dexie('CommandeSureDB')
  for (let v = 1; v <= 8; v++) {
    legacyDb.version(v).stores({
      settings: 'id',
      customers: 'id, name, phone, archived, createdAt',
      products: v >= 8 ? 'id, name, category, archived, currencyCode, createdAt' : 'id, name, category, archived, createdAt',
      orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, archived, createdAt',
      counters: 'name',
      ...(v >= 3
        ? { expenses: 'id, category, date, orderId', deliveryZonePricing: v >= 8 ? 'id, city, neighborhood, currencyCode' : 'id, city, neighborhood', orderStatusHistory: 'id, orderId, changedAt' }
        : {}),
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
      { id: 't1', type: 'full_payment', amount: 10000, date: 0, method: 'Espèces', reference: 'REF-1', voidedAt: null, voidReason: '' },
      // Pre-v9 refund: no `reason` field at all — predates its introduction.
      { id: 't2', type: 'partial_refund', amount: 2000, date: 1, method: 'Espèces', reference: '', voidedAt: null, voidReason: '' },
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
    archived: false,
    createdAt: 0,
    updatedAt: 0,
  })
  legacyDb.close()
}

describe('schema migration v8 -> v9 backfills `reason` on existing transactions', () => {
  it('backfills every existing transaction with reason: "", without touching reference/amount/method', async () => {
    await seedV8Database()

    const { db } = await import('./schema')

    const order = await db.orders.get('o1')
    expect(order?.transactions).toHaveLength(2)
    const [payment, refund] = order!.transactions
    expect(payment.reason).toBe('')
    expect(payment.reference).toBe('REF-1') // untouched — reference is a different field
    expect(payment.amount).toBe(10000)
    expect(refund.reason).toBe('')
    expect(refund.id).toBe('t2')
  })
})
