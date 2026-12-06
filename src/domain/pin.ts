/**
 * The PIN is never stored in plaintext. IMPORTANT: this only hashes the PIN for local
 * verification — it is NOT database encryption. The app's IndexedDB storage itself is not
 * encrypted by this mechanism; see SECURITY.md for exactly what the PIN does and does not protect.
 *
 * PBKDF2-HMAC-SHA256 is used (not a single fast hash) to slow down brute-forcing a 4-digit PIN
 * (only 10,000 possibilities) should the underlying storage ever be extracted. The iteration count
 * is kept lower than the backup-password KDF (600,000) because this check runs on every single
 * unlock attempt and must stay fast on a low-end phone.
 *
 * 100,000 (doubled from a prior 50,000): measured directly via Node's Web Crypto implementation on
 * this project's development machine (not a real low-end Android device — none is available to
 * benchmark on here) at ~12ms per derivation, vs. ~7ms at 50,000 — both negligible on their own.
 * Applying the same conservative 5-10x slowdown factor used elsewhere in this project for a
 * realistic low-end phone (see `backupEncryption.ts`) puts 100,000 at roughly 60-120ms, paid once
 * when the 4th PIN digit is entered (never per keystroke before that) — well under what a user would
 * perceive as "the app is slow to unlock". OWASP's current Password Storage Cheat Sheet recommends
 * 600,000 for PBKDF2-HMAC-SHA256; this stays deliberately below that because a 4-digit PIN's real
 * protection is the account lockout after failed attempts (see `PinEntry.tsx`), not the KDF cost —
 * see SECURITY.md's "Known limitation" note.
 */

const DEFAULT_PIN_ITERATIONS = 100_000

function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function generateSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return bytesToHex(bytes.buffer)
}

/** PBKDF2-HMAC-SHA256 — used for every PIN created or changed from now on. */
export async function hashPin(pin: string, salt: string, iterations: number = DEFAULT_PIN_ITERATIONS): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations, hash: 'SHA-256' }, keyMaterial, 256)
  return bytesToHex(bits)
}

/**
 * How a PIN was hashed before this file switched to PBKDF2: a single SHA-256 digest of
 * `${salt}:${pin}`. Kept only to verify a PIN set before this change — never used to create a new
 * hash. `verifyPin` transparently reports when it had to use this path (see `legacyMatch` below)
 * so the caller can silently re-hash with PBKDF2 on a successful unlock, upgrading security without
 * ever asking the user to re-create their PIN.
 */
async function legacyHashPin(pin: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`))
  return bytesToHex(digest)
}

export { DEFAULT_PIN_ITERATIONS }

export interface PinVerificationResult {
  valid: boolean
  /** True when the match was found via the legacy SHA-256 path — the caller should re-hash with PBKDF2 and persist it. */
  needsUpgrade: boolean
}

/**
 * `iterations` is the value stored alongside the PIN hash: a number means PBKDF2 was used (and at
 * what cost), `null` means the hash predates this field and must be checked via the legacy path.
 */
export async function verifyPin(pin: string, salt: string, expectedHash: string, iterations: number | null): Promise<PinVerificationResult> {
  if (iterations === null) {
    const matches = (await legacyHashPin(pin, salt)) === expectedHash
    return { valid: matches, needsUpgrade: matches }
  }
  const matches = (await hashPin(pin, salt, iterations)) === expectedHash
  return { valid: matches, needsUpgrade: false }
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin)
}
