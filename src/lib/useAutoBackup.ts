import { useEffect } from 'react'
import { getSettings } from '../db/settingsRepo'
import { runAutoBackupIfDue } from './autoBackup'

/** How often to re-check while the app is open and in the foreground. A cheap no-op most of the time — see `runAutoBackupIfDue`. */
const CHECK_INTERVAL_MS = 5 * 60 * 1000

/**
 * Triggers the automatic local backup at two natural checkpoints: periodically while the app is
 * open, and whenever the app is backgrounded (tab hidden, app switched away from, phone locked) —
 * a real, meaningful pause in activity, not "every keystroke". There is no way to run this while the
 * app is fully closed without a native background-task plugin (a new dependency this project
 * doesn't have); see `autoBackup.ts`'s module doc comment and SECURITY.md for this limitation.
 */
export function useAutoBackup() {
  useEffect(() => {
    async function check() {
      const settings = await getSettings()
      await runAutoBackupIfDue(settings)
    }

    void check()
    const interval = setInterval(check, CHECK_INTERVAL_MS)

    function handleVisibilityChange() {
      if (document.hidden) void check()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])
}
