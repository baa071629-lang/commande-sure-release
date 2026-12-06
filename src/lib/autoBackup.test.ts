import { afterEach, describe, expect, it, vi } from 'vitest'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import { db } from '../db/schema'
import { createOrder } from '../db/ordersRepo'
import { createCustomer } from '../db/customersRepo'
import { exportBackup } from '../db/backupRepo'
import { decryptBackupTextWithKey, encryptBackupTextWithKey } from '../domain/backupEncryption'
import { getOrCreateAutoBackupKey } from './autoBackupKey'
import {
  MAX_GENERATIONS,
  MIN_BACKUP_INTERVAL_MS,
  PERIODIC_SAFETY_INTERVAL_MS,
  computeDataFingerprint,
  getLatestAutoBackup,
  listAutoBackups,
  readAutoBackupStatus,
  restoreFromLatestAutoBackup,
  runAutoBackupIfDue,
  runAutoBackupNow,
  setAutoBackupEnabled,
} from './autoBackup'
import type { NewOrder } from '../db/ordersRepo'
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

const BASE_ORDER: NewOrder = {
  customerId: null,
  customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
  items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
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
}

async function clearAutoBackupFiles() {
  try {
    const result = await Filesystem.readdir({ path: 'auto-backups', directory: Directory.Data })
    for (const file of result.files) {
      await Filesystem.deleteFile({ path: `auto-backups/${file.name}`, directory: Directory.Data }).catch(() => {})
    }
  } catch {
    // directory doesn't exist yet — nothing to clear
  }
  await Filesystem.deleteFile({ path: 'auto-backup-status.json', directory: Directory.Data }).catch(() => {})
}

afterEach(async () => {
  await db.orders.clear()
  await db.customers.clear()
  await db.counters.clear()
  await clearAutoBackupFiles()
})

describe('computeDataFingerprint — cheap change detection', () => {
  it('changes when an order is added', async () => {
    const before = await computeDataFingerprint()
    await createOrder(BASE_ORDER)
    const after = await computeDataFingerprint()
    expect(after).not.toBe(before)
  })

  it('changes when an existing order is updated (e.g. a payment added), even with the same record count', async () => {
    const order = await createOrder(BASE_ORDER)
    const before = await computeDataFingerprint()
    await db.orders.update(order.id, { updatedAt: Date.now() + 1000 })
    const after = await computeDataFingerprint()
    expect(after).not.toBe(before)
  })

  it('stays the same when nothing changed', async () => {
    await createOrder(BASE_ORDER)
    const a = await computeDataFingerprint()
    const b = await computeDataFingerprint()
    expect(a).toBe(b)
  })

  it('issue 15: changes when settings are updated (e.g. the app currency), confirmed real gap fixed — settings used to be skipped entirely', async () => {
    await db.settings.put(SETTINGS)
    const before = await computeDataFingerprint()
    await db.settings.put({ ...SETTINGS, currencyCode: 'XAF' })
    const after = await computeDataFingerprint()
    expect(after).not.toBe(before)
    await db.settings.clear()
  })

  it('issue 15: changes when a delivery-zone tariff is added, confirmed real gap fixed', async () => {
    const before = await computeDataFingerprint()
    await db.deliveryZonePricing.add({
      id: 'z1',
      city: 'Dakar',
      neighborhood: 'Plateau',
      currencyCode: 'XOF',
      feeCharged: 1000,
      deliveryCost: 500,
      courier: '',
      usageCount: 1,
      updatedAt: Date.now(),
    })
    const after = await computeDataFingerprint()
    expect(after).not.toBe(before)
    await db.deliveryZonePricing.clear()
  })

  it('issue 15: changes when an order status history entry is recorded, confirmed real gap fixed', async () => {
    const before = await computeDataFingerprint()
    await db.orderStatusHistory.add({ id: 'h1', orderId: 'o1', field: 'deliveryStatus', fromValue: 'new', toValue: 'confirmed', changedAt: Date.now() })
    const after = await computeDataFingerprint()
    expect(after).not.toBe(before)
    await db.orderStatusHistory.clear()
  })

  it('issue 15: changes when a counter is bumped, confirmed real gap fixed', async () => {
    const before = await computeDataFingerprint()
    await db.counters.put({ name: 'orderNumber', value: 42 })
    const after = await computeDataFingerprint()
    expect(after).not.toBe(before)
    await db.counters.clear()
  })
})

