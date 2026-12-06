import type { ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/schema'
import { PinSetup } from './PinSetup'
import { PinEntry } from './PinEntry'
import { CountrySetup } from '../onboarding/CountrySetup'
import { useAuthStore } from '../../store/authStore'

export function PinGate({ children }: { children: ReactNode }) {
  const settings = useLiveQuery(() => db.settings.get(1))
  const unlocked = useAuthStore((state) => state.unlocked)

  if (settings === undefined) {
    return <div className="flex min-h-dvh items-center justify-center bg-white dark:bg-slate-950" />
  }

  // Country comes first — it drives the currency and payment method defaults everything else uses.
  if (!settings.countryCode) {
    return <CountrySetup />
  }

  if (!settings.pinHash) {
    return <PinSetup />
  }

  if (!unlocked) {
    return <PinEntry settings={settings} />
  }

  return <>{children}</>
}
