import { LocalCrashSource, type CrashSource, type RoundSeed } from './CrashController'
import {
  BetStatus,
  DEFAULT_TIMING,
  GamePhase,
  LIMITS,
  type BetSlot,
  type EngineEvent,
  type EngineSnapshot,
  type GameEngineApi,
  type GameTiming,
  type RoundBetResult,
  type RoundRecord,
  type SlotId,
} from './GameState'
import { MILESTONES, elapsedForMultiplier, floor2, multiplierAt } from './MultiplierEngine'

const STORAGE_KEY = 'goalrush.account.v1'
const HISTORY_LIMIT = 60

interface StoredAccount {
  balance: number
  history: RoundRecord[]
  nextRoundId: number
}

export interface GameEngineOptions {
  crashSource?: CrashSource
  timing?: Partial<GameTiming>
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  currency?: string
  now?: () => number
}

const cents = (v: number) => Math.round(v * 100) / 100

function emptySlot(id: SlotId, autoCashOut: number | null = null, stake = 0): BetSlot {
  return { id, status: BetStatus.IDLE, stake, autoCashOut, roundId: null, cashOutMultiplier: null, payout: null }
}

/**
 * Local, client-side round simulation with virtual credits.
 *
 * The engine owns every rule: phase timing, the crash point, bet validation,
 * cash-out validation and the balance. The renderer and the UI only read
 * snapshots and call the public methods, exactly as they would talk to a
 * server. Never use this class as the authority for real money.
 */
export class GameEngine implements GameEngineApi {
  private readonly timing: GameTiming
  private readonly crashSource: CrashSource
  private readonly storage: GameEngineOptions['storage']
  private readonly clock: () => number

  private snapshot: EngineSnapshot
  private readonly listeners = new Set<() => void>()
  private readonly eventListeners = new Set<(e: EngineEvent) => void>()

  private round: RoundSeed | null = null
  private roundRequest: number | null = null
  private intervalId: ReturnType<typeof setInterval> | null = null
  private lastCountdownSecond = -1
  private milestoneIndex = 0
  private started = false

  constructor(options: GameEngineOptions = {}) {
    this.timing = { ...DEFAULT_TIMING, ...options.timing }
    this.crashSource = options.crashSource ?? new LocalCrashSource()
    this.storage = options.storage === undefined ? safeLocalStorage() : options.storage
    this.clock = options.now ?? (() => performance.now())

    const stored = this.load()
    const now = this.clock()
    this.snapshot = {
      phase: GamePhase.ROUND_COMPLETE,
      roundId: stored.nextRoundId - 1,
      phaseStartedAt: now,
      phaseEndsAt: now,
      flightStartedAt: null,
      crashedAt: null,
      crashPoint: null,
      roundHash: null,
      balance: stored.balance,
      bets: [emptySlot(0, null, 100), emptySlot(1, null, 250)],
      history: stored.history,
      currency: options.currency ?? 'KES',
    }
  }

  // ------------------------------------------------------------------ lifecycle

  start(): void {
    if (this.started) return
    this.started = true
    this.beginRound(this.clock())
    // The renderer also calls update() every frame. This interval keeps rounds
    // (and auto cash-outs) running when the canvas is hidden or throttled.
    this.intervalId = setInterval(() => this.update(this.clock()), 50)
  }

  dispose(): void {
    if (this.intervalId !== null) clearInterval(this.intervalId)
    this.intervalId = null
    this.started = false
    this.listeners.clear()
    this.eventListeners.clear()
  }

  // ------------------------------------------------------------------ queries

  getSnapshot = (): EngineSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  on(listener: (event: EngineEvent) => void): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  getMultiplier(now: number): number {
    const s = this.snapshot
    if (s.phase === GamePhase.FLYING || s.phase === GamePhase.CASHED_OUT) {
      const m = multiplierAt(now - (s.flightStartedAt ?? now))
      // The engine may not have processed this instant yet; never show more than the crash.
      return this.round ? Math.min(m, this.round.crashPoint) : m
    }
    if (s.phase === GamePhase.CRASHED || s.phase === GamePhase.ROUND_COMPLETE) return s.crashPoint ?? 1
    return 1
  }

  // ------------------------------------------------------------------ simulation

