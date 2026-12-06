import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Simulates a device that already migrated to v3 (country, expenses, delivery-zone pricing,
// status history) but predates the v4 `uiMode` preference.
async function seedV3Database() {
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
  legacyDb.version(3).stores({
    settings: 'id',
    customers: 'id, name, phone, archived, createdAt',
    products: 'id, name, category, archived, createdAt',
    orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
    counters: 'name',
    expenses: 'id, category, date, orderId',
    deliveryZonePricing: 'id, city, neighborhood',
    orderStatusHistory: 'id, orderId, changedAt',
  })
  await legacyDb.open()
  await legacyDb.table('settings').put({
    id: 1,
    businessName: 'Boutique v3',
    countryCode: 'SN',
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
    // no uiMode — predates v4
  })
  legacyDb.close()
}

describe('schema migration v3 -> v4 preserves existing data and backfills uiMode', () => {
  it('backfills uiMode as "simple" by default, without touching existing settings fields', async () => {
    await seedV3Database()

    const { db } = await import('./schema')

    const settings = await db.settings.get(1)
    expect(settings?.uiMode).toBe('simple')
    expect(settings?.businessName).toBe('Boutique v3') // untouched existing field
    expect(settings?.countryCode).toBe('SN') // untouched existing field from v3
  })
})
