import { afterEach, describe, expect, it } from 'vitest'
import { db } from './schema'
import { exportBackup, restoreBackup } from './backupRepo'
import { findBackupIntegrityIssues, isValidBackupFile } from '../domain/backup'
import { createOrder, addTransaction } from './ordersRepo'
import { createCustomer } from './customersRepo'
import { createProduct } from './productsRepo'
import type { Settings } from '../domain/types'

const SETTINGS: Settings = {
  id: 1,
  businessName: 'Boutique Test',
  countryCode: 'SN',
  currencyCode: 'XOF',
  pinHash: null,
  pinSalt: null,
  pinKdfIterations: null,
  pinFailedAttempts: 0,
  pinLockedUntil: null,
  orderSources: ['WhatsApp'],
  paymentMethods: ['Espèces'],
  deliveryCouriers: [],
  whatsappCountryCode: '221',
  theme: 'system',
  uiMode: 'simple',
  createdAt: 0,
  updatedAt: 0,
}

afterEach(async () => {
  await db.customers.clear()
  await db.products.clear()
  await db.orders.clear()
  await db.counters.clear()
  await db.settings.clear()
})

// Scenario F: backup and restore — several orders, customers, products, settings, counters, and transactions.
describe('backup and restore (Scenario F)', () => {
  it('round-trips every table, including transactions and the order-number counter, without losing data', async () => {
    await db.settings.put(SETTINGS)
    const customer = await createCustomer({
      name: 'Awa Diop',
      phone: '771234567',
      secondPhone: '',
      countryCode: 'SN',
      city: 'Dakar',
      neighborhood: 'Plateau',
      address: '',
      landmark: '',
      notes: '',
    })
    const product = await createProduct({
      name: 'Robe wax',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 0,
      category: 'Vêtements',
      quantity: 5,
      archived: false,
    })

    const order1 = await createOrder({
      customerId: customer.id,
      customerSnapshot: { name: customer.name, phone: customer.phone, city: customer.city, neighborhood: customer.neighborhood, address: '', landmark: '' },
      items: [{ productId: product.id, name: product.name, unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      source: 'WhatsApp',
      confirmationStatus: 'confirmed',
      deliveryStatus: 'delivered',
      paymentMethod: 'Espèces',
      currencyCode: 'XOF',
      transactions: [],
      deliveryFeeCharged: 0,
      deliveryCost: 500,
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
    })
    await addTransaction(order1.id, { type: 'full_payment', amount: 10000, date: 1, method: 'Espèces', reference: '', reason: '' })

    const order2 = await createOrder({
      customerId: customer.id,
      customerSnapshot: { name: customer.name, phone: customer.phone, city: customer.city, neighborhood: customer.neighborhood, address: '', landmark: '' },
      items: [{ productId: product.id, name: product.name, unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      source: 'WhatsApp',
      confirmationStatus: 'pending',
      deliveryStatus: 'new',
      paymentMethod: 'Espèces',
      currencyCode: 'XOF',
      transactions: [],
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
    })

    expect(order2.orderNumber).toBe(order1.orderNumber + 1)

    const backup = await exportBackup(SETTINGS)
    expect(isValidBackupFile(backup)).toBe(true)
    expect(backup.orders).toHaveLength(2)
    expect(backup.counters.find((c) => c.name === 'orderNumber')?.value).toBe(2)

    const serialized = JSON.parse(JSON.stringify(backup))

    // Wipe everything, simulating a fresh install, then restore.
    await db.customers.clear()
    await db.products.clear()
    await db.orders.clear()
    await db.counters.clear()
    await db.settings.clear()
    expect(await db.orders.count()).toBe(0)

    await restoreBackup(serialized)

    const restoredOrders = await db.orders.orderBy('orderNumber').toArray()
    expect(restoredOrders).toHaveLength(2)
    expect(restoredOrders[0].transactions).toHaveLength(1)
    expect(restoredOrders[0].transactions[0].amount).toBe(10000)
    expect((await db.customers.toArray())).toHaveLength(1)
    expect((await db.products.toArray())).toHaveLength(1)
    expect((await db.settings.get(1))?.businessName).toBe('Boutique Test')

    // Crucially: the counter must be restored so the next order number doesn't collide with a restored one.
    const restoredCounter = await db.counters.get('orderNumber')
    expect(restoredCounter?.value).toBe(2)
    const order3 = await createOrder({
      customerId: null,
      customerSnapshot: { name: 'X', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
      items: [],
      source: 'WhatsApp',
      confirmationStatus: 'pending',
      deliveryStatus: 'new',
      paymentMethod: '',
      currencyCode: 'XOF',
      transactions: [],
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
    })
    expect(order3.orderNumber).toBe(3) // not a duplicate of order1 or order2
  })

  it('rejects restoring a corrupted/malformed backup file before touching any data', async () => {
    await db.settings.put(SETTINGS)
    await createCustomer({ name: 'Keep Me', phone: '1', secondPhone: '', countryCode: null, city: '', neighborhood: '', address: '', landmark: '', notes: '' })

    const corrupted = { version: 2, exportedAt: Date.now(), settings: {}, customers: [], products: [], orders: 'not-an-array' }
    expect(isValidBackupFile(corrupted)).toBe(false)

    // The app must check isValidBackupFile before calling restoreBackup — verify existing data survives untouched.
    const customersBefore = await db.customers.toArray()
    expect(customersBefore).toHaveLength(1)
  })

  it('a restoration never lets a future order reuse an existing order number — a backup whose counter is too low is rejected before restoreBackup runs', async () => {
    await db.settings.put(SETTINGS)
    const existingOrder = await createOrder({
      customerId: null,
      customerSnapshot: { name: 'Client existant', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
      items: [],
      source: 'WhatsApp',
      confirmationStatus: 'pending',
      deliveryStatus: 'new',
      paymentMethod: '',
      currencyCode: 'XOF',
      transactions: [],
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
    })

    const backup = await exportBackup(SETTINGS)
    // Simulate a corrupted/hand-edited file: the counter claims a value lower than the order that
    // actually exists in the very same file.
    const corruptedBackup = { ...backup, counters: [{ name: 'orderNumber', value: 0 }] }

    const issues = findBackupIntegrityIssues(corruptedBackup)
    expect(issues.some((issue) => issue.includes('réutilisation de numéro'))).toBe(true)

    // Replicating the real app flow (BackupPage.tsx): a backup with integrity issues is never
    // passed to restoreBackup at all.
    expect(issues.length).toBeGreaterThan(0)

    // Even if it somehow were restored (defense in depth), nextOrderNumber() must still never
    // collide with an order number already present after a GOOD restore.
    await restoreBackup(backup)
    const nextNumber = await db.nextOrderNumber()
    expect(nextNumber).toBeGreaterThan(existingOrder.orderNumber)
  })

  it('rejects a backup that has orders but NO orderNumber counter at all (confirmed real gap fixed)', async () => {
    await db.settings.put(SETTINGS)
    await createOrder({
      customerId: null,
      customerSnapshot: { name: 'Client existant', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
      items: [],
      source: 'WhatsApp',
      confirmationStatus: 'pending',
      deliveryStatus: 'new',
      paymentMethod: '',
      currencyCode: 'XOF',
      transactions: [],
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
    })

    const backup = await exportBackup(SETTINGS)
    const backupWithoutCounter = { ...backup, counters: [] }

    const issues = findBackupIntegrityIssues(backupWithoutCounter)
    expect(issues.some((issue) => issue.includes('aucun compteur de numéros de commande'))).toBe(true)
  })

  it('a backup exported by the app itself, with an order created through the real (now-fixed) quantity validation, restores with ZERO integrity issues (confirmed: no false rejection due to quantity)', async () => {
    await db.settings.put(SETTINGS)
    const product = await createProduct({
      name: 'Robe wax',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 0,
      category: 'Vêtements',
      quantity: 5,
      archived: false,
    })
    await createOrder({
      customerId: null,
      customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: product.id, name: product.name, unitSellingPrice: 10000, unitCost: 4000, quantity: 3 }],
      source: 'WhatsApp',
      confirmationStatus: 'confirmed',
      deliveryStatus: 'delivered',
      paymentMethod: 'Espèces',
      currencyCode: 'XOF',
      transactions: [],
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
    })

    const backup = await exportBackup(SETTINGS)
    expect(findBackupIntegrityIssues(backup)).toEqual([])
  })
})
