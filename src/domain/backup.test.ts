import { describe, expect, it } from 'vitest'
import { findBackupIntegrityIssues, isValidBackupFile, migrateLegacyBackup, migrateV2Backup, parseBackupFile } from './backup'
import type { BackupFile } from './backup'

const validOrder = {
  id: 'o1',
  orderNumber: 1,
  items: [],
  transactions: [],
  currencyCode: 'XOF',
}

const validSettings = {
  id: 1,
  businessName: '',
  countryCode: null,
  currencyCode: 'XOF',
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
}

function makeV3Backup(overrides: Record<string, unknown> = {}) {
  return {
    version: 3,
    exportedAt: Date.now(),
    settings: {},
    customers: [],
    products: [],
    counters: [],
    orders: [validOrder],
    expenses: [],
    deliveryZonePricing: [],
    orderStatusHistory: [],
    ...overrides,
  }
}

describe('isValidBackupFile', () => {
  it('accepts a well-formed v3 backup object', () => {
    expect(isValidBackupFile(makeV3Backup())).toBe(true)
  })

  it('rejects missing fields, wrong version, or malformed top-level data imported from an untrusted file', () => {
    expect(isValidBackupFile(null)).toBe(false)
    expect(isValidBackupFile({})).toBe(false)
    expect(isValidBackupFile({ ...makeV3Backup(), version: 2 })).toBe(false)
    expect(isValidBackupFile({ ...makeV3Backup(), customers: 'oops' })).toBe(false)
  })

  it('rejects a backup whose order entries are missing required fields (e.g. no transactions array)', () => {
    const malformedOrder = { id: 'o1', orderNumber: 1, items: [] } // missing transactions, currencyCode
    expect(isValidBackupFile(makeV3Backup({ orders: [malformedOrder] }))).toBe(false)
  })

  it('rejects a backup missing the counters table (would reset order numbering on restore)', () => {
    const { counters: _counters, ...withoutCounters } = makeV3Backup()
    expect(isValidBackupFile(withoutCounters)).toBe(false)
  })

  it('rejects a backup missing the expenses, delivery-zone-pricing, or order-status-history tables', () => {
    const { expenses: _e, ...withoutExpenses } = makeV3Backup()
    expect(isValidBackupFile(withoutExpenses)).toBe(false)
    const { deliveryZonePricing: _d, ...withoutZones } = makeV3Backup()
    expect(isValidBackupFile(withoutZones)).toBe(false)
    const { orderStatusHistory: _h, ...withoutHistory } = makeV3Backup()
    expect(isValidBackupFile(withoutHistory)).toBe(false)
  })
})

describe('migrateV2Backup (a backup exported before expenses/delivery-zone-pricing/status-history existed)', () => {
  function makeV2Backup() {
    return {
      version: 2,
      exportedAt: 1000,
      settings: { id: 1, businessName: 'Boutique V2', currencyCode: 'XOF' },
      customers: [{ id: 'c1', name: 'Client' }],
      products: [{ id: 'p1', name: 'Produit' }],
      orders: [validOrder],
      counters: [{ name: 'orderNumber', value: 1 }],
    }
  }

  it('backfills the new tables as empty arrays without touching existing data', () => {
    const migrated = migrateV2Backup(makeV2Backup())
    expect(migrated).not.toBeNull()
    expect(migrated!.expenses).toEqual([])
    expect(migrated!.deliveryZonePricing).toEqual([])
    expect(migrated!.orderStatusHistory).toEqual([])
    // archived/deliveryFeeCharged/returnRecovery are all backfilled, same as voidedAt/voidReason on its transactions
    expect(migrated!.orders).toEqual([{ ...validOrder, archived: false, deliveryFeeCharged: 0, returnRecovery: null }])
    expect(migrated!.settings.businessName).toBe('Boutique V2')
    expect(migrated!.version).toBe(3)
  })

  it('backfills customer/product fields added after v2 (secondPhone, countryCode, landmark, packagingCost)', () => {
    const migrated = migrateV2Backup(makeV2Backup())
    expect(migrated!.customers[0]).toMatchObject({ secondPhone: '', countryCode: null, landmark: '', archived: false })
    expect(migrated!.products[0]).toMatchObject({ packagingCost: 0 })
  })

  it('produces a result that itself passes the strict v3 validator', () => {
    expect(isValidBackupFile(migrateV2Backup(makeV2Backup()))).toBe(true)
  })

  it('returns null for data that is not a recognizable v2 backup', () => {
    expect(migrateV2Backup({ version: 3, foo: 'bar' })).toBeNull()
    expect(migrateV2Backup('not an object')).toBeNull()
    expect(migrateV2Backup(null)).toBeNull()
  })
})

