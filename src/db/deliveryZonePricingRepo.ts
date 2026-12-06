import { db } from './schema'
import { generateId } from '../domain/id'
import { normalizeZoneKey } from '../domain/deliveryPricing'
import type { DeliveryZonePricing } from '../domain/types'

export async function listZonePricing(): Promise<DeliveryZonePricing[]> {
  return db.deliveryZonePricing.toArray()
}

/**
 * Called when an order is saved — remembers (or updates) the fee/courier for this zone so the
 * next order to the same city+neighborhood+currency can suggest it instead of asking the seller to
 * retype it. A zone already remembered in a DIFFERENT currency is never touched — see
 * `DeliveryZonePricing.currencyCode`'s doc comment.
 */
export async function recordZoneUsage(params: {
  city: string
  neighborhood: string
  currencyCode: string
  feeCharged: number
  deliveryCost: number
  courier: string
}): Promise<void> {
  const city = params.city.trim()
  const neighborhood = params.neighborhood.trim()
  if (!city && !neighborhood) return

  const key = normalizeZoneKey(city, neighborhood, params.currencyCode)
  const existing = (await db.deliveryZonePricing.toArray()).find(
    (zone) => normalizeZoneKey(zone.city, zone.neighborhood, zone.currencyCode) === key,
  )

  if (existing) {
    await db.deliveryZonePricing.update(existing.id, {
      feeCharged: params.feeCharged,
      deliveryCost: params.deliveryCost,
      courier: params.courier || existing.courier,
      usageCount: existing.usageCount + 1,
      updatedAt: Date.now(),
    })
  } else {
    await db.deliveryZonePricing.add({
      id: generateId(),
      city,
      neighborhood,
      currencyCode: params.currencyCode,
      feeCharged: params.feeCharged,
      deliveryCost: params.deliveryCost,
      courier: params.courier,
      usageCount: 1,
      updatedAt: Date.now(),
    })
  }
}