describe('runAutoBackupIfDue / runAutoBackupNow — Scenario G: automatic backup after meaningful data changes', () => {
  it('creates a backup when data changed and enough time has passed since the last one', async () => {
    await createOrder(BASE_ORDER)
    const result = await runAutoBackupIfDue(SETTINGS, Date.now())
    expect(result).toBe('backed-up')
    const backups = await listAutoBackups()
    expect(backups).toHaveLength(1)
  })

  it('skips when nothing changed and the periodic interval has not elapsed', async () => {
    await createOrder(BASE_ORDER)
    const t0 = Date.now()
    expect(await runAutoBackupIfDue(SETTINGS, t0)).toBe('backed-up')
    // No data change, only a few minutes later — well under both the debounce AND periodic intervals.
    expect(await runAutoBackupIfDue(SETTINGS, t0 + 5 * 60 * 1000)).toBe('skipped')
    expect(await listAutoBackups()).toHaveLength(1)
  })

  it('skips even with a data change if the debounce interval has not passed (no backup on every keystroke/edit)', async () => {
    await createOrder(BASE_ORDER)
    const t0 = Date.now()
    expect(await runAutoBackupIfDue(SETTINGS, t0)).toBe('backed-up')
    await createOrder({ ...BASE_ORDER, customerSnapshot: { ...BASE_ORDER.customerSnapshot, name: 'Autre client' } })
    // Data changed, but only 1 minute later — well under MIN_BACKUP_INTERVAL_MS.
    expect(await runAutoBackupIfDue(SETTINGS, t0 + 60 * 1000)).toBe('skipped')
    expect(await listAutoBackups()).toHaveLength(1)
  })

  it('does not skip when the debounce interval has passed and data genuinely changed', async () => {
    await createOrder(BASE_ORDER)
    const t0 = Date.now()
    expect(await runAutoBackupIfDue(SETTINGS, t0)).toBe('backed-up')
    await createOrder({ ...BASE_ORDER, customerSnapshot: { ...BASE_ORDER.customerSnapshot, name: 'Autre client' } })
    expect(await runAutoBackupIfDue(SETTINGS, t0 + MIN_BACKUP_INTERVAL_MS + 1)).toBe('backed-up')
    expect(await listAutoBackups()).toHaveLength(2)
  })
})

describe('Scenario H: automatic periodic backup even without a detected change', () => {
  it('forces a backup once the periodic safety interval elapses, even with zero data changes', async () => {
    await createOrder(BASE_ORDER)
    const t0 = Date.now()
    expect(await runAutoBackupIfDue(SETTINGS, t0)).toBe('backed-up')
    // No data change at all, but well past the periodic safety interval.
    expect(await runAutoBackupIfDue(SETTINGS, t0 + PERIODIC_SAFETY_INTERVAL_MS + 1)).toBe('backed-up')
    expect(await listAutoBackups()).toHaveLength(2)
  })
})

describe('setAutoBackupEnabled — a disabled automatic backup never runs', () => {
  it('skips every call once disabled, even when data changed and the periodic interval elapsed', async () => {
    await createOrder(BASE_ORDER)
    await setAutoBackupEnabled(false)
    expect(await runAutoBackupIfDue(SETTINGS, Date.now() + PERIODIC_SAFETY_INTERVAL_MS * 2)).toBe('skipped')
    expect(await listAutoBackups()).toHaveLength(0)
  })
})

describe('generation rotation — keeps a reasonable number of backups', () => {
  it('never keeps more than MAX_GENERATIONS backups, pruning the oldest first', async () => {
    await createOrder(BASE_ORDER)
    let t = Date.now()
    for (let i = 0; i < MAX_GENERATIONS + 3; i++) {
      await createOrder({ ...BASE_ORDER, customerSnapshot: { ...BASE_ORDER.customerSnapshot, name: `Client ${i}` } })
      t += MIN_BACKUP_INTERVAL_MS + 1
      expect(await runAutoBackupNow(SETTINGS)).toBe('backed-up')
    }
    const backups = await listAutoBackups()
    expect(backups.length).toBeLessThanOrEqual(MAX_GENERATIONS)
  })
})

