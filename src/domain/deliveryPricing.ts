import type { DeliveryZonePricing } from './types'

/**
 * Case/whitespace-insensitive so "Pikine" and "pikine " match the same remembered zone. Includes
 * the currency: the same city+neighborhood can have separate remembered tariffs in different
 * currencies (see `DeliveryZonePricing.currencyCode`'s doc comment) — two tariffs that only differ
 * by currency must never be treated as the same zone.
 */
export function normalizeZoneKey(city: string, neighborhood: string, currencyCode: string): string {
  return `${city.trim().toLowerCase()}|${neighborhood.trim().toLowerCase()}|${currencyCode}`
}

export function findZonePricing(
  zones: DeliveryZonePricing[],
  city: string,
  neighborhood: string,
  currencyCode: string,
): DeliveryZonePricing | undefined {
  if (!city.trim() && !neighborhood.trim()) return undefined
  const key = normalizeZoneKey(city, neighborhood, currencyCode)
  return zones.find((zone) => normalizeZoneKey(zone.city, zone.neighborhood, zone.currencyCode) === key)
}
