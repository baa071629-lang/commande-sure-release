import { describe, expect, it } from 'vitest'
import { DEFAULT_PIN_ITERATIONS, generateSalt, hashPin, isValidPinFormat, verifyPin } from './pin'

describe('pin', () => {
  it('validates 4-digit PIN format only', () => {
    expect(isValidPinFormat('1234')).toBe(true)
    expect(isValidPinFormat('12')).toBe(false)
    expect(isValidPinFormat('12345')).toBe(false)
    expect(isValidPinFormat('abcd')).toBe(false)
  })

  it('verifies a correct PIN against its PBKDF2 hash and salt', async () => {
    const salt = generateSalt()
    const hash = await hashPin('4321', salt)
    const result = await verifyPin('4321', salt, hash, DEFAULT_PIN_ITERATIONS)
    expect(result.valid).toBe(true)
    expect(result.needsUpgrade).toBe(false) // already on the current scheme — nothing to upgrade
  })

  it('rejects an incorrect PIN', async () => {
    const salt = generateSalt()
    const hash = await hashPin('4321', salt)
    const result = await verifyPin('0000', salt, hash, DEFAULT_PIN_ITERATIONS)
    expect(result.valid).toBe(false)
  })

  it('never produces the same hash for the same PIN with different salts', async () => {
    const hashA = await hashPin('1234', generateSalt())
    const hashB = await hashPin('1234', generateSalt())
    expect(hashA).not.toBe(hashB)
  })

  it('still verifies a genuine legacy PIN hash (predating PBKDF2, a single SHA-256 digest), and flags it for upgrade', async () => {
    const salt = generateSalt()
    // Reproduces exactly how a PIN was hashed before this file switched to PBKDF2.
    const legacyHash = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:1234`))),
    )
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')

    const result = await verifyPin('1234', salt, legacyHash, null) // null iterations = legacy hash
    expect(result.valid).toBe(true)
    expect(result.needsUpgrade).toBe(true) // the caller should re-hash this with PBKDF2 and persist it
  })

  it('rejects a wrong PIN against a legacy hash just the same', async () => {
    const salt = generateSalt()
    const legacyHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:1234`))))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    const result = await verifyPin('0000', salt, legacyHash, null)
    expect(result.valid).toBe(false)
    expect(result.needsUpgrade).toBe(false) // nothing to upgrade when the PIN itself was wrong
  })

  it('still verifies a PIN hashed at the OLD PBKDF2 default (50,000 iterations, before it was raised) — confirmed compatibility preserved', async () => {
    const salt = generateSalt()
    const oldHash = await hashPin('1234', salt, 50_000) // reproduces a hash created before DEFAULT_PIN_ITERATIONS was raised
    const result = await verifyPin('1234', salt, oldHash, 50_000) // the stored iteration count travels with the hash, unaffected by the new default
    expect(result.valid).toBe(true)
    expect(result.needsUpgrade).toBe(false) // it's already PBKDF2 — only the legacy SHA-256 path sets this
  })

  it('DEFAULT_PIN_ITERATIONS is at least 100,000 (raised from a prior 50,000) and new hashes created with it verify correctly', async () => {
    expect(DEFAULT_PIN_ITERATIONS).toBeGreaterThanOrEqual(100_000)
    const salt = generateSalt()
    const hash = await hashPin('1234', salt) // uses DEFAULT_PIN_ITERATIONS
    const result = await verifyPin('1234', salt, hash, DEFAULT_PIN_ITERATIONS)
    expect(result.valid).toBe(true)
  })
})