describe('Scenario I: successful restoration of orders, customers, settings via the automatic backup path', () => {
  it('restores everything from the latest automatic backup', async () => {
    await db.settings.put(SETTINGS)
    await createCustomer({
      name: 'Awa',
      phone: '771234567',
      secondPhone: '',
      countryCode: 'SN',
      city: 'Dakar',
      neighborhood: '',
      address: '',
      landmark: '',
      notes: '',
    })
    await createOrder(BASE_ORDER)
    expect(await runAutoBackupNow(SETTINGS)).toBe('backed-up')

    await db.orders.clear()
    await db.customers.clear()
    expect(await db.orders.count()).toBe(0)

    await restoreFromLatestAutoBackup()

    expect(await db.orders.count()).toBe(1)
    expect(await db.customers.count()).toBe(1)
    expect((await db.settings.get(1))?.businessName).toBe('Boutique Test')
  })
})

describe('Scenario J: a corrupted/incomplete backup must be rejected safely', () => {
  it('getLatestAutoBackup returns null (not a crash, not a partial object) when the stored file is corrupted JSON', async () => {
    await createOrder(BASE_ORDER)
    await runAutoBackupNow(SETTINGS)
    const backups = await listAutoBackups()
    // Simulate corruption: overwrite the real backup file with garbage.
    await Filesystem.writeFile({
      path: `auto-backups/${backups[0].name}`,
      directory: Directory.Data,
      data: '{not valid json',
      encoding: Encoding.UTF8,
    })
    expect(await getLatestAutoBackup()).toBeNull()
  })

  it('restoreFromLatestAutoBackup throws (never silently restores garbage) when the latest file is corrupted', async () => {
    await createOrder(BASE_ORDER)
    await runAutoBackupNow(SETTINGS)
    const backups = await listAutoBackups()
    await Filesystem.writeFile({
      path: `auto-backups/${backups[0].name}`,
      directory: Directory.Data,
      data: JSON.stringify({ version: 3, exportedAt: 1, settings: {}, orders: 'not-an-array' }),
      encoding: Encoding.UTF8,
    })
    await expect(restoreFromLatestAutoBackup()).rejects.toThrow()
    // Existing live data must survive the rejected restore attempt untouched.
    expect(await db.orders.count()).toBe(1)
  })

})

describe('Scenario K: a failure mid-backup (e.g. low storage, I/O error) must be handled safely, without destroying existing backups', () => {
  it('leaves every existing generation intact and records a clear, visible error when the export/write pipeline fails', async () => {
    await createOrder(BASE_ORDER)
    expect(await runAutoBackupNow(SETTINGS)).toBe('backed-up')
    expect(await listAutoBackups()).toHaveLength(1)

    // Capacitor's Filesystem plugin is a proxy object that can't be spied on directly in this test
    // environment — `db.orders.toArray()` (called by the same `exportBackup` the real write pipeline
    // depends on) is used here to inject a realistic mid-export failure instead, exercising the exact
    // same try/catch and "don't touch existing generations" guarantee in `runAutoBackupNow`.
    const failure = new Error('No space left on device')
    const spy = vi.spyOn(db.orders, 'toArray').mockRejectedValueOnce(failure)
    const result = await runAutoBackupNow(SETTINGS)
    spy.mockRestore()

    expect(result).toBe('failed')
    // The first, genuinely valid generation must still be there — a failed attempt never deletes anything.
    expect(await listAutoBackups()).toHaveLength(1)
    const status = await readAutoBackupStatus()
    expect(status.lastError).toContain('space')
    // The app itself keeps working — getLatestAutoBackup/restore still function against what IS there.
    expect(await getLatestAutoBackup()).not.toBeNull()
  })
})

