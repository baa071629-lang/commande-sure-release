import { SecureStorage } from '@aparajita/capacitor-secure-storage'

/**
 * The per-device AES-256 key that encrypts automatic backups (`src/lib/autoBackup.ts`), held by
 * `@aparajita/capacitor-secure-storage` — on Android this is backed by the Android Keystore (data
 * encrypted with AES-GCM using a key the Keystore itself generates and never exposes, see that
 * plugin's README); on web (used by this project's own test suite only — this app ships Android
 * only) it falls back to `localStorage`, which is NOT secure and is explicitly documented by the
 * plugin as for development/testing purposes.
 *
 * Open-source options were compared before adding this dependency (see FINAL_REPORT for the full
 * writeup): `@aparajita/capacitor-secure-storage` (MIT, ~175 GitHub stars, multi-year history,
 * explicit Capacitor 8 support, AES-256-GCM via Android Keystore — exactly the mechanism this app
 * needs) was chosen over writing custom native Kotlin/Java Keystore code, which this project does
 * not need to own and maintain itself.
 *
 * This module's ONLY job is to get-or-create that one 256-bit random value and hand it back as raw
 * bytes — it never sees or touches the actual backup data, keeping the trusted surface minimal.
 */

const STORAGE_KEY = 'commande-sure-auto-backup-key-v1'
const KEY_LENGTH_BYTES = 32 // 256 bits, for AES-256

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
}

/**
 * Returns the existing device key, or generates and persists a brand new random one if none exists
 * yet (first run, or after the app's secure storage was cleared). Never regenerates an existing key
 * — doing so would make every previously encrypted automatic backup permanently undecryptable.
 */
export async function getOrCreateAutoBackupKey(): Promise<Uint8Array> {
  const existing = await SecureStorage.getItem(STORAGE_KEY)
  if (existing !== null) return fromBase64(existing)

  const key = crypto.getRandomValues(new Uint8Array(KEY_LENGTH_BYTES))
  await SecureStorage.setItem(STORAGE_KEY, toBase64(key))
  return key
}
