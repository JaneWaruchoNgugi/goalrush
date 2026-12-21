const cache = new Map<string, Intl.NumberFormat>()

export function formatMoney(value: number, currency: string): string {
  let fmt = cache.get(currency)
  if (!fmt) {
    fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    cache.set(currency, fmt)
  }
  return `${currency} ${fmt.format(value)}`
}

export function formatAmount(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

/** Colour band for a crash multiplier badge. */
export function multiplierTier(m: number): 'low' | 'mid' | 'high' | 'epic' {
  if (m < 2) return 'low'
  if (m < 10) return 'mid'
  if (m < 50) return 'high'
  return 'epic'
}
