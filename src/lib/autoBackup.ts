import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import { db } from '../db/schema'
import { exportBackup, restoreBackup } from '../db/backupRepo'
import { findBackupIntegrityIssues, parseBackupFile } from '../domain/backup'
import { decryptBackupTextWithKey, encryptBackupTextWithKey, isDeviceKeyEncryptedEnvelope } from '../domain/backupEncryption'
import { getOrCreateAutoBackupKey } from './autoBackupKey'
import type { BackupFile } from '../domain/backup'
import type { Settings } from '../domain/types'

/**
 * Automatic LOCAL backup, entirely separate from Android's own "Auto Backup for Apps" mechanism
 * (`android:allowBackup`, left `false` — see SECURITY.md). Snapshots are written to this app's own
 * private file storage (`Directory.Data` — not shared with other apps, not touched by Android's
 * system backup since that's disabled), encrypted with AES-256-GCM using a per-device random key
 * held by the Android Keystore (`autoBackupKey.ts`) — there is no user interaction available to
 * supply a password for a silent/automatic backup, so a password-protected scheme (like the manual
 * export below) isn't an option here; a device-bound key that never leaves the Keystore is. A
 * generation written by an app version from BEFORE this encryption existed is still plain JSON —
 * those are still read and restored correctly (see `readAutoBackupEntry`), never rejected or
 * silently deleted, and continue to coexist with new encrypted generations until they age out
 * through the normal generation limit. The existing password-protected AES-256-GCM export
 * (`backupEncryption.ts`, `BackupPage.tsx`) remains the only mechanism that protects data LEAVING
 * this device (e.g. shared to cloud storage); this one protects data AT REST on a lost/stolen
 * device whose screen lock has not been bypassed — it does not protect against a fully compromised,
 * already-unlocked device, which could read the live app data directly regardless.
 */

const BACKUP_DIR = 'auto-backups'
const STATUS_FILE = 'auto-backup-status.json'

/** How many past snapshots to keep. Older ones are only ever deleted after a NEW one is confirmed valid. */
export const MAX_GENERATIONS = 5

/** Never back up more often than this, even if data keeps changing — the "no backup on every keystroke" rule. */
export const MIN_BACKUP_INTERVAL_MS = 10 * 60 * 1000

/** Force a backup at least this often even if no change was detected — a safety net against a missed/incorrect fingerprint. */
export const PERIODIC_SAFETY_INTERVAL_MS = 6 * 60 * 60 * 1000

export interface AutoBackupStatus {
  enabled: boolean
  lastSuccessAt: number | null
  lastAttemptAt: number | null
  lastError: string | null
  lastFingerprint: string | null
}

const DEFAULT_STATUS: AutoBackupStatus = {
  enabled: true,
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastError: null,
  lastFingerprint: null,
}

