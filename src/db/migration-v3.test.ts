import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Simulates a device that already migrated to v2 (transaction history, currency-per-order)
// but predates the v3 fields (country, expenses, delivery-zone pricing, status history).
async function seedV2Database() {
  const legacyDb = new Dexie('CommandeSureDB')
  legacyDb.version(1).stores({
    settings: 'id',
    customers: 'id, name, phone, createdAt',
    products: 'id, name, category, archived, createdAt',
    orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
    counters: 'name',
  })
  legacyDb.version(2).stores({
    settings: 'id',
    customers: 'id, name, phone, archived, createdAt',
    products: 'id, name, category, archived, createdAt',
    orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
    counters: 'name',
  })
  await legacyDb.open()
  await legacyDb.table('settings').put({
    id: 1,
    businessName: 'Boutique v2',
    currencyCode: 'XOF',
    pinHash: null,
    pinSalt: null,
    orderSources: ['WhatsApp'],
    paymentMethods: ['Espèces'],
    deliveryCouriers: [],
    whatsappCountryCode: '221',
    theme: 'system',
    createdAt: 0,
    updatedAt: 0,
    // no countryCode — predates v3
  })
  await legacyDb.table('customers').put({
    id: 'c1',
    name: 'Awa',
    phone: '771234567',
    city: 'Dakar',
    neighborhood: 'Plateau',
    address: '',
    notes: '',
    archived: false,
    createdAt: 0,
    updatedAt: 0,
    // no secondPhone/countryCode/landmark — predates v3
  })
  await legacyDb.table('products').put({
    id: 'p1',
    name: 'Robe',
    description: '',
    imageDataUrl: null,
    purchaseCost: 4000,
    sellingPrice: 10000,
    category: 'Vêtements',
    quantity: 3,
    archived: false,
    createdAt: 0,
    updatedAt: 0,
    // no packagingCost — predates v3
  })
  legacyDb.close()
}

describe('schema migration v2 -> v3 preserves existing data and backfills new fields', () => {
  it('backfills countryCode, secondPhone, landmark, and packagingCost with safe defaults, without touching existing values', async () => {
    await seedV2Database()

    const { db } = await import('./schema')

    const settings = await db.settings.get(1)
    expect(settings?.countryCode).toBeNull() // new field, safe default
    expect(settings?.businessName).toBe('Boutique v2') // untouched existing field
    expect(settings?.whatsappCountryCode).toBe('221') // untouched existing field from v2

    const customer = await db.customers.get('c1')
    expect(customer?.secondPhone).toBe('')
    expect(customer?.countryCode).toBeNull()
    expect(customer?.landmark).toBe('')
    expect(customer?.name).toBe('Awa') // untouched

    const product = await db.products.get('p1')
    expect(product?.packagingCost).toBe(0)
    expect(product?.sellingPrice).toBe(10000) // untouched

    // New tables exist and are usable, starting empty.
    expect(await db.expenses.count()).toBe(0)
    expect(await db.deliveryZonePricing.count()).toBe(0)
    expect(await db.orderStatusHistory.count()).toBe(0)

    await db.expenses.add({
      id: 'e1',
      amount: 500,
      currencyCode: 'XOF',
      category: 'transport',
      date: Date.now(),
      description: 'Essence',
      orderId: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
    expect(await db.expenses.count()).toBe(1)
  })
})
