import { useEffect, useState } from 'react'
import { PinPad } from './PinPad'
import { DEFAULT_PIN_ITERATIONS, hashPin, verifyPin } from '../../domain/pin'
import { updateSettings } from '../../db/settingsRepo'
import { useAuthStore } from '../../store/authStore'
import type { Settings } from '../../domain/types'

interface PinEntryProps {
  settings: Settings
}

const MAX_ATTEMPTS_BEFORE_LOCKOUT = 5
const LOCKOUT_SECONDS = 30

export function PinEntry({ settings }: PinEntryProps) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Seeded from persisted settings, not reset to 0 on every mount — restarting the app (or the
  // whole process) must not undo a lockout from repeated failed attempts. BUT if the lockout window
  // already elapsed while the app was closed, the counter must be reset too: otherwise a single
  // wrong PIN on reopen would immediately re-trigger a full 30-second lockout (attempt 6/5).
  const lockoutExpiredOnMount = settings.pinLockedUntil !== null && settings.pinLockedUntil <= Date.now()
  const [failedAttempts, setFailedAttempts] = useState(lockoutExpiredOnMount ? 0 : settings.pinFailedAttempts)
  const [lockedUntil, setLockedUntil] = useState<number | null>(
    settings.pinLockedUntil && settings.pinLockedUntil > Date.now() ? settings.pinLockedUntil : null,
  )
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const unlock = useAuthStore((state) => state.unlock)

  useEffect(() => {
    // Persist the reset for an already-expired lockout — the countdown effect below never runs
    // when `lockedUntil` is null on mount, so without this the stale count stays in Dexie.
    if (lockoutExpiredOnMount) void updateSettings({ pinFailedAttempts: 0, pinLockedUntil: null })
  }, [lockoutExpiredOnMount])

  useEffect(() => {
    if (!lockedUntil) return
    const interval = setInterval(() => {
      const remaining = Math.ceil((lockedUntil - Date.now()) / 1000)
      if (remaining <= 0) {
        setLockedUntil(null)
        setFailedAttempts(0)
        setError(null)
        void updateSettings({ pinFailedAttempts: 0, pinLockedUntil: null })
      } else {
        setRemainingSeconds(remaining)
      }
    }, 250)
    return () => clearInterval(interval)
  }, [lockedUntil])

  const isLocked = lockedUntil !== null && lockedUntil > Date.now()

  async function handleChange(next: string) {
    if (isLocked) return
    setValue(next)
    if (next.length !== 4) return

    const result =
      settings.pinHash && settings.pinSalt ? await verifyPin(next, settings.pinSalt, settings.pinHash, settings.pinKdfIterations) : null

    if (result?.valid) {
      setFailedAttempts(0)
      await updateSettings({ pinFailedAttempts: 0, pinLockedUntil: null })
      // Transparently upgrade a PIN still using the legacy SHA-256 hash to PBKDF2, now that we
      // know the PIN is correct — the user never has to re-create it for this to happen.
      if (result.needsUpgrade && settings.pinSalt) {
        const upgradedHash = await hashPin(next, settings.pinSalt, DEFAULT_PIN_ITERATIONS)
        await updateSettings({ pinHash: upgradedHash, pinKdfIterations: DEFAULT_PIN_ITERATIONS })
      }
      unlock()
      return
    }

    const attempts = failedAttempts + 1
    setFailedAttempts(attempts)
    setValue('')
    if (attempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT) {
      const until = Date.now() + LOCKOUT_SECONDS * 1000
      setLockedUntil(until)
      setRemainingSeconds(LOCKOUT_SECONDS)
      setError(`Trop de tentatives. Réessayez dans ${LOCKOUT_SECONDS} secondes.`)
      await updateSettings({ pinFailedAttempts: attempts, pinLockedUntil: until })
    } else {
      setError(`Code incorrect (${attempts}/${MAX_ATTEMPTS_BEFORE_LOCKOUT} avant blocage temporaire).`)
      await updateSettings({ pinFailedAttempts: attempts })
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-white px-6 dark:bg-slate-950">
      <div className="text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {settings.businessName || 'Commande Sûre'}
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Entrez votre code PIN</p>
      </div>
      <PinPad
        value={value}
        onChange={handleChange}
        disabled={isLocked}
        error={isLocked ? `Trop de tentatives. Réessayez dans ${remainingSeconds}s.` : error}
      />
    </div>
  )
}
