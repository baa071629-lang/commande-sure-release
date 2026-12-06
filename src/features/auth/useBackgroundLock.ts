import { useEffect } from 'react'
import { useAuthStore } from '../../store/authStore'

/**
 * Re-locks the app as soon as it's backgrounded (tab hidden, app switched away from,
 * phone locked). Without this, `unlocked` stays true in memory indefinitely and the
 * PIN would only ever be asked once per app process — pointless as a lock screen.
 */
export function useBackgroundLock() {
  const lock = useAuthStore((state) => state.lock)

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.hidden) lock()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [lock])
}
