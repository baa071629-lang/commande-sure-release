import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Builds a database under the same name as the app, but only declaring the OLD (v1) schema,
// to simulate a real device that installed the app before the v2 migration existed.
async function seedLegacyV1Database() {
  const legacyDb = new Dexie('CommandeSureDB')
  legacyDb.version(1).stores({
    settings: 'id',
    customers: 'id, name, phone, createdAt',
    products: 'id, name, category, archived, createdAt',
    orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
    counters: 'name',
  })
  await legacyDb.open()
  await legacyDb.table('settings').put({
    id: 1,
    businessName: 'Ancienne Boutique',
    currencyCode: 'GHS',
    pinHash: null,
    pinSalt: null,
    orderSources: ['whatsapp'],
    paymentMethods: ['Espèces'],
    deliveryCouriers: [],
    theme: 'system',
    createdAt: 0,
    updatedAt: 0,
  })
  await legacyDb.table('orders').put({
    id: 'legacy-order-paid',
    orderNumber: 7,
    customerId: null,
    customerSnapshot: { name: 'Ancien Client', phone: '123', city: '', neighborhood: '', address: '' },
    items: [{ productId: null, name: 'Vieux Produit', unitSellingPrice: 5000, unitCost: 2000, quantity: 1 }],
    source: 'whatsapp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'Espèces',
    amountCollected: 5000, // old single-number field, no transactions yet
    deliveryCost: 300,
    additionalDeliveryCosts: 0,
    packagingCost: 0,
    advertisingAllocation: 0,
    additionalExpenses: 0,
    courier: '',
    dispatchDate: null,
    deliveryDate: null,
    returnDate: null,
    refusalReason: '',
    notes: '',
    createdAt: 1000,
    updatedAt: 2000,
  })
  await legacyDb.table('orders').put({
    id: 'legacy-order-unpaid',
    orderNumber: 8,
    customerId: null,
    customerSnapshot: { name: 'X', phone: '', city: '', neighborhood: '', address: '' },
    items: [],
    source: 'whatsapp',
    confirmationStatus: 'pending',
    deliveryStatus: 'new',
    paymentStatus: 'unpaid',
    paymentMethod: '',
    amountCollected: 0,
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
    notes: '',
    createdAt: 0,
    updatedAt: 0,
  })
  await legacyDb.table('counters').put({ name: 'orderNumber', value: 8 })
  legacyDb.close()
}

describe('schema migration v1 -> v2 preserves existing data', () => {
  it('migrates legacy orders without losing or fabricating data, and keeps the order-number counter intact', async () => {
    await seedLegacyV1Database()

    // Import after seeding so this module's own Dexie instance (which declares v1 AND v2)
    // opens against the pre-existing v1 data and actually runs the upgrade path.
    const { db } = await import('./schema')

    const paidOrder = await db.orders.get('legacy-order-paid')
    expect(paidOrder).toBeDefined()
    expect(paidOrder!.currencyCode).toBe('GHS') // snapshotted from the settings that existed at migration time
    expect(paidOrder!.deliveryFeeCharged).toBe(0)
    expect(paidOrder!.returnRecovery).toBeNull()
    expect(paidOrder!.transactions).toHaveLength(1)
    expect(paidOrder!.transactions[0].amount).toBe(5000)
    expect(paidOrder!.transactions[0].type).toBe('payment')
    expect((paidOrder as unknown as { amountCollected?: number }).amountCollected).toBeUndefined()

    const unpaidOrder = await db.orders.get('legacy-order-unpaid')
    expect(unpaidOrder!.transactions).toEqual([]) // no prior payment — must not fabricate one

    // The counter must survive untouched so order numbering continues correctly (no duplicates after migration).
    const counter = await db.counters.get('orderNumber')
    expect(counter?.value).toBe(8)

    const settings = await db.settings.get(1)
    expect(settings?.whatsappCountryCode).toBe('') // new field backfilled with a safe default
    expect(settings?.businessName).toBe('Ancienne Boutique') // untouched existing field
  })
})
