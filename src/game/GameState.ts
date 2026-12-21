/**
 * Shared game types. Nothing in here depends on React or the Canvas renderer,
 * so the same contracts can later be served by a remote (server-authoritative)
 * implementation over WebSockets.
 */

export const GamePhase = {
  /** Betting window is open. */
  WAITING: 'WAITING',
  /** Final seconds before kick-off. Bets are still accepted. */
  COUNTDOWN: 'COUNTDOWN',
  /** Football is in the air, multiplier rising. */
  FLYING: 'FLYING',
  /** Still flying, but every bet the player had in this round has been cashed out. */
  CASHED_OUT: 'CASHED_OUT',
  /** The football exploded. The explosion animation plays. */
  CRASHED: 'CRASHED',
  /** Results settled and history updated; the next round is being prepared. */
  ROUND_COMPLETE: 'ROUND_COMPLETE',
} as const
export type GamePhase = (typeof GamePhase)[keyof typeof GamePhase]

export const BetStatus = {
  IDLE: 'IDLE',
  /** Stake reserved for the round that is about to launch. */
  PENDING: 'PENDING',
  /** Placed while a round was running: it joins the next round. */
  QUEUED: 'QUEUED',
  /** Riding the current flight. */
  ACTIVE: 'ACTIVE',
  CASHED_OUT: 'CASHED_OUT',
  LOST: 'LOST',
} as const
export type BetStatus = (typeof BetStatus)[keyof typeof BetStatus]

export type SlotId = 0 | 1

export interface BetSlot {
  readonly id: SlotId
  readonly status: BetStatus
  readonly stake: number
  /** Cash out automatically at this multiplier (null = manual only). */
  readonly autoCashOut: number | null
  readonly roundId: number | null
  readonly cashOutMultiplier: number | null
  readonly payout: number | null
}

export interface RoundBetResult {
  readonly slot: SlotId
  readonly stake: number
  readonly cashOutMultiplier: number | null
  readonly payout: number
}

export interface RoundRecord {
  readonly roundId: number
  readonly crashPoint: number
  readonly endedAt: number
  /** SHA-256 of the seed, published before the round started. */
  readonly hash: string
  /** Seed revealed after the crash, so the crash point can be verified. */
  readonly seed: string
  readonly bets: readonly RoundBetResult[]
}

export interface GameTiming {
  bettingMs: number
  countdownMs: number
  crashedMs: number
  completeMs: number
}

export const DEFAULT_TIMING: GameTiming = {
  bettingMs: 5000,
  countdownMs: 3000,
  crashedMs: 2800,
  completeMs: 1200,
}

export interface EngineSnapshot {
  readonly phase: GamePhase
  readonly roundId: number
  /** performance.now() based timestamps */
  readonly phaseStartedAt: number
  readonly phaseEndsAt: number | null
  readonly flightStartedAt: number | null
  readonly crashedAt: number | null
  /** Only known to the client once the round has crashed. */
  readonly crashPoint: number | null
  readonly roundHash: string | null
  readonly balance: number
  readonly bets: readonly [BetSlot, BetSlot]
  readonly history: readonly RoundRecord[]
  readonly currency: string
}

export type EngineEvent =
  | { type: 'phase'; phase: GamePhase; roundId: number }
  | { type: 'countdownTick'; secondsLeft: number }
  | { type: 'launch'; roundId: number }
  | { type: 'milestone'; multiplier: number }
  | { type: 'cashOut'; slot: SlotId; multiplier: number; payout: number; auto: boolean }
  | { type: 'crash'; crashPoint: number; roundId: number }
  | { type: 'betPlaced'; slot: SlotId; stake: number; queued: boolean }
  | { type: 'betCancelled'; slot: SlotId }
  | { type: 'error'; slot?: SlotId; message: string }

/**
 * What the UI and the renderer need from a game engine. The bundled
 * `GameEngine` simulates rounds locally; a server-backed client (WebSocket +
 * server-side crash generation and cash-out validation) would implement the
 * same interface, and the UI would not change.
 */
export interface GameEngineApi {
  start(): void
  dispose(): void
  /** Advance the simulation to `now` (idempotent, time based). */
  update(now: number): void
  getSnapshot(): EngineSnapshot
  subscribe(listener: () => void): () => void
  on(listener: (event: EngineEvent) => void): () => void
  /** Current multiplier for display. Crash point once crashed, 1 before launch. */
  getMultiplier(now: number): number
  placeBet(slot: SlotId, stake: number): boolean
  cancelBet(slot: SlotId): boolean
  cashOut(slot: SlotId): boolean
  setAutoCashOut(slot: SlotId, value: number | null): void
  topUp(amount: number): void
  resetAccount(): void
}

export const LIMITS = {
  minStake: 10,
  maxStake: 50000,
  minAutoCashOut: 1.01,
  maxMultiplier: 10000,
  startingBalance: 5000,
  topUpAmount: 1000,
} as const