  update(now: number): void {
    if (!this.started) return
    // Several transitions may be due at once (e.g. after a background tab wakes up).
    for (let guard = 0; guard < 8; guard++) {
      if (!this.step(now)) break
    }
  }

  /** Returns true when the phase changed and another step may be due. */
  private step(now: number): boolean {
    const s = this.snapshot
    switch (s.phase) {
      case GamePhase.WAITING: {
        if (s.phaseEndsAt !== null && now >= s.phaseEndsAt && this.round) {
          this.lastCountdownSecond = -1
          this.setPhase(GamePhase.COUNTDOWN, s.phaseEndsAt, s.phaseEndsAt + this.timing.countdownMs)
          return true
        }
        return false
      }
      case GamePhase.COUNTDOWN: {
        const ends = s.phaseEndsAt ?? now
        const secondsLeft = Math.ceil((ends - now) / 1000)
        if (secondsLeft !== this.lastCountdownSecond && secondsLeft > 0) {
          this.lastCountdownSecond = secondsLeft
          this.emit({ type: 'countdownTick', secondsLeft })
        }
        if (now >= ends) {
          this.launch(ends)
          return true
        }
        return false
      }
      case GamePhase.FLYING:
      case GamePhase.CASHED_OUT: {
        const round = this.round!
        const flightStart = s.flightStartedAt!
        const crashAt = flightStart + elapsedForMultiplier(round.crashPoint)
        const effectiveNow = Math.min(now, crashAt)
        const m = multiplierAt(effectiveNow - flightStart)

        // Auto cash-outs that were reached before the crash.
        for (const bet of this.snapshot.bets) {
          if (bet.status === BetStatus.ACTIVE && bet.autoCashOut !== null && bet.autoCashOut < round.crashPoint) {
            if (flightStart + elapsedForMultiplier(bet.autoCashOut) <= now) {
              this.settleCashOut(bet.id, bet.autoCashOut, true)
            }
          }
        }

        while (this.milestoneIndex < MILESTONES.length && MILESTONES[this.milestoneIndex] <= m) {
          if (MILESTONES[this.milestoneIndex] < round.crashPoint) {
            this.emit({ type: 'milestone', multiplier: MILESTONES[this.milestoneIndex] })
          }
          this.milestoneIndex++
        }

        if (now >= crashAt) {
          this.crash(crashAt)
          return true
        }
        return false
      }
      case GamePhase.CRASHED: {
        if (s.phaseEndsAt !== null && now >= s.phaseEndsAt) {
          this.completeRound(s.phaseEndsAt)
          return true
        }
        return false
      }
      case GamePhase.ROUND_COMPLETE: {
        if (s.phaseEndsAt !== null && now >= s.phaseEndsAt) {
          this.beginRound(s.phaseEndsAt)
          return true
        }
        return false
      }
    }
  }

  private beginRound(at: number): void {
    const roundId = this.snapshot.roundId + 1
    const bets = this.snapshot.bets.map((b) => {
      if (b.status === BetStatus.QUEUED) return { ...b, status: BetStatus.PENDING, roundId }
      if (b.status === BetStatus.CASHED_OUT || b.status === BetStatus.LOST) {
        return emptySlot(b.id, b.autoCashOut, b.stake)
      }
      return b
    }) as unknown as [BetSlot, BetSlot]

    this.round = null
    this.milestoneIndex = 0
    this.commit({
      phase: GamePhase.WAITING,
      roundId,
      phaseStartedAt: at,
      phaseEndsAt: at + this.timing.bettingMs,
      flightStartedAt: null,
      crashedAt: null,
      crashPoint: null,
      roundHash: null,
      bets,
    })
    this.emit({ type: 'phase', phase: GamePhase.WAITING, roundId })

    const request = roundId
    this.roundRequest = request
    this.crashSource
      .nextRound(roundId)
      .then((seed) => {
        if (this.roundRequest !== request || this.snapshot.roundId !== roundId) return
        this.round = seed
        this.commit({ roundHash: seed.hash })
      })
      .catch((err: unknown) => {
        this.emit({ type: 'error', message: `Could not prepare round: ${String(err)}` })
      })
  }

