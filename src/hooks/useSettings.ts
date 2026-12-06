import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import type { Settings } from '../domain/types'

const FALLBACK: Settings = {
  id: 1,
  businessName: '',
  countryCode: null,
  currencyCode: 'XOF',
  pinHash: null,
  pinSalt: null,
  pinKdfIterations: null,
  pinFailedAttempts: 0,
  pinLockedUntil: null,
  orderSources: ['WhatsApp', 'Instagram', 'Facebook', 'TikTok'],
  paymentMethods: ['Paiement à la livraison', 'Mobile Money', 'Virement bancaire', 'Espèces'],
  deliveryCouriers: [],
  whatsappCountryCode: '',
  theme: 'system',
  uiMode: 'simple',
  createdAt: Date.now(),
  updatedAt: Date.now(),
}

export function useSettings(): Settings {
  const settings = useLiveQuery(() => db.settings.get(1))
  return settings ?? FALLBACK
}