describe('Scenario L: backups remain usable across an application update (schema evolution)', () => {
  it('restores correctly from a LEGACY PLAINTEXT automatic backup (predates encryption) that also predates a field added to Order', async () => {
    // Simulate a generation written by an app version from BEFORE automatic-backup encryption
    // existed AND before a field (`archived`) was added to `Order` — a real plaintext file on disk,
    // never produced by today's (encrypting) write path. Issue 14's backward-compatibility
    // requirement: an old plaintext generation must still be read and restored correctly, never
    // rejected just for predating encryption.
    await createOrder(BASE_ORDER)
    expect(await runAutoBackupNow(SETTINGS)).toBe('backed-up')
    const backups = await listAutoBackups()
    const path = `auto-backups/${backups[0].name}`
    const freshExport = await exportBackup(SETTINGS)
    delete (freshExport.orders[0] as unknown as Record<string, unknown>).archived
    await Filesystem.writeFile({ path, directory: Directory.Data, data: JSON.stringify(freshExport), encoding: Encoding.UTF8 })

    await db.orders.clear()
    const restored = await restoreFromLatestAutoBackup()
    expect(await db.orders.count()).toBe(1)
    expect((await db.orders.toArray())[0].archived).toBe(false) // backfilled, not rejected
    expect(restored.timestamp).toBe(backups[0].timestamp)
  })

  it('restores correctly from an ENCRYPTED automatic backup predating a field added to Order after the backup format was already in use', async () => {
    await createOrder(BASE_ORDER)
    expect(await runAutoBackupNow(SETTINGS)).toBe('backed-up')

    // Decrypt the real stored generation, simulate the app-update schema change, and re-encrypt it
    // with the SAME device key — reproducing a genuine encrypted backup taken by a slightly older
    // app version, rather than directly tampering with plaintext (which the new write path never produces).
    const backups = await listAutoBackups()
    const path = `auto-backups/${backups[0].name}`
    const raw = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 })
    const envelope = JSON.parse(raw.data as string)
    const key = await getOrCreateAutoBackupKey()
    const decrypted = JSON.parse(await decryptBackupTextWithKey(envelope, key))
    delete decrypted.orders[0].archived
    const reEncrypted = await encryptBackupTextWithKey(JSON.stringify(decrypted), key)
    await Filesystem.writeFile({ path, directory: Directory.Data, data: JSON.stringify(reEncrypted), encoding: Encoding.UTF8 })

    await db.orders.clear()
    await restoreFromLatestAutoBackup()
    expect(await db.orders.count()).toBe(1)
    expect((await db.orders.toArray())[0].archived).toBe(false) // backfilled, not rejected
  })
})

describe('Issue 14 — automatic backups are genuinely encrypted at rest, not just wrapped in a claim', () => {
  it('the raw bytes on disk never contain the plaintext customer name, order amount, or business name', async () => {
    await createOrder({
      ...BASE_ORDER,
      customerSnapshot: { ...BASE_ORDER.customerSnapshot, name: 'Fatou Secret Ndiaye' },
    })
    await runAutoBackupNow(SETTINGS)
    const backups = await listAutoBackups()
    const raw = await Filesystem.readFile({ path: `auto-backups/${backups[0].name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
    const rawText = raw.data as string

    expect(rawText).not.toContain('Fatou Secret Ndiaye')
    expect(rawText).not.toContain('Boutique Test') // SETTINGS.businessName
    expect(rawText).not.toContain('10000') // the order's unitSellingPrice
    // It IS the documented envelope shape, not silently still-plaintext JSON pretending to be encrypted.
    const parsed = JSON.parse(rawText)
    expect(parsed).toMatchObject({ encrypted: true, version: 2 })
    expect(typeof parsed.iv).toBe('string')
    expect(typeof parsed.ciphertext).toBe('string')
  })

  it('a tampered ciphertext (bit flip) is rejected by GCM authentication, never silently decrypted into garbage data', async () => {
    await createOrder(BASE_ORDER)
    await runAutoBackupNow(SETTINGS)
    const backups = await listAutoBackups()
    const path = `auto-backups/${backups[0].name}`
    const raw = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 })
    const envelope = JSON.parse(raw.data as string)
    // Flip one character deep inside the base64 ciphertext.
    const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -4) + (envelope.ciphertext.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA') }
    await Filesystem.writeFile({ path, directory: Directory.Data, data: JSON.stringify(tampered), encoding: Encoding.UTF8 })

    expect(await getLatestAutoBackup()).toBeNull()
  })

  it('two different installs (no shared key) cannot decrypt each other\'s automatic backup', async () => {
    await createOrder(BASE_ORDER)
    await runAutoBackupNow(SETTINGS)
    const backups = await listAutoBackups()
    const raw = await Filesystem.readFile({ path: `auto-backups/${backups[0].name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
    const envelope = JSON.parse(raw.data as string)

    const otherDeviceKey = crypto.getRandomValues(new Uint8Array(32))
    await expect(decryptBackupTextWithKey(envelope, otherDeviceKey)).rejects.toThrow()
  })
})
