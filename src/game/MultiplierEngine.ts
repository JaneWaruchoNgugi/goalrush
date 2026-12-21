/**
 * Time-based multiplier curve. The multiplier only depends on elapsed flight
 * time, never on frame count, so every client (and a server) computes the same
 * value for the same instant.
 *
 *   m(t) = e^(GROWTH * t)      t in seconds
 *
 * 2x after ~7.7 s, 10x after ~25.6 s, 100x after ~51 s.
 */
export const GROWTH_PER_SECOND = 0.09

export function multiplierAt(elapsedMs: number): number {
  if (elapsedMs <= 0) return 1
  return Math.exp((GROWTH_PER_SECOND * elapsedMs) / 1000)
}

/** Inverse of multiplierAt: how long the flight takes to reach `m`. */
export function elapsedForMultiplier(m: number): number {
  if (m <= 1) return 0
  return (Math.log(m) / GROWTH_PER_SECOND) * 1000
}

/** Truncate (never round up) to 2 decimals, as payouts must not exceed the real value. */
export function floor2(value: number): number {
  return Math.floor(value * 100 + 1e-9) / 100
}

export function formatMultiplier(m: number): string {
  return `${floor2(m).toFixed(2)}x`
}

export const MILESTONES = [2, 3, 5, 10, 20, 50, 100, 250, 500, 1000] as const
