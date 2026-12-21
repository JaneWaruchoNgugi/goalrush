import { LIMITS } from './GameState'

/**
 * Crash point generation.
 *
 * Each round gets a random seed. Its SHA-256 hash is published before the
 * round starts and the seed is revealed after the crash, so anyone can verify
 * the crash point was fixed in advance (a "provably fair" scheme).
 *
 * In a real-money deployment this class runs on the server only: the client
 * must never know the seed or crash point before the crash.
 */
export interface RoundSeed {
  seed: string
  hash: string
  crashPoint: number
}

export interface CrashSource {
  nextRound(roundId: number): Promise<RoundSeed>
}

/** House edge expressed as the 1-in-N chance of an instant 1.00x crash. */
const INSTANT_CRASH_ONE_IN = 33

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let out = ''
  for (let i = 0; i < arr.length; i++) out += arr[i].toString(16).padStart(2, '0')
  return out
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  if (globalThis.crypto?.subtle) {
    return toHex(await globalThis.crypto.subtle.digest('SHA-256', data))
  }
  // Fallback for insecure contexts (plain-http LAN testing): not cryptographic,
  // still deterministic so the verification UI keeps working.
  let h1 = 0x811c9dc5
  let h2 = 0x1b873593
  for (let i = 0; i < data.length; i++) {
    h1 = Math.imul(h1 ^ data[i], 16777619)
    h2 = Math.imul(h2 ^ data[i], 2246822519)
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
  return (part(h1) + part(h2)).repeat(4)
}

function randomSeed(): string {
  const bytes = new Uint8Array(32)
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return toHex(bytes)
}

/** Derive the crash point from a hex hash (first 52 bits). */
export function crashPointFromHash(hashHex: string): number {
  const h = parseInt(hashHex.slice(0, 13), 16)
  const e = 2 ** 52
  if (h % INSTANT_CRASH_ONE_IN === 0) return 1
  const raw = Math.floor((100 * e - h) / (e - h)) / 100
  return Math.min(Math.max(1, raw), LIMITS.maxMultiplier)
}

export async function verifyRound(seed: string, roundId: number): Promise<{ hash: string; crashPoint: number }> {
  const hash = await sha256Hex(seed)
  const outcome = await sha256Hex(`${seed}:${roundId}`)
  return { hash, crashPoint: crashPointFromHash(outcome) }
}

/** Local, in-browser crash source used by the virtual-credit simulation. */
export class LocalCrashSource implements CrashSource {
  async nextRound(roundId: number): Promise<RoundSeed> {
    const seed = randomSeed()
    const { hash, crashPoint } = await verifyRound(seed, roundId)
    return { seed, hash, crashPoint }
  }
}

/**
 * Development helper: plays a fixed list of crash points in a loop
 * (enabled with ?crash=1.5,8,30 in dev builds only).
 */
export class ScriptedCrashSource implements CrashSource {
  private readonly points: number[]
  private index = 0
  constructor(points: number[]) {
    this.points = points.length ? points : [2]
  }
  async nextRound(roundId: number): Promise<RoundSeed> {
    const crashPoint = this.points[this.index++ % this.points.length]
    const seed = `scripted-${roundId}-${crashPoint}`
    return { seed, hash: await sha256Hex(seed), crashPoint }
  }
}
