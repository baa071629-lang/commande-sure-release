import { afterEach, describe, expect, it } from 'vitest'
import { db } from './schema'
import { listZonePricing, recordZoneUsage } from './deliveryZonePricingRepo'

afterEach(async () => {
  await db.deliveryZonePricing.clear()
})

describe('recordZoneUsage — a tariff is identified by city + neighborhood + currency (confirmed real bug fixed)', () => {
  it('creates a new tariff for a brand-new city+neighborhood+currency', async () => {
    await recordZoneUsage({ city: 'Dakar', neighborhood: 'Plateau', currencyCode: 'XOF', feeCharged: 1000, deliveryCost: 500, courier: 'Baye' })
    const zones = await listZonePricing()
    expect(zones).toHaveLength(1)
    expect(zones[0].currencyCode).toBe('XOF')
  })

  it('updates the existing tariff when the SAME city+neighborhood+currency is used again', async () => {
    await recordZoneUsage({ city: 'Dakar', neighborhood: 'Plateau', currencyCode: 'XOF', feeCharged: 1000, deliveryCost: 500, courier: 'Baye' })
    await recordZoneUsage({ city: 'Dakar', neighborhood: 'Plateau', currencyCode: 'XOF', feeCharged: 1200, deliveryCost: 600, courier: 'Baye' })
    const zones = await listZonePricing()
    expect(zones).toHaveLength(1)
    expect(zones[0].feeCharged).toBe(1200)
    expect(zones[0].usageCount).toBe(2)
  })

  it('creates a SEPARATE tariff for the same city+neighborhood in a DIFFERENT currency — never overwrites the other currency\'s record', async () => {
    await recordZoneUsage({ city: 'Dakar', neighborhood: 'Plateau', currencyCode: 'XOF', feeCharged: 1000, deliveryCost: 500, courier: 'Baye' })
    await recordZoneUsage({ city: 'Dakar', neighborhood: 'Plateau', currencyCode: 'EUR', feeCharged: 5, deliveryCost: 2, courier: 'Baye' })

    const zones = await listZonePricing()
    expect(zones).toHaveLength(2)

    const xofZone = zones.find((zone) => zone.currencyCode === 'XOF')!
    const eurZone = zones.find((zone) => zone.currencyCode === 'EUR')!
    // The XOF tariff recorded first must be completely untouched by the later EUR usage.
    expect(xofZone.feeCharged).toBe(1000)
    expect(xofZone.usageCount).toBe(1)
    expect(eurZone.feeCharged).toBe(5)
    expect(eurZone.usageCount).toBe(1)
  })
})
