import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Simulates a device that already migrated to v4 (uiMode) but predates the v5 PIN-security fields.
async function seedV4Database() {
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
  legacyDb.version(4).stores({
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
    businessName: 'Boutique v4',
    countryCode: 'SN',
    currencyCode: 'XOF',
    pinHash: 'some-legacy-sha256-hash',
    pinSalt: 'some-salt',
    orderSources: ['WhatsApp'],
    paymentMethods: ['Espèces'],
    deliveryCouriers: [],
    whatsappCountryCode: '221',
    theme: 'system',
    uiMode: 'simple',
    createdAt: 0,
    updatedAt: 0,
    // no pinKdfIterations/pinFailedAttempts/pinLockedUntil — predates v5
  })
  legacyDb.close()
}

describe('schema migration v4 -> v5 preserves existing data and backfills PIN-security fields', () => {
  it('backfills pinKdfIterations as null (legacy hash, verified via the fallback path) and attempt counters at zero', async () => {
    await seedV4Database()

    const { db } = await import('./schema')

    const settings = await db.settings.get(1)
    expect(settings?.pinKdfIterations).toBeNull()
    expect(settings?.pinFailedAttempts).toBe(0)
    expect(settings?.pinLockedUntil).toBeNull()
    // Existing PIN hash/salt are untouched — the user's existing PIN keeps working unchanged.
    expect(settings?.pinHash).toBe('some-legacy-sha256-hash')
    expect(settings?.pinSalt).toBe('some-salt')
    expect(settings?.businessName).toBe('Boutique v4') // untouched existing field
  })
})
