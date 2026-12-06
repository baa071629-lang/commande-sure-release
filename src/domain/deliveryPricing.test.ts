import { describe, expect, it } from 'vitest'
import { findZonePricing, normalizeZoneKey } from './deliveryPricing'
import type { DeliveryZonePricing } from './types'

function zone(overrides: Partial<DeliveryZonePricing> = {}): DeliveryZonePricing {
  return {
    id: 'z1',
    city: 'Dakar',
    neighborhood: 'Pikine',
    currencyCode: 'XOF',
    feeCharged: 1500,
    deliveryCost: 1000,
    courier: 'Baye',
    usageCount: 3,
    updatedAt: 0,
    ...overrides,
  }
}

describe('deliveryPricing', () => {
  it('matches a zone regardless of case and surrounding whitespace', () => {
    expect(normalizeZoneKey('Dakar', 'Pikine', 'XOF')).toBe(normalizeZoneKey(' dakar ', ' PIKINE ', 'XOF'))
  })

  it('finds the remembered fee/courier for a previously used city+neighborhood+currency (the "Pikine -> 1500 FCFA" example)', () => {
    const zones = [zone()]
    const match = findZonePricing(zones, 'Dakar', 'Pikine', 'XOF')
    expect(match?.feeCharged).toBe(1500)
    expect(match?.courier).toBe('Baye')
  })

  it('matches case-insensitively and trims whitespace', () => {
    const zones = [zone()]
    expect(findZonePricing(zones, ' dakar ', ' PIKINE ', 'XOF')?.id).toBe('z1')
  })

  it('returns undefined for an unknown zone', () => {
    const zones = [zone()]
    expect(findZonePricing(zones, 'Dakar', 'Mermoz', 'XOF')).toBeUndefined()
  })

  it('returns undefined when both city and neighborhood are empty (nothing to match on)', () => {
    const zones = [zone({ city: '', neighborhood: '' })]
    expect(findZonePricing(zones, '', '', 'XOF')).toBeUndefined()
  })

  it('does NOT match the same city+neighborhood remembered in a DIFFERENT currency — confirmed real gap fixed', () => {
    const zones = [zone({ currencyCode: 'XOF' })]
    expect(findZonePricing(zones, 'Dakar', 'Pikine', 'EUR')).toBeUndefined()
  })

  it('finds the correct currency-specific tariff when the same zone has separate entries per currency', () => {
    const xofZone = zone({ id: 'z-xof', currencyCode: 'XOF', feeCharged: 1500 })
    const eurZone = zone({ id: 'z-eur', currencyCode: 'EUR', feeCharged: 5 })
    const zones = [xofZone, eurZone]
    expect(findZonePricing(zones, 'Dakar', 'Pikine', 'XOF')?.id).toBe('z-xof')
    expect(findZonePricing(zones, 'Dakar', 'Pikine', 'EUR')?.id).toBe('z-eur')
  })
})
