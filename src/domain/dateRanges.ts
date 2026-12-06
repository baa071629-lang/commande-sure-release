export type DateRangePreset = '7d' | '30d' | 'month' | 'all'

export const DATE_RANGE_LABELS: Record<DateRangePreset, string> = {
  '7d': '7 derniers jours',
  '30d': '30 derniers jours',
  month: 'Ce mois-ci',
  all: 'Tout',
}

export function rangeStart(preset: DateRangePreset): number {
  const now = new Date()
  switch (preset) {
    case '7d':
      return now.getTime() - 7 * 24 * 60 * 60 * 1000
    case '30d':
      return now.getTime() - 30 * 24 * 60 * 60 * 1000
    case 'month':
      return new Date(now.getFullYear(), now.getMonth(), 1).getTime()
    case 'all':
      return 0
  }
}

export function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