export async function readAutoBackupStatus(): Promise<AutoBackupStatus> {
  try {
    const result = await Filesystem.readFile({ path: STATUS_FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
    return { ...DEFAULT_STATUS, ...JSON.parse(result.data as string) }
  } catch {
    return DEFAULT_STATUS
  }
}

async function writeAutoBackupStatus(status: AutoBackupStatus): Promise<void> {
  await Filesystem.writeFile({ path: STATUS_FILE, directory: Directory.Data, data: JSON.stringify(status), encoding: Encoding.UTF8 })
}

export async function setAutoBackupEnabled(enabled: boolean): Promise<void> {
  const status = await readAutoBackupStatus()
  await writeAutoBackupStatus({ ...status, enabled })
}

/**
 * A cheap signature of "has anything meaningful changed" across EVERY table an export includes.
 * Confirmed real bug fixed: this used to skip `settings`, `counters`, `deliveryZonePricing`, and
 * `orderStatusHistory` entirely — a currency/PIN/business-name change, a new delivery-zone tariff,
 * or a status-history entry could never by itself trigger an automatic backup. `orders`/`customers`/
 * `products`/`expenses`/`deliveryZonePricing` use record count + newest `updatedAt` (adding a
 * transaction already bumps its order's own `updatedAt`, see `ordersRepo.ts`); `orderStatusHistory`
 * is append-only (entries are never edited) so count + newest `changedAt` is equally exact;
 * `settings`/`counters` are tiny single/few-row tables with no `updatedAt` field, so their full
 * content is hashed directly instead. Every table is read inside ONE consistent transaction — see
 * `exportBackup()`'s own doc comment for why that matters.
 */
export async function computeDataFingerprint(): Promise<string> {
  const [orders, customers, products, expenses, zones, history, settingsRow, counters] = await db.transaction(
    'r',
    [db.orders, db.customers, db.products, db.expenses, db.deliveryZonePricing, db.orderStatusHistory, db.settings, db.counters],
    () =>
      Promise.all([
        db.orders.toArray(),
        db.customers.toArray(),
        db.products.toArray(),
        db.expenses.toArray(),
        db.deliveryZonePricing.toArray(),
        db.orderStatusHistory.toArray(),
        db.settings.toArray(),
        db.counters.toArray(),
      ]),
  )
  const maxUpdatedAt = Math.max(
    0,
    ...orders.map((o) => o.updatedAt),
    ...customers.map((c) => c.updatedAt),
    ...products.map((p) => p.updatedAt),
    ...expenses.map((e) => e.updatedAt),
    ...zones.map((z) => z.updatedAt),
  )
  const maxChangedAt = Math.max(0, ...history.map((h) => h.changedAt))
  return [
    orders.length,
    customers.length,
    products.length,
    expenses.length,
    zones.length,
    maxUpdatedAt,
    history.length,
    maxChangedAt,
    JSON.stringify(settingsRow),
    JSON.stringify(counters),
  ].join(':')
}

function backupFileName(timestamp: number): string {
  return `${BACKUP_DIR}/backup-${timestamp}.json`
}

export async function listAutoBackups(): Promise<Array<{ name: string; timestamp: number }>> {
  try {
    const result = await Filesystem.readdir({ path: BACKUP_DIR, directory: Directory.Data })
    return result.files
      .map((file) => file.name)
      .filter((name) => /^backup-\d+\.json$/.test(name))
      .map((name) => ({ name, timestamp: Number(name.replace(/\D/g, '')) }))
      .sort((a, b) => b.timestamp - a.timestamp)
  } catch {
    return []
  }
}

/**
 * Reads one stored generation and returns its validated content, or `null` for ANYTHING wrong with
 * it (corrupted JSON, a tampered/mismatched GCM auth tag, a shape that fails integrity checks) —
 * never throws, so the multi-generation fallback search (`findNewestValidAutoBackup`) can simply
 * skip a bad entry and keep looking at older ones. Tries decryption FIRST (every generation written
 * by this app since encryption was added is an envelope); a file that isn't an envelope at all is
 * assumed to be a legacy PLAINTEXT generation from before encryption existed, and is parsed as-is —
 * never rejected just for predating this feature.
 */
async function readAutoBackupEntry(name: string): Promise<BackupFile | null> {
  let raw: string
  try {
    const result = await Filesystem.readFile({ path: `${BACKUP_DIR}/${name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
    raw = result.data as string
  } catch {
    return null
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(raw)
  } catch {
    return null
  }

  let candidate: unknown = parsedJson
  if (isDeviceKeyEncryptedEnvelope(parsedJson)) {
    try {
      const key = await getOrCreateAutoBackupKey()
      candidate = JSON.parse(await decryptBackupTextWithKey(parsedJson, key))
    } catch {
      return null
    }
  }

  const parsed = parseBackupFile(candidate)
  if (!parsed || findBackupIntegrityIssues(parsed).length > 0) return null
  return parsed
}

/**
 * Writes to a TEMP file first, reads it back (decrypting it, exactly like a real restore would) and
 * validates it before renaming it into place — an interrupted write (crash, app killed, low storage
 * mid-write) never leaves a half-written file mistaken for a real generation, and a result that
 * somehow fails validation is deleted immediately, never promoted over a known-good previous backup.
 * AES-GCM's built-in authentication tag means this verification also catches a corrupted/tampered
 * ciphertext, not just a structurally invalid plaintext.
 */
async function writeBackupAtomically(data: BackupFile): Promise<void> {
  const timestamp = data.exportedAt
  const finalPath = backupFileName(timestamp)
  const tempPath = `${BACKUP_DIR}/.tmp-${timestamp}.json`
  const key = await getOrCreateAutoBackupKey()
  const envelope = await encryptBackupTextWithKey(JSON.stringify(data), key)

  await Filesystem.writeFile({ path: tempPath, directory: Directory.Data, data: JSON.stringify(envelope), encoding: Encoding.UTF8, recursive: true })

  const verified = await readAutoBackupEntry(`.tmp-${timestamp}.json`)
  if (!verified) {
    await Filesystem.deleteFile({ path: tempPath, directory: Directory.Data }).catch(() => {})
    throw new Error('La sauvegarde automatique générée est invalide — annulée, les sauvegardes précédentes sont conservées.')
  }

  await Filesystem.rename({ from: tempPath, to: finalPath, directory: Directory.Data, toDirectory: Directory.Data })
}

/** Deletes generations beyond `MAX_GENERATIONS`, newest first — only ever called after a new generation was itself confirmed valid and safely in place. */
async function pruneOldGenerations(): Promise<void> {
  const backups = await listAutoBackups()
  for (const backup of backups.slice(MAX_GENERATIONS)) {
    await Filesystem.deleteFile({ path: `${BACKUP_DIR}/${backup.name}`, directory: Directory.Data }).catch(() => {})
  }
}

export type AutoBackupResult = 'skipped' | 'backed-up' | 'failed'

/**
 * The single entry point, meant to be called often (app resume, a periodic timer) — it is a cheap
 * no-op whenever a backup isn't actually due. A backup is due when real data changed AND the debounce
 * interval has passed, OR when the periodic safety interval has elapsed regardless of changes.
 */
export async function runAutoBackupIfDue(settings: Settings, now: number = Date.now()): Promise<AutoBackupResult> {
  const status = await readAutoBackupStatus()
  if (!status.enabled) return 'skipped'

  const sinceLastSuccess = status.lastSuccessAt === null ? Infinity : now - status.lastSuccessAt
  if (sinceLastSuccess < MIN_BACKUP_INTERVAL_MS) return 'skipped'

  const fingerprint = await computeDataFingerprint()
  const dataChanged = fingerprint !== status.lastFingerprint
  const periodicDue = sinceLastSuccess >= PERIODIC_SAFETY_INTERVAL_MS
  if (!dataChanged && !periodicDue) return 'skipped'

  try {
    const data = await exportBackup(settings)
    await writeBackupAtomically(data)
    await pruneOldGenerations()
    await writeAutoBackupStatus({ enabled: true, lastSuccessAt: now, lastAttemptAt: now, lastError: null, lastFingerprint: fingerprint })
    return 'backed-up'
  } catch (error) {
    await writeAutoBackupStatus({
      ...status,
      lastAttemptAt: now,
      lastError: error instanceof Error ? error.message : 'Échec de la sauvegarde automatique (espace de stockage insuffisant ?).',
    })
    return 'failed'
  }
}

/** Forces an immediate backup regardless of the debounce/periodic rules — the Settings screen's "Sauvegarder maintenant" button. */
export async function runAutoBackupNow(settings: Settings): Promise<AutoBackupResult> {
  const now = Date.now()
  try {
    const data = await exportBackup(settings)
    await writeBackupAtomically(data)
    await pruneOldGenerations()
    const fingerprint = await computeDataFingerprint()
    const status = await readAutoBackupStatus()
    await writeAutoBackupStatus({ ...status, lastSuccessAt: now, lastAttemptAt: now, lastError: null, lastFingerprint: fingerprint })
    return 'backed-up'
  } catch (error) {
    const status = await readAutoBackupStatus()
    await writeAutoBackupStatus({
      ...status,
      lastAttemptAt: now,
      lastError: error instanceof Error ? error.message : 'Échec de la sauvegarde automatique (espace de stockage insuffisant ?).',
    })
    return 'failed'
  }
}

export interface ValidAutoBackup {
  data: BackupFile
  timestamp: number
}

/**
 * Issue 17 fix (confirmed real gap): restoring used to look at only the single most recent file — if
 * that one happened to be corrupted/incomplete/incompatible, restoration failed outright even when
 * a perfectly good OLDER generation was sitting right there. Scans every generation newest-to-oldest,
 * validating each independently, and returns the first one that's genuinely valid — skipping, never
 * deleting, anything corrupted along the way, so older valid generations are always preserved.
 */
export async function findNewestValidAutoBackup(): Promise<ValidAutoBackup | null> {
  const backups = await listAutoBackups()
  for (const backup of backups) {
    const data = await readAutoBackupEntry(backup.name)
    if (data) return { data, timestamp: backup.timestamp }
  }
  return null
}

/** Reads and validates the newest VALID automatic backup without restoring it — lets the UI show what's available before the user confirms a restore. */
export async function getLatestAutoBackup(): Promise<BackupFile | null> {
  return (await findNewestValidAutoBackup())?.data ?? null
}

/**
 * Restores from the newest VALID automatic backup, falling back across older generations if the
 * newest one(s) turn out to be corrupted/incomplete/incompatible — see `findNewestValidAutoBackup`.
 * Throws (never silently no-ops, and never touches live data) if not a single generation validates.
 */
export async function restoreFromLatestAutoBackup(): Promise<ValidAutoBackup> {
  const found = await findNewestValidAutoBackup()
  if (!found) throw new Error('Aucune sauvegarde automatique valide disponible.')
  await restoreBackup(found.data)
  return found
}
