import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import type { AudioManager } from '../game/AudioManager'
import type { EngineSnapshot, GameEngineApi } from '../game/GameState'

export interface GameServices {
  engine: GameEngineApi
  audio: AudioManager
}

export const GameContext = createContext<GameServices | null>(null)

export function useGameServices(): GameServices {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGameServices must be used inside <GameContext.Provider>')
  return ctx
}

export function useGameEngine(): GameEngineApi {
  return useGameServices().engine
}

/**
 * Subscribe to a slice of the engine snapshot. Components re-render only when
 * the selected value changes (snapshots are immutable, so slices stay stable).
 */
export function useEngineState<T>(selector: (s: EngineSnapshot) => T): T {
  const engine = useGameEngine()
  return useSyncExternalStore(
    engine.subscribe,
    () => selector(engine.getSnapshot()),
    () => selector(engine.getSnapshot()),
  )
}

// ------------------------------------------------------------------ shared frame ticker

type FrameFn = (now: number) => void
const frameSubscribers = new Set<FrameFn>()
let frameId: number | null = null

function tick(now: number) {
  for (const fn of frameSubscribers) fn(now)
  frameId = frameSubscribers.size ? requestAnimationFrame(tick) : null
}

/**
 * Run `fn` every animation frame from one shared requestAnimationFrame loop.
 * Use it to write per-frame values (multiplier, live payout) straight to the
 * DOM through refs, without re-rendering React components.
 */
export function useFrame(fn: FrameFn, active = true): void {
  const ref = useRef(fn)
  useEffect(() => {
    ref.current = fn
  })
  useEffect(() => {
    if (!active) return
    const sub: FrameFn = (now) => ref.current(now)
    frameSubscribers.add(sub)
    if (frameId === null) frameId = requestAnimationFrame(tick)
    return () => {
      frameSubscribers.delete(sub)
    }
  }, [active])
}
