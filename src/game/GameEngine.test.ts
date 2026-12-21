import { describe, expect, it } from 'vitest'
import { crashPointFromHash, verifyRound, type CrashSource } from './CrashController'
import { GameEngine } from './GameEngine'
import { BetStatus, GamePhase, type EngineEvent } from './GameState'
import { elapsedForMultiplier, floor2, multiplierAt } from './MultiplierEngine'

class FixedCrash implements CrashSource {
  points: number[]
  constructor(...points: number[]) {
    this.points = points
  }
  async nextRound() {
    return { seed: 'seed', hash: 'hash', crashPoint: this.points.shift() ?? 2 }
  }
}

function setup(...points: number[]) {
  let now = 0
  const engine = new GameEngine({ crashSource: new FixedCrash(...points), storage: null, now: () => now })
  const events: EngineEvent[] = []
  engine.on((e) => events.push(e))
  engine.start()
  const advance = async (ms: number) => {
    await Promise.resolve() // let the crash source resolve
    await Promise.resolve()
    const end = now + ms
    while (now < end) {
      now = Math.min(end, now + 16)
      engine.update(now)
    }
  }
  return { engine, events, advance, getNow: () => now }
}

describe('MultiplierEngine', () => {
  it('is time based and invertible', () => {
    expect(multiplierAt(0)).toBe(1)
    expect(multiplierAt(elapsedForMultiplier(2.5))).toBeCloseTo(2.5, 6)
    expect(floor2(1.999)).toBe(1.99)
  })
})

describe('CrashController', () => {
  it('derives crash points >= 1 and verifies rounds', async () => {
    expect(crashPointFromHash('0'.repeat(64))).toBe(1)
    expect(crashPointFromHash('8' + '0'.repeat(63))).toBeGreaterThanOrEqual(1)
    const a = await verifyRound('abc', 1)
    const b = await verifyRound('abc', 1)
    expect(a).toEqual(b)
  })
})

describe('GameEngine', () => {
  it('runs the full phase sequence and records history', async () => {
    const { engine, events, advance } = setup(1.5)
    expect(engine.getSnapshot().phase).toBe(GamePhase.WAITING)
    await advance(5000)
    expect(engine.getSnapshot().phase).toBe(GamePhase.COUNTDOWN)
    await advance(3000)
    expect(engine.getSnapshot().phase).toBe(GamePhase.FLYING)
    await advance(elapsedForMultiplier(1.5) + 20)
    expect(engine.getSnapshot().phase).toBe(GamePhase.CRASHED)
    expect(engine.getSnapshot().crashPoint).toBe(1.5)
    await advance(2800)
    expect(engine.getSnapshot().phase).toBe(GamePhase.ROUND_COMPLETE)
    expect(engine.getSnapshot().history[0].crashPoint).toBe(1.5)
    await advance(1200)
    expect(engine.getSnapshot().phase).toBe(GamePhase.WAITING)
    expect(events.filter((e) => e.type === 'countdownTick').map((e) => (e as { secondsLeft: number }).secondsLeft)).toEqual([3, 2, 1])
  })

  it('pays a manual cash-out and loses an uncashed bet', async () => {
    const { engine, advance } = setup(3)
    const start = engine.getSnapshot().balance
    expect(engine.placeBet(0, 100)).toBe(true)
    expect(engine.placeBet(1, 200)).toBe(true)
    expect(engine.getSnapshot().balance).toBe(start - 300)
    await advance(8000)
    expect(engine.getSnapshot().bets[0].status).toBe(BetStatus.ACTIVE)
    await advance(elapsedForMultiplier(2))
    expect(engine.cashOut(0)).toBe(true)
    const b0 = engine.getSnapshot().bets[0]
    expect(b0.status).toBe(BetStatus.CASHED_OUT)
    expect(b0.cashOutMultiplier).toBeGreaterThanOrEqual(1.99)
    expect(b0.cashOutMultiplier).toBeLessThan(3)
    await advance(elapsedForMultiplier(3) - elapsedForMultiplier(2) + 100)
    expect(engine.getSnapshot().bets[1].status).toBe(BetStatus.LOST)
    expect(engine.getSnapshot().balance).toBeCloseTo(start - 300 + b0.payout!, 2)
    expect(engine.cashOut(1)).toBe(false)
  })

  it('auto cash-out triggers at the exact target, and not above the crash', async () => {
    const { engine, advance } = setup(2.5, 1.8)
    engine.setAutoCashOut(0, 2)
    engine.setAutoCashOut(1, 3)
    engine.placeBet(0, 100)
    engine.placeBet(1, 100)
    await advance(8000 + elapsedForMultiplier(2.5) + 50)
    const s = engine.getSnapshot()
    expect(s.bets[0].status).toBe(BetStatus.CASHED_OUT)
    expect(s.bets[0].cashOutMultiplier).toBe(2)
    expect(s.bets[0].payout).toBe(200)
    expect(s.bets[1].status).toBe(BetStatus.LOST)
  })

  it('queues bets placed mid-flight for the next round and supports cancel', async () => {
    const { engine, advance } = setup(5, 5)
    await advance(8000 + 500)
    expect(engine.getSnapshot().phase).toBe(GamePhase.FLYING)
    const before = engine.getSnapshot().balance
    engine.placeBet(0, 100)
    expect(engine.getSnapshot().bets[0].status).toBe(BetStatus.QUEUED)
    expect(engine.cashOut(0)).toBe(false)
    engine.placeBet(1, 50)
    engine.cancelBet(1)
    expect(engine.getSnapshot().balance).toBe(before - 100)
    await advance(elapsedForMultiplier(5) + 2800 + 1200)
    expect(engine.getSnapshot().phase).toBe(GamePhase.WAITING)
    expect(engine.getSnapshot().bets[0].status).toBe(BetStatus.PENDING)
  })

  it('rejects invalid stakes', () => {
    const { engine } = setup(2)
    expect(engine.placeBet(0, 1)).toBe(false)
    expect(engine.placeBet(0, 10_000_000)).toBe(false)
    expect(engine.placeBet(0, engine.getSnapshot().balance + 10)).toBe(false)
  })

  it('handles an instant 1.00x crash', async () => {
    const { engine, advance } = setup(1)
    engine.placeBet(0, 100)
    await advance(8100)
    expect(engine.getSnapshot().phase).toBe(GamePhase.CRASHED)
    expect(engine.getSnapshot().bets[0].status).toBe(BetStatus.LOST)
  })
})
