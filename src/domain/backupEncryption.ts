/**
 * Optional backup encryption using Web Crypto (AES-GCM + PBKDF2) — no extra dependency,
 * the same native API already used for PIN hashing. A forgotten password makes the backup
 * permanently unrecoverable: there is no key escrow, which must be made explicit to the user.
 */

/**
 * 600,000 PBKDF2-HMAC-SHA256 iterations, per the security audit's target configuration, used for
 * every NEW backup. Measured on this development machine (Node/V8, not a real low-end Android
 * device — no such device is available to benchmark on here): ~115ms for one derivation at this
 * iteration count (100k: ~20ms, 300k: ~58ms, 1M: ~200ms — cost scales linearly, as expected for
 * PBKDF2). This only runs once per backup export and once per decrypt attempt — never on every
 * keystroke — so even a conservative 5-10x slowdown on an actual low-end phone (well above what a
 * budget Android device's single-core AES/SHA throughput would realistically cost) stays under
 * ~1.2s, acceptable for an action a seller performs rarely. See SECURITY.md for the full writeup.
 */
const PBKDF2_ITERATIONS = 600_000

/** Backups encrypted before this field existed used this fixed iteration count — needed to keep them decryptable. */
const LEGACY_PBKDF2_ITERATIONS = 100_000

/**
 * A corrupted or maliciously crafted envelope could specify an absurd `iterations` value — too low
 * would mean a trivially weak key, and too high (there is no upper limit `crypto.subtle.deriveKey`
 * enforces itself) could hang the phone for minutes trying to derive it. 50,000 is a safety margin
 * below the lowest value this app has ever itself produced (100,000 legacy, 600,000 current) —
 * anything lower is corrupted/tampered, not a genuine older file. 2,000,000 leaves headroom above
 * the highest value this app sets itself (600,000) for a future increase.
 */
const MIN_ACCEPTABLE_ITERATIONS = 50_000
const MAX_ACCEPTABLE_ITERATIONS = 2_000_000

export interface EncryptedBackupEnvelope {
  encrypted: true
  version: 1
  salt: string // base64
  iv: string // base64
  ciphertext: string // base64
  /** PBKDF2 iteration count used for THIS file — stored per-envelope so raising the default later never breaks decrypting an older backup. Absent on files from before this field existed (treated as `LEGACY_PBKDF2_ITERATIONS`). */
  iterations?: number
}

function toBase64(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function isEncryptedBackupEnvelope(data: unknown): data is EncryptedBackupEnvelope {
  if (typeof data !== 'object' || data === null) return false
  const candidate = data as Record<string, unknown>
  if (
    candidate.encrypted !== true ||
    candidate.version !== 1 ||
    typeof candidate.salt !== 'string' ||
    typeof candidate.iv !== 'string' ||
    typeof candidate.ciphertext !== 'string'
  ) {
    return false
  }
  if (candidate.iterations !== undefined) {
    if (
      typeof candidate.iterations !== 'number' ||
      !Number.isInteger(candidate.iterations) ||
      candidate.iterations < MIN_ACCEPTABLE_ITERATIONS ||
      candidate.iterations > MAX_ACCEPTABLE_ITERATIONS
    ) {
      return false
    }
  }
  return true
}

export async function encryptBackupText(plainText: string, password: string): Promise<EncryptedBackupEnvelope> {
  // A fresh, cryptographically random salt and IV every time — the IV is never reused with the
  // same derived key, since a brand new salt (and therefore a brand new derived key) is generated
  // per encryption, even if the same password is used to encrypt the same data again later.
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plainText))
  return {
    encrypted: true,
    version: 1,
    salt: toBase64(salt.buffer),
    iv: toBase64(iv.buffer),
    ciphertext: toBase64(ciphertext),
    iterations: PBKDF2_ITERATIONS,
  }
}

/** Throws a user-friendly error (wrong password or corrupted file) rather than a raw DOMException. */
export async function decryptBackupText(envelope: EncryptedBackupEnvelope, password: string): Promise<string> {
  const salt = fromBase64(envelope.salt)
  const iv = fromBase64(envelope.iv)
  const key = await deriveKey(password, salt, envelope.iterations ?? LEGACY_PBKDF2_ITERATIONS)
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, fromBase64(envelope.ciphertext) as BufferSource)
    return new TextDecoder().decode(plain)
  } catch {
    throw new Error('Mot de passe incorrect, ou fichier corrompu.')
  }
}

/**
 * Envelope for the AUTOMATIC backup, encrypted with a per-device random key held by the Android
 * Keystore (see `src/lib/autoBackupKey.ts`) instead of a user-typed password — there is no user
 * interaction available during a silent/automatic backup to ask for one. No PBKDF2 stretching here:
 * the key is already a cryptographically random 256-bit value, never a low-entropy human password,
 * so there is nothing to strengthen — stretching it would only cost CPU time for no security gain.
 * `version: 2` keeps this format visibly distinct from the password-based `EncryptedBackupEnvelope`
 * (`version: 1`), which has a `salt`/`iterations` this format never needs.
 */
export interface DeviceKeyEncryptedEnvelope {
  encrypted: true
  version: 2
  iv: string // base64
  ciphertext: string // base64
}

export function isDeviceKeyEncryptedEnvelope(data: unknown): data is DeviceKeyEncryptedEnvelope {
  if (typeof data !== 'object' || data === null) return false
  const candidate = data as Record<string, unknown>
  return candidate.encrypted === true && candidate.version === 2 && typeof candidate.iv === 'string' && typeof candidate.ciphertext === 'string'
}

async function importRawAesKey(rawKey: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', rawKey as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function encryptBackupTextWithKey(plainText: string, rawKey: Uint8Array): Promise<DeviceKeyEncryptedEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12)) // never reused: a fresh random IV every single encryption, same key or not
  const key = await importRawAesKey(rawKey)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plainText))
  return { encrypted: true, version: 2, iv: toBase64(iv.buffer), ciphertext: toBase64(ciphertext) }
}

/** Throws (corrupted file, or the device key no longer matches — e.g. the file came from a different device) rather than a raw DOMException. */
export async function decryptBackupTextWithKey(envelope: DeviceKeyEncryptedEnvelope, rawKey: Uint8Array): Promise<string> {
  const iv = fromBase64(envelope.iv)
  const key = await importRawAesKey(rawKey)
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, fromBase64(envelope.ciphertext) as BufferSource)
    return new TextDecoder().decode(plain)
  } catch {
    throw new Error('Sauvegarde automatique illisible : clé introuvable, ou fichier corrompu.')
  }
}