describe('migrateLegacyBackup (a genuine v1 backup file, exported before the transaction-history model existed)', () => {
  function makeLegacyBackup() {
    return {
      version: 1,
      exportedAt: 1000,
      settings: { id: 1, businessName: 'Ancienne Boutique', currencyCode: 'GHS' },
      customers: [{ id: 'c1', name: 'Client' }],
      products: [{ id: 'p1', name: 'Produit' }],
      orders: [
        { id: 'o1', orderNumber: 5, items: [], amountCollected: 3000, paymentMethod: 'Espèces', updatedAt: 2000 },
        { id: 'o2', orderNumber: 9, items: [], amountCollected: 0, paymentMethod: '', updatedAt: 3000 },
      ],
      // no `counters` key — this table did not exist in v1 backups
    }
  }

  it('converts every order\'s amountCollected into an initial payment transaction, without fabricating one when nothing was paid', () => {
    const migrated = migrateLegacyBackup(makeLegacyBackup())
    expect(migrated).not.toBeNull()
    const order1 = migrated!.orders.find((o) => o.id === 'o1')!
    expect(order1.transactions).toHaveLength(1)
    expect(order1.transactions[0]).toMatchObject({ type: 'payment', amount: 3000, method: 'Espèces' })
    expect((order1 as unknown as { amountCollected?: number }).amountCollected).toBeUndefined()

    const order2 = migrated!.orders.find((o) => o.id === 'o2')!
    expect(order2.transactions).toEqual([]) // nothing paid — must not invent a transaction
  })

  it('snapshots the currency that was configured in the legacy backup\'s own settings, not a hardcoded default', () => {
    const migrated = migrateLegacyBackup(makeLegacyBackup())
    expect(migrated!.orders.every((o) => o.currencyCode === 'GHS')).toBe(true)
  })

  it('reconstructs a safe order-number counter from the highest order number present, preventing duplicates after restore', () => {
    const migrated = migrateLegacyBackup(makeLegacyBackup())
    const counter = migrated!.counters.find((c) => c.name === 'orderNumber')
    expect(counter?.value).toBe(9) // the highest orderNumber in the legacy file, not 0 and not a fabricated guess
  })

  it('backfills the tables introduced after v1 (counters already covered above) as empty, and new customer/product fields', () => {
    const migrated = migrateLegacyBackup(makeLegacyBackup())
    expect(migrated!.expenses).toEqual([])
    expect(migrated!.deliveryZonePricing).toEqual([])
    expect(migrated!.orderStatusHistory).toEqual([])
    expect(migrated!.customers[0]).toMatchObject({ secondPhone: '', countryCode: null, landmark: '', archived: false })
    expect(migrated!.products[0]).toMatchObject({ packagingCost: 0 })
  })

  it('produces a result that itself passes the strict v3 validator', () => {
    const migrated = migrateLegacyBackup(makeLegacyBackup())
    expect(isValidBackupFile(migrated)).toBe(true)
  })

  it('returns null for data that is neither a valid v1 backup nor a recognizable one', () => {
    expect(migrateLegacyBackup({ version: 3, foo: 'bar' })).toBeNull()
    expect(migrateLegacyBackup('not an object')).toBeNull()
    expect(migrateLegacyBackup(null)).toBeNull()
  })

  it('parseBackupFile transparently accepts a current v3 backup, a v2 one, and a legacy v1 one', () => {
    const v3 = makeV3Backup()
    // `archived`/`deliveryFeeCharged`/`returnRecovery`/settings fields were all added after the v3
    // format was already in use — a genuine v3 backup predating them has none, and they're
    // backfilled rather than causing the whole file to be rejected by the strict Zod schemas.
    expect(parseBackupFile(v3)).toEqual({
      ...v3,
      settings: {
        countryCode: null,
        whatsappCountryCode: '',
        uiMode: 'simple',
        pinKdfIterations: null,
        pinFailedAttempts: 0,
        pinLockedUntil: null,
      },
      orders: v3.orders.map((o) => ({ ...o, archived: false, deliveryFeeCharged: 0, returnRecovery: null })),
    })
    const v2 = { version: 2, exportedAt: 1, settings: {}, customers: [], products: [], counters: [], orders: [] }
    expect(parseBackupFile(v2)).not.toBeNull()
    expect(parseBackupFile(makeLegacyBackup())).not.toBeNull()
    expect(parseBackupFile({ garbage: true })).toBeNull()
  })

  it('confirmed critical regression fixed: a genuine v3 backup exported BEFORE products/delivery-zone tariffs had a currencyCode is still restorable, not rejected — product currencyCode/currencyAssumed and zone currencyCode are backfilled from the backup\'s own settings currency', () => {
    const v3 = makeV3Backup({
      settings: { id: 1, businessName: 'Boutique', currencyCode: 'XAF' },
      products: [{ id: 'p1', name: 'Robe', purchaseCost: 1000, sellingPrice: 2000, packagingCost: 0, category: '', quantity: 1, archived: false, createdAt: 0, updatedAt: 0 }],
      deliveryZonePricing: [{ id: 'z1', city: 'Douala', neighborhood: 'Akwa', feeCharged: 500, deliveryCost: 300, courier: '', usageCount: 1, updatedAt: 0 }],
    })
    const migrated = parseBackupFile(v3)
    expect(migrated).not.toBeNull()
    expect(migrated!.products[0].currencyCode).toBe('XAF')
    expect(migrated!.products[0].currencyAssumed).toBe(true)
    expect(migrated!.deliveryZonePricing[0].currencyCode).toBe('XAF')
    // None of the strict integrity checks run right before a real restore complain about a
    // missing/invalid currency on the product or the zone — the backfill made them valid.
    const issues = findBackupIntegrityIssues(migrated!)
    expect(issues.some((issue) => issue.toLowerCase().includes('devise') || issue.toLowerCase().includes('currency'))).toBe(false)
  })
})

