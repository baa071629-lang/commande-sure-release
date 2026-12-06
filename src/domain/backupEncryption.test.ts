import { describe, expect, it } from 'vitest'
import { decryptBackupText, encryptBackupText, isEncryptedBackupEnvelope } from './backupEncryption'

describe('backup encryption (AES-GCM via Web Crypto)', () => {
  it('round-trips plain text through encryption and decryption with the correct password', async () => {
    const original = JSON.stringify({ hello: 'world', amount: 12345 })
    const envelope = await encryptBackupText(original, 'correct horse battery staple')
    const decrypted = await decryptBackupText(envelope, 'correct horse battery staple')
    expect(decrypted).toBe(original)
  })

  it('fails to decrypt with the wrong password, with a friendly error rather than a raw crash', async () => {
    const envelope = await encryptBackupText('secret data', 'right-password')
    await expect(decryptBackupText(envelope, 'wrong-password')).rejects.toThrow('Mot de passe incorrect')
  })

  it('produces a different ciphertext and salt each time, even for the same password and content', async () => {
    const a = await encryptBackupText('same content', 'same-password')
    const b = await encryptBackupText('same content', 'same-password')
    expect(a.salt).not.toBe(b.salt)
    expect(a.ciphertext).not.toBe(b.ciphertext)
  })

  it('recognizes a valid encrypted envelope shape', () => {
    expect(isEncryptedBackupEnvelope({ encrypted: true, version: 1, salt: 'a', iv: 'b', ciphertext: 'c' })).toBe(true)
  })

  it('rejects a plain (unencrypted) backup object as not an encrypted envelope', () => {
    expect(isEncryptedBackupEnvelope({ version: 2, exportedAt: 1, settings: {}, customers: [], products: [], counters: [], orders: [] })).toBe(
      false,
    )
    expect(isEncryptedBackupEnvelope(null)).toBe(false)
    expect(isEncryptedBackupEnvelope('just a string')).toBe(false)
  })

  it('records the PBKDF2 iteration count used, at the current (strengthened) target of 600000', async () => {
    const envelope = await encryptBackupText('data', 'password')
    expect(envelope.iterations).toBe(600_000)
  })

  it('still decrypts a genuine legacy envelope (no `iterations` field, actually encrypted at the old 100000 count)', async () => {
    // Reproduces, byte for byte, what a backup file created before this field existed looks like:
    // AES-GCM + PBKDF2 at the old fixed 100000 iterations, with no `iterations` field at all.
    const password = 'legacy-password'
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt'],
    )
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('legacy content'))
    const toBase64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    const legacyEnvelope = {
      encrypted: true as const,
      version: 1 as const,
      salt: toBase64(salt.buffer),
      iv: toBase64(iv.buffer),
      ciphertext: toBase64(ciphertext),
      // deliberately no `iterations` field
    }

    const decrypted = await decryptBackupText(legacyEnvelope, password)
    expect(decrypted).toBe('legacy content')
  })

  it('a legacy envelope without its iterations field fails if decrypted at the new (wrong) default — proving the fallback is load-bearing, not a coincidence', async () => {
    const password = 'legacy-password-2'
    const envelope = await encryptBackupText('content', password) // encrypted at 600000, WITH the field
    const { iterations: _drop, ...withoutIterations } = envelope
    // Stripping the field makes decryptBackupText assume the legacy 100000 count — which is wrong
    // for this particular file (it was really encrypted at 600000) — so it must fail to decrypt.
    await expect(decryptBackupText(withoutIterations, password)).rejects.toThrow()
  })

  it('rejects an envelope whose iterations count is absurdly high — a corrupted/crafted file must not be allowed to hang the phone deriving a key', () => {
    expect(isEncryptedBackupEnvelope({ encrypted: true, version: 1, salt: 'a', iv: 'b', ciphertext: 'c', iterations: 50_000_000 })).toBe(false)
  })

  it('rejects an envelope whose iterations count is implausibly low — that would be a trivially weak key', () => {
    expect(isEncryptedBackupEnvelope({ encrypted: true, version: 1, salt: 'a', iv: 'b', ciphertext: 'c', iterations: 1 })).toBe(false)
  })

  it('still accepts a genuine legacy envelope with no iterations field at all (absence is handled separately from an out-of-range value)', () => {
    expect(isEncryptedBackupEnvelope({ encrypted: true, version: 1, salt: 'a', iv: 'b', ciphertext: 'c' })).toBe(true)
  })
})
