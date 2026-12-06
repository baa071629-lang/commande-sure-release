import { afterEach, describe, expect, it } from 'vitest'
import { db } from '../db/schema'
import { exportBackup } from '../db/backupRepo'
import { createCustomer } from '../db/customersRepo'
import { encryptBackupText, decryptBackupText, isEncryptedBackupEnvelope } from './backupEncryption'
import { parseBackupFile } from './backup'
import type { Settings } from './types'

const SETTINGS: Settings = {
  id: 1,
  businessName: 'Boutique Chiffrée',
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
  await db.settings.clear()
})

describe('full encrypted-backup pipeline (export -> encrypt -> decrypt -> parse)', () => {
  it('a real backup survives encryption and decryption with the correct password, and parses back into a valid BackupFile', async () => {
    await db.settings.put(SETTINGS)
    await createCustomer({ name: 'Client Secret', phone: '771112233', secondPhone: '', countryCode: 'SN', city: 'Dakar', neighborhood: '', address: '', landmark: '', notes: '' })

    const backup = await exportBackup(SETTINGS)
    const plainText = JSON.stringify(backup)

    const envelope = await encryptBackupText(plainText, 'mon-mot-de-passe')
    expect(isEncryptedBackupEnvelope(envelope)).toBe(true)
    // The envelope itself must not be parseable as a plain backup — it's a different shape entirely.
    expect(parseBackupFile(envelope)).toBeNull()

    const decryptedText = await decryptBackupText(envelope, 'mon-mot-de-passe')
    const decryptedData = JSON.parse(decryptedText)
    const parsed = parseBackupFile(decryptedData)

    expect(parsed).not.toBeNull()
    expect(parsed!.customers).toHaveLength(1)
    expect(parsed!.customers[0].name).toBe('Client Secret')
    expect(parsed!.settings.businessName).toBe('Boutique Chiffrée')
  })

  it('refuses to decrypt with the wrong password, protecting the backup contents', async () => {
    await db.settings.put(SETTINGS)
    const backup = await exportBackup(SETTINGS)
    const envelope = await encryptBackupText(JSON.stringify(backup), 'bon-mot-de-passe')

    await expect(decryptBackupText(envelope, 'mauvais-mot-de-passe')).rejects.toThrow()
  })
})
