export function dateToInputValue(timestamp: number | null): string {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const offset = date.getTimezoneOffset()
  return new Date(timestamp - offset * 60000).toISOString().slice(0, 10)
}

export function inputValueToDate(value: string): number | null {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day).getTime()
}