  private launch(at: number): void {
    const roundId = this.snapshot.roundId
    const bets = this.snapshot.bets.map((b) =>
      b.status === BetStatus.PENDING ? { ...b, status: BetStatus.ACTIVE, roundId } : b,
    ) as unknown as [BetSlot, BetSlot]
    this.commit({ phase: GamePhase.FLYING, phaseStartedAt: at, phaseEndsAt: null, flightStartedAt: at, bets })
    this.emit({ type: 'phase', phase: GamePhase.FLYING, roundId })
    this.emit({ type: 'launch', roundId })
  }

  private crash(at: number): void {
    const round = this.round!
    const bets = this.snapshot.bets.map((b) =>
      b.status === BetStatus.ACTIVE ? { ...b, status: BetStatus.LOST, payout: 0 } : b,
    ) as unknown as [BetSlot, BetSlot]
    this.commit({
      phase: GamePhase.CRASHED,
      phaseStartedAt: at,
      phaseEndsAt: at + this.timing.crashedMs,
      crashedAt: at,
      crashPoint: round.crashPoint,
      bets,
    })
    this.emit({ type: 'phase', phase: GamePhase.CRASHED, roundId: this.snapshot.roundId })
    this.emit({ type: 'crash', crashPoint: round.crashPoint, roundId: this.snapshot.roundId })
  }

  private completeRound(at: number): void {
    const round = this.round!
    const roundId = this.snapshot.roundId
    const results: RoundBetResult[] = this.snapshot.bets
      .filter((b) => b.roundId === roundId && (b.status === BetStatus.CASHED_OUT || b.status === BetStatus.LOST))
      .map((b) => ({ slot: b.id, stake: b.stake, cashOutMultiplier: b.cashOutMultiplier, payout: b.payout ?? 0 }))
    const record: RoundRecord = {
      roundId,
      crashPoint: round.crashPoint,
      endedAt: Date.now(),
      hash: round.hash,
      seed: round.seed,
      bets: results,
    }
    const history = [record, ...this.snapshot.history].slice(0, HISTORY_LIMIT)
    this.commit({ phase: GamePhase.ROUND_COMPLETE, phaseStartedAt: at, phaseEndsAt: at + this.timing.completeMs, history })
    this.emit({ type: 'phase', phase: GamePhase.ROUND_COMPLETE, roundId })
  }

  private setPhase(phase: GamePhase, startedAt: number, endsAt: number | null): void {
    this.commit({ phase, phaseStartedAt: startedAt, phaseEndsAt: endsAt })
    this.emit({ type: 'phase', phase, roundId: this.snapshot.roundId })
  }

  // ------------------------------------------------------------------ player actions

  placeBet(slot: SlotId, stakeInput: number): boolean {
    const stake = cents(stakeInput)
    const bet = this.snapshot.bets[slot]
    const allowed: BetStatus[] = [BetStatus.IDLE, BetStatus.CASHED_OUT, BetStatus.LOST]
    if (!allowed.includes(bet.status)) return this.reject(slot, 'This bet is already placed.')
    if (!Number.isFinite(stake) || stake < LIMITS.minStake) return this.reject(slot, `Minimum stake is ${LIMITS.minStake}.`)
    if (stake > LIMITS.maxStake) return this.reject(slot, `Maximum stake is ${LIMITS.maxStake}.`)
    if (stake > this.snapshot.balance) return this.reject(slot, 'Not enough balance for this stake.')

    const phase = this.snapshot.phase
    const bettingOpen = phase === GamePhase.WAITING || phase === GamePhase.COUNTDOWN
    const status = bettingOpen ? BetStatus.PENDING : BetStatus.QUEUED
    const roundId = bettingOpen ? this.snapshot.roundId : this.snapshot.roundId + 1
    this.updateSlot(slot, { status, stake, roundId, cashOutMultiplier: null, payout: null }, -stake)
    this.emit({ type: 'betPlaced', slot, stake, queued: !bettingOpen })
    return true
  }

  cancelBet(slot: SlotId): boolean {
    const bet = this.snapshot.bets[slot]
    if (bet.status !== BetStatus.PENDING && bet.status !== BetStatus.QUEUED) return false
    this.updateSlot(slot, { status: BetStatus.IDLE, roundId: null }, bet.stake)
    this.emit({ type: 'betCancelled', slot })
    return true
  }

