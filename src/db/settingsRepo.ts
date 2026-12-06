import { db } from './schema'
import type { Settings } from '../domain/types'

const DEFAULT_SETTINGS: Settings = {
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

export async function getSettings(): Promise<Settings> {
  const existing = await db.settings.get(1)
  if (existing) return existing
  await db.settings.put(DEFAULT_SETTINGS)
  return DEFAULT_SETTINGS
}

export async function updateSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
  const current = await getSettings()
  await db.settings.put({ ...current, ...patch, id: 1, updatedAt: Date.now() })
}
