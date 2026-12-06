import { useState } from 'react'
import { PinPad } from './PinPad'
import { DEFAULT_PIN_ITERATIONS, generateSalt, hashPin, isValidPinFormat } from '../../domain/pin'
import { updateSettings } from '../../db/settingsRepo'
import { useAuthStore } from '../../store/authStore'

export function PinSetup() {
  const [step, setStep] = useState<'create' | 'confirm'>('create')
  const [firstPin, setFirstPin] = useState('')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const unlock = useAuthStore((state) => state.unlock)

  async function handleChange(next: string) {
    setValue(next)
    if (next.length !== 4) return

    if (step === 'create') {
      if (!isValidPinFormat(next)) {
        setError('Le code doit contenir 4 chiffres.')
        setValue('')
        return
      }
      setFirstPin(next)
      setStep('confirm')
      setValue('')
      setError(null)
      return
    }

    if (next !== firstPin) {
      setError('Les deux codes ne correspondent pas. Recommencez.')
      setStep('create')
      setFirstPin('')
      setValue('')
      return
    }

    const salt = generateSalt()
    const pinHash = await hashPin(next, salt)
    await updateSettings({ pinHash, pinSalt: salt, pinKdfIterations: DEFAULT_PIN_ITERATIONS, pinFailedAttempts: 0, pinLockedUntil: null })
    unlock()
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-white px-6 dark:bg-slate-950">
      <div className="text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {step === 'create' ? 'Créez votre code PIN' : 'Confirmez votre code PIN'}
        </h1>
        <p className="mt-2 max-w-xs text-sm text-slate-500 dark:text-slate-400">
          Ce code protège l'accès à l'application sur cet appareil. Retenez-le bien : il n'y a pas de récupération automatique.
        </p>
      </div>
      <PinPad value={value} onChange={handleChange} error={error} />
    </div>
  )
}