  cashOut(slot: SlotId): boolean {
    const now = this.clock()
    this.update(now) // make sure a crash that is already due is applied first
    const s = this.snapshot
    const bet = s.bets[slot]
    if (bet.status !== BetStatus.ACTIVE) return false
    if (s.phase !== GamePhase.FLYING && s.phase !== GamePhase.CASHED_OUT) return false
    const m = floor2(multiplierAt(now - (s.flightStartedAt ?? now)))
    if (!this.round || m >= this.round.crashPoint) return this.reject(slot, 'Too late: the ball already exploded.')
    this.settleCashOut(slot, m, false)
    return true
  }

  setAutoCashOut(slot: SlotId, value: number | null): void {
    const v = value === null || !Number.isFinite(value) ? null : Math.max(LIMITS.minAutoCashOut, floor2(value))
    const bet = this.snapshot.bets[slot]
    if (bet.autoCashOut === v) return
    this.updateSlot(slot, { autoCashOut: v }, 0)
  }

  topUp(amount: number = LIMITS.topUpAmount): void {
    this.commit({ balance: cents(this.snapshot.balance + amount) })
  }

  resetAccount(): void {
    const bets = this.snapshot.bets.map((b) =>
      b.status === BetStatus.ACTIVE ? b : emptySlot(b.id, b.autoCashOut, b.stake),
    ) as unknown as [BetSlot, BetSlot]
    this.commit({ balance: LIMITS.startingBalance, history: [], bets })
  }

  // ------------------------------------------------------------------ internals

  private settleCashOut(slot: SlotId, multiplier: number, auto: boolean): void {
    const bet = this.snapshot.bets[slot]
    const payout = floor2(bet.stake * multiplier)
    this.updateSlot(slot, { status: BetStatus.CASHED_OUT, cashOutMultiplier: multiplier, payout }, payout)
    this.emit({ type: 'cashOut', slot, multiplier, payout, auto })

    const s = this.snapshot
    const stillActive = s.bets.some((b) => b.status === BetStatus.ACTIVE)
    if (s.phase === GamePhase.FLYING && !stillActive) {
      this.commit({ phase: GamePhase.CASHED_OUT })
      this.emit({ type: 'phase', phase: GamePhase.CASHED_OUT, roundId: s.roundId })
    }
  }

  private updateSlot(slot: SlotId, patch: Partial<BetSlot>, balanceDelta: number): void {
    const bets = [...this.snapshot.bets] as [BetSlot, BetSlot]
    bets[slot] = { ...bets[slot], ...patch }
    this.commit({ bets, balance: cents(this.snapshot.balance + balanceDelta) })
  }

  private reject(slot: SlotId, message: string): false {
    this.emit({ type: 'error', slot, message })
    return false
  }

  private commit(patch: Partial<EngineSnapshot>): void {
    const prev = this.snapshot
    this.snapshot = { ...prev, ...patch }
    if (patch.balance !== undefined || patch.history !== undefined || patch.bets !== undefined) this.save()
    for (const l of this.listeners) l()
  }

  private emit(event: EngineEvent): void {
    for (const l of this.eventListeners) l(event)
  }

  private load(): StoredAccount {
    const fallback: StoredAccount = { balance: LIMITS.startingBalance, history: [], nextRoundId: 1001 }
    try {
      const raw = this.storage?.getItem(STORAGE_KEY)
      if (!raw) return fallback
      const parsed = JSON.parse(raw) as Partial<StoredAccount>
      return {
        balance: typeof parsed.balance === 'number' && parsed.balance >= 0 ? parsed.balance : fallback.balance,
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, HISTORY_LIMIT) : [],
        nextRoundId: typeof parsed.nextRoundId === 'number' ? parsed.nextRoundId : fallback.nextRoundId,
      }
    } catch {
      return fallback
    }
  }

  private save(): void {
    if (!this.storage) return
    const s = this.snapshot
    // Stakes that are reserved but not yet settled are refunded if the page
    // is closed, so the stored balance counts them as available.
    const reserved = s.bets.reduce(
      (sum, b) =>
        b.status === BetStatus.PENDING || b.status === BetStatus.QUEUED || b.status === BetStatus.ACTIVE ? sum + b.stake : sum,
      0,
    )
    const data: StoredAccount = { balance: cents(s.balance + reserved), history: s.history as RoundRecord[], nextRoundId: s.roundId + 1 }
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      /* storage full or disabled: the session still works */
    }
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}