describe('findBackupIntegrityIssues — 4.4, rejecting a structurally valid but internally corrupted backup', () => {
  function soundBackup(): BackupFile {
    return parseBackupFile({
      ...makeV3Backup(),
      settings: validSettings,
      counters: [{ name: 'orderNumber', value: 1 }], // matches order o1's orderNumber below — a genuinely sound file always has this
      customers: [
        {
          id: 'c1',
          name: 'Awa',
          phone: '771234567',
          secondPhone: '',
          countryCode: 'SN',
          city: 'Dakar',
          neighborhood: '',
          address: '',
          landmark: '',
          notes: '',
          archived: false,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      products: [
        {
          id: 'p1',
          name: 'Robe',
          description: '',
          imageDataUrl: null,
          currencyCode: 'XOF',
          currencyAssumed: false,
          purchaseCost: 400,
          sellingPrice: 1000,
          packagingCost: 0,
          category: '',
          quantity: 5,
          archived: false,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      orders: [
        {
          id: 'o1',
          orderNumber: 1,
          customerId: 'c1',
          customerSnapshot: { name: 'Awa', phone: '771234567', city: 'Dakar', neighborhood: '', address: '', landmark: '' },
          items: [{ productId: 'p1', name: 'Robe', unitSellingPrice: 1000, unitCost: 400, quantity: 1 }],
          source: 'WhatsApp',
          confirmationStatus: 'confirmed',
          deliveryStatus: 'delivered',
          paymentStatus: 'paid',
          paymentMethod: 'Espèces',
          transactions: [{ id: 't1', type: 'payment', amount: 1000, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' }],
          currencyCode: 'XOF',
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
        },
      ],
      expenses: [
        { id: 'e1', amount: 500, currencyCode: 'XOF', category: 'transport', date: 0, description: '', orderId: 'o1', createdAt: 0, updatedAt: 0 },
      ],
    }) as BackupFile
  }

  it('accepts a genuine v3-format backup exported before Order.archived existed — confirmed real regression avoided (backfilled, not rejected)', () => {
    const backup = soundBackup()
    const { archived: _drop, ...orderWithoutArchived } = backup.orders[0] as typeof backup.orders[0] & { archived: boolean }
    const reparsed = parseBackupFile({ ...backup, orders: [orderWithoutArchived] })
    expect(reparsed).not.toBeNull()
    expect(findBackupIntegrityIssues(reparsed!)).toEqual([])
  })

  it('accepts a backup whose references all resolve correctly and every field is well-formed', () => {
    expect(findBackupIntegrityIssues(soundBackup())).toEqual([])
  })

  it('flags duplicate customer IDs', () => {
    const backup = soundBackup()
    backup.customers.push({ ...backup.customers[0] })
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Clients en double'))).toBe(true)
  })

  it('flags two orders sharing the same orderNumber, even with different IDs — confirmed real gap fixed', () => {
    const backup = soundBackup() // contains order o1 with orderNumber: 1
    backup.orders.push({ ...backup.orders[0], id: 'o2' }) // different id, SAME orderNumber: 1
    backup.counters = [{ name: 'orderNumber', value: 1 }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Numéros de commande en double'))).toBe(true)
  })

  it('flags an order referencing a customer that does not exist in the file', () => {
    const backup = soundBackup()
    backup.orders[0].customerId = 'does-not-exist'
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('client qui n\'existe pas'))).toBe(true)
  })

  it('flags an order line referencing a product that does not exist in the file', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].productId = 'does-not-exist'
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('produit qui n\'existe pas'))).toBe(true)
  })

  it('flags an expense referencing an order that does not exist in the file', () => {
    const backup = soundBackup()
    backup.expenses[0].orderId = 'does-not-exist'
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('commande qui n\'existe pas'))).toBe(true)
  })

  it('flags an invalid (non-ISO-4217-shaped) currency code via the shared Zod schema', () => {
    const backup = soundBackup()
    backup.orders[0].currencyCode = 'oops'
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('currencyCode'))).toBe(true)
  })

  it('flags a transaction with a negative or zero amount via the shared Zod schema', () => {
    const backup = soundBackup()
    backup.orders[0].transactions[0].amount = -500
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('transactions'))).toBe(true)
  })

  it('flags an order whose non-voided refunds exceed its non-voided payments (confirmed real gap fixed)', () => {
    const backup = soundBackup()
    backup.orders[0].transactions = [
      { id: 't1', type: 'payment', amount: 1000, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
      { id: 't2', type: 'partial_refund', amount: 5000, date: 1, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
    ]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('transaction incohérente'))).toBe(true)
  })

  it('flags an order claiming paymentStatus "paid" with no payment transaction recorded at all — confirmed real gap fixed', () => {
    const backup = soundBackup()
    backup.orders[0].transactions = []
    backup.orders[0].paymentStatus = 'paid'
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('statut de paiement enregistré'))).toBe(true)
  })

  it('flags a full_refund that does not exactly match the net remaining refundable amount', () => {
    const backup = soundBackup()
    backup.orders[0].transactions = [
      { id: 't1', type: 'payment', amount: 10000, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
      { id: 't2', type: 'full_refund', amount: 4000, date: 1, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
    ]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('transaction incohérente'))).toBe(true)
  })

  it('accepts a sound order with several refunds AND voided transactions mixed in — voided ones are correctly ignored in the replay', () => {
    const backup = soundBackup()
    backup.orders[0].transactions = [
      { id: 't1', type: 'payment', amount: 10000, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
      { id: 't2', type: 'partial_refund', amount: 3000, date: 1, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
      // A voided refund for an amount that would otherwise be invalid (exceeds what's left) — must be ignored entirely.
      { id: 't3', type: 'partial_refund', amount: 999999, date: 2, method: '', reference: '', reason: '', voidedAt: 5, voidReason: 'erreur' },
      { id: 't4', type: 'full_refund', amount: 7000, date: 3, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' },
    ]
    backup.orders[0].paymentStatus = 'unpaid' // net collected ends at 10000 - 3000 - 7000 = 0, which derivePaymentStatus reports as "unpaid"
    expect(findBackupIntegrityIssues(backup)).toEqual([])
  })

  it('flags a product with a negative price (a field the old hand-written checks never covered)', () => {
    const backup = soundBackup()
    backup.products[0].sellingPrice = -1000
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Produit'))).toBe(true)
  })

  it('flags a product with a selling price of exactly ZERO in a backup — confirmed real gap fixed (rules now match ProductFormPage)', () => {
    const backup = soundBackup()
    backup.products[0].sellingPrice = 0
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Produit'))).toBe(true)
  })

  it('flags an order item with a selling price of exactly ZERO in a backup — confirmed real gap fixed (rules now match ItemsEditor)', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].unitSellingPrice = 0
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('unitSellingPrice'))).toBe(true)
  })

  it('ACCEPTS a legacy order item with a DECIMAL quantity (1.5) without modifying it — a real order saved before ItemsEditor enforced integers must stay restorable, never rejected or silently rounded', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].quantity = 1.5
    // Changing the quantity changes this order's own total (1000 × 1.5 = 1500) vs. the single 1000
    // payment already on it — paymentStatus must reflect that real, if unusual, historical state,
    // independent of the point being tested here (the quantity itself is accepted unmodified).
    backup.orders[0].paymentStatus = 'partial'
    expect(findBackupIntegrityIssues(backup)).toEqual([])
    // Nothing rewrites the value — the historical quantity (and therefore its already-computed totals) is untouched.
    expect(backup.orders[0].items[0].quantity).toBe(1.5)
  })

  it('ACCEPTS a legacy order item with a DECIMAL quantity of 2.75 the same way', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].quantity = 2.75
    backup.orders[0].paymentStatus = 'partial'
    expect(findBackupIntegrityIssues(backup)).toEqual([])
    expect(backup.orders[0].items[0].quantity).toBe(2.75)
  })

  it('still rejects a zero or negative order item quantity — backward compatibility for a legacy DECIMAL is not a blank check for any number', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].quantity = 0
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('quantity'))).toBe(true)
    backup.orders[0].items[0].quantity = -1.5
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('quantity'))).toBe(true)
  })

  it('rejects an order item quantity exceeding Number.MAX_SAFE_INTEGER — a corrupted/crafted file must not smuggle in an unsafe value', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].quantity = Number.MAX_SAFE_INTEGER + 1000
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('quantity'))).toBe(true)
  })

  it('rejects Infinity as an order item quantity', () => {
    const backup = soundBackup()
    backup.orders[0].items[0].quantity = Infinity
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Commande') && issue.includes('quantity'))).toBe(true)
  })

  it('flags a product with a negative quantity in a backup', () => {
    const backup = soundBackup()
    backup.products[0].quantity = -5
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Produit') && issue.includes('quantity'))).toBe(true)
  })

  it('flags a customer missing a required field (a gap the old shallow isPlainObject check never caught)', () => {
    const backup = soundBackup()
    delete (backup.customers[0] as Partial<typeof backup.customers[0]>).phone
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Client'))).toBe(true)
  })

  it('caps the number of reported issues per entity so one badly corrupted file does not produce an unreadable wall of text', () => {
    const backup = soundBackup()
    backup.products = Array.from({ length: 20 }, (_, i) => ({ ...backup.products[0], id: `p${i}`, sellingPrice: -1 }))
    const productIssues = findBackupIntegrityIssues(backup).filter((issue) => issue.includes('Produit'))
    expect(productIssues.length).toBeLessThanOrEqual(5)
  })

  it('flags a transaction ID that is duplicated across two different orders (would corrupt void/refund lookups by ID after restore)', () => {
    const backup = soundBackup()
    backup.orders.push({
      ...backup.orders[0],
      id: 'o2',
      transactions: [{ ...backup.orders[0].transactions[0], id: 't1' }], // same transaction id as order o1's
    })
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Transactions en double'))).toBe(true)
  })

  it('flags a delivery-zone-pricing entry duplicated by ID', () => {
    const backup = soundBackup()
    const zone = {
      id: 'z1',
      city: 'Dakar',
      neighborhood: 'Plateau',
      currencyCode: 'XOF',
      feeCharged: 1000,
      deliveryCost: 500,
      courier: '',
      usageCount: 1,
      updatedAt: 0,
    }
    backup.deliveryZonePricing = [zone, { ...zone }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Tarifs de zone en double'))).toBe(true)
  })

  it('flags an order-status-history entry duplicated by ID', () => {
    const backup = soundBackup()
    const entry = { id: 'h1', orderId: 'o1', field: 'deliveryStatus' as const, fromValue: 'new', toValue: 'preparing', changedAt: 0 }
    backup.orderStatusHistory = [entry, { ...entry }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('historique de statut en double'))).toBe(true)
  })

  it('flags an order-status-history entry referencing an order that does not exist in the file', () => {
    const backup = soundBackup()
    backup.orderStatusHistory = [{ id: 'h1', orderId: 'ghost-order', field: 'deliveryStatus', fromValue: 'new', toValue: 'preparing', changedAt: 0 }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('historique de statut référencent une commande'))).toBe(true)
  })

  it('flags invalid settings (e.g. an empty object missing every required field)', () => {
    const backup = soundBackup()
    backup.settings = {} as typeof backup.settings
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Réglages invalides'))).toBe(true)
  })

  it('flags a counter with a negative or non-integer value', () => {
    const backup = soundBackup()
    backup.counters = [{ name: 'orderNumber', value: -5 }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Compteur'))).toBe(true)
  })

  it('flags two counters sharing the same name — confirmed real gap fixed (Dexie keys counters by name, a duplicate would silently collide)', () => {
    const backup = soundBackup()
    backup.counters = [
      { name: 'orderNumber', value: 5 },
      { name: 'orderNumber', value: 99 },
    ]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('Compteurs en double'))).toBe(true)
  })

  it('flags an orderNumber counter lower than the highest order number actually present in the file — confirmed real gap fixed (would let a future order reuse an existing number)', () => {
    const backup = soundBackup() // contains order o1 with orderNumber: 1
    backup.counters = [{ name: 'orderNumber', value: 0 }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('réutilisation de numéro'))).toBe(true)
  })

  it('accepts an orderNumber counter that is exactly equal to, or greater than, the highest order number present', () => {
    const backup = soundBackup() // contains order o1 with orderNumber: 1
    backup.counters = [{ name: 'orderNumber', value: 1 }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('réutilisation de numéro'))).toBe(false)
    backup.counters = [{ name: 'orderNumber', value: 50 }]
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('réutilisation de numéro'))).toBe(false)
  })

  it('flags a file that has orders but NO orderNumber counter at all — confirmed real gap fixed (an absent counter is just as dangerous as a too-low one)', () => {
    const backup = soundBackup() // contains order o1 with orderNumber: 1
    backup.counters = [] // no counter at all, not even a wrong one
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('aucun compteur de numéros de commande'))).toBe(true)
  })

  it('does NOT flag a missing orderNumber counter when the file genuinely has no orders at all (nothing to collide with)', () => {
    const backup = soundBackup()
    backup.orders = []
    backup.counters = []
    expect(findBackupIntegrityIssues(backup).some((issue) => issue.includes('aucun compteur de numéros de commande'))).toBe(false)
  })
})
