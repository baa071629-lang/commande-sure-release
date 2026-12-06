import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'

// Simulates a device that already migrated to v7 (Order.archived) but predates v8's
// Product.currencyCode / DeliveryZonePricing.currencyCode, with a real product and a real
// delivery-zone tariff that both predate those fields, plus a settings row with a known currency.
async function seedV7Database(settingsCurrency: string) {
  const legacyDb = new Dexie('CommandeSureDB')
  for (let v = 1; v <= 7; v++) {
    legacyDb.version(v).stores({
      settings: 'id',
      customers: 'id, name, phone, archived, createdAt',
      products: 'id, name, category, archived, createdAt',
      orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, ' + (v >= 7 ? 'archived, ' : '') + 'createdAt',
      counters: 'name',
      ...(v >= 3 ? { expenses: 'id, category, date, orderId', deliveryZonePricing: 'id, city, neighborhood', orderStatusHistory: 'id, orderId, changedAt' } : {}),
    })
  }
  await legacyDb.open()
  await legacyDb.table('settings').put({
    id: 1,
    businessName: 'Boutique',
    countryCode: 'SN',
    currencyCode: settingsCurrency,
    pinHash: null,
    pinSalt: null,
    pinKdfIterations: null,
    pinFailedAttempts: 0,
    pinLockedUntil: null,
    orderSources: ['WhatsApp'],
    paymentMethods: ['Espèces'],
    deliveryCouriers: [],
    whatsappCountryCode: '',
    theme: 'system',
    uiMode: 'simple',
    createdAt: 0,
    updatedAt: 0,
  })
  await legacyDb.table('products').put({
    id: 'p1',
    name: 'Robe wax',
    description: '',
    imageDataUrl: null,
    purchaseCost: 4000,
    sellingPrice: 10000,
    packagingCost: 500,
    category: '',
    quantity: 5,
    archived: false,
    createdAt: 0,
    updatedAt: 0,
    // no currencyCode / currencyAssumed — predates v8
  })
  await legacyDb.table('deliveryZonePricing').put({
    id: 'z1',
    city: 'Dakar',
    neighborhood: 'Plateau',
    feeCharged: 1000,
    deliveryCost: 500,
    courier: 'Baye',
    usageCount: 2,
    updatedAt: 0,
    // no currencyCode — predates v8
  })
  legacyDb.close()
}

describe('schema migration v7 -> v8 backfills currencyCode on products and delivery-zone tariffs', () => {
  it('uses the app\'s current currency setting as the documented fallback, and flags the product as currencyAssumed', async () => {
    await seedV7Database('XAF')

    const { db } = await import('./schema')

    const product = await db.products.get('p1')
    expect(product?.currencyCode).toBe('XAF')
    expect(product?.currencyAssumed).toBe(true)
    // The original financial data is completely untouched by the migration.
    expect(product?.purchaseCost).toBe(4000)
    expect(product?.sellingPrice).toBe(10000)
    expect(product?.packagingCost).toBe(500)

    const zone = await db.deliveryZonePricing.get('z1')
    expect(zone?.currencyCode).toBe('XAF')
    expect(zone?.feeCharged).toBe(1000)
    expect(zone?.deliveryCost).toBe(500)
  })
})
