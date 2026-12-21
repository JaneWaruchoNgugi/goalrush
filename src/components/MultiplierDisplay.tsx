import { useRef } from 'react'
import { GamePhase } from '../game/GameState'
import { floor2 } from '../game/MultiplierEngine'
import { useEngineState, useFrame, useGameEngine } from '../hooks/useGameEngine'

/**
 * Big multiplier in the middle of the stage. The number is written straight
 * to the DOM every frame through a ref, so React does not re-render at 60 FPS.
 */
export function MultiplierDisplay() {
  const engine = useGameEngine()
  const phase = useEngineState((s) => s.phase)
  const crashPoint = useEngineState((s) => s.crashPoint)
  const valueRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const countRef = useRef<HTMLSpanElement>(null)
  const lastCount = useRef('')
  const lastTier = useRef('')

  const flying = phase === GamePhase.FLYING || phase === GamePhase.CASHED_OUT
  const crashed = phase === GamePhase.CRASHED || phase === GamePhase.ROUND_COMPLETE
  const waiting = phase === GamePhase.WAITING
  const countdown = phase === GamePhase.COUNTDOWN

  useFrame((now) => {
    const s = engine.getSnapshot()
    if (flying && valueRef.current) {
      const m = engine.getMultiplier(now)
      valueRef.current.textContent = `${floor2(m).toFixed(2)}x`
      const tier = m >= 10 ? 'epic' : m >= 5 ? 'high' : m >= 2 ? 'mid' : 'low'
      if (tier !== lastTier.current) {
        lastTier.current = tier
        valueRef.current.parentElement?.setAttribute('data-tier', tier)
      }
    }
    if ((waiting || countdown) && s.phaseEndsAt !== null) {
      const total = waiting ? 5000 : 3000
      const left = Math.max(0, s.phaseEndsAt - now)
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, left / total)})`
      if (countRef.current) {
        const label = waiting ? `${(left / 1000).toFixed(1)}s` : `${Math.max(1, Math.ceil(left / 1000))}`
        if (label !== lastCount.current) {
          lastCount.current = label
          countRef.current.textContent = label
          if (countdown) {
            // restart the pop animation for each new second
            countRef.current.classList.remove('pop')
            void countRef.current.offsetWidth
            countRef.current.classList.add('pop')
          }
        }
      }
    }
  }, flying || waiting || countdown)

  if (waiting || countdown) {
    return (
      <div className={`multiplier multiplier--waiting${countdown ? ' is-countdown' : ''}`} aria-live="polite">
        <span className="multiplier__eyebrow">{countdown ? 'Kick-off in' : 'Place your bets'}</span>
        <span ref={countRef} className={countdown ? 'multiplier__count' : 'multiplier__timer'}>
          {countdown ? '3' : '5.0s'}
        </span>
        <div className="multiplier__bar">
          <div ref={barRef} />
        </div>
      </div>
    )
  }

  return (
    <div className={`multiplier${crashed ? ' is-crashed' : ''}${phase === GamePhase.CASHED_OUT ? ' is-cashed' : ''}`} data-tier="low">
      <span ref={valueRef} className="multiplier__value">
        {crashed ? `${(crashPoint ?? 1).toFixed(2)}x` : '1.00x'}
      </span>
    </div>
  )
}
