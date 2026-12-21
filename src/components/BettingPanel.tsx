import { memo, useEffect, useRef, useState } from 'react'
import { BetStatus, GamePhase, LIMITS, type SlotId } from '../game/GameState'
import { floor2 } from '../game/MultiplierEngine'
import { useEngineState, useFrame, useGameEngine } from '../hooks/useGameEngine'
import { formatMoney } from '../utils/format'
import { MinusIcon, PlusIcon } from './icons'

/** Stake shortcuts, the same on both slips. */
const QUICK = [10, 20, 50, 100, 200, 300, 500]
const DEFAULT_STAKE: Record<SlotId, number> = { 0: 100, 1: 200 }

function step(value: number): number {
  if (value < 100) return 10
  if (value < 1000) return 50
  if (value < 10000) return 500
  return 1000
}

interface Props {
  slot: SlotId
  accent: 'green' | 'purple'
}

/** One of the two independent bet slips. */
export const BettingPanel = memo(function BettingPanel({ slot, accent }: Props) {
  const engine = useGameEngine()
  const bet = useEngineState((s) => s.bets[slot])
  const phase = useEngineState((s) => s.phase)
  const balance = useEngineState((s) => s.balance)
  const currency = useEngineState((s) => s.currency)

  const [stakeText, setStakeText] = useState(String(bet.stake || DEFAULT_STAKE[slot]))
  const [autoOn, setAutoOn] = useState(bet.autoCashOut !== null)
  const [autoText, setAutoText] = useState(bet.autoCashOut ? bet.autoCashOut.toFixed(2) : '2.00')
  const [error, setError] = useState<string | null>(null)
  const liveRef = useRef<HTMLSpanElement>(null)

  const stake = Number(stakeText)
  const autoValue = Number(autoText)
  const locked = bet.status === BetStatus.PENDING || bet.status === BetStatus.QUEUED || bet.status === BetStatus.ACTIVE
  const bettingOpen = phase === GamePhase.WAITING || phase === GamePhase.COUNTDOWN
  const active = bet.status === BetStatus.ACTIVE

  // keep the engine's auto cash-out in sync with the form
  useEffect(() => {
    engine.setAutoCashOut(slot, autoOn && Number.isFinite(autoValue) && autoValue >= LIMITS.minAutoCashOut ? autoValue : null)
  }, [engine, slot, autoOn, autoValue])

  useEffect(() => {
    return engine.on((e) => {
      if (e.type === 'error' && e.slot === slot) {
        setError(e.message)
      }
    })
  }, [engine, slot])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 3000)
    return () => clearTimeout(t)
  }, [error])

  // live cash-out value, written to the DOM every frame while the bet is in play
  useFrame((now) => {
    const m = engine.getMultiplier(now)
    const value = formatMoney(floor2(bet.stake * floor2(m)), currency)
    if (liveRef.current) liveRef.current.textContent = value
  }, active)

  const setStake = (v: number) => {
    const clamped = Math.min(LIMITS.maxStake, Math.max(LIMITS.minStake, Math.round(v)))
    setStakeText(String(clamped))
  }

  const stakeValid = Number.isFinite(stake) && stake >= LIMITS.minStake && stake <= LIMITS.maxStake
  const canAfford = stake <= balance

  const onPrimary = () => {
    setError(null)
    if (active) {
      engine.cashOut(slot)
    } else if (bet.status === BetStatus.PENDING || bet.status === BetStatus.QUEUED) {
      engine.cancelBet(slot)
    } else {
      if (!stakeValid) return setError(`Stake must be between ${LIMITS.minStake} and ${LIMITS.maxStake}.`)
      engine.placeBet(slot, stake)
    }
  }

  let primaryLabel: string
  let primaryKind: string
  let caption: string | null = null
  if (active) {
    primaryLabel = 'Cash out'
    primaryKind = 'cashout'
  } else if (bet.status === BetStatus.PENDING) {
    primaryLabel = 'Cancel bet'
    primaryKind = 'cancel'
    caption = 'Waiting for kick-off'
  } else if (bet.status === BetStatus.QUEUED) {
    primaryLabel = 'Cancel bet'
    primaryKind = 'cancel'
    caption = 'Placed for the next round'
  } else {
    primaryLabel = bettingOpen ? 'Bet' : 'Bet next round'
    primaryKind = 'bet'
  }


  return (
    <section className={`bet-panel bet-panel--${accent} status-${bet.status.toLowerCase()}`} aria-label={`Bet ${slot + 1}`}>
      <div className="bet-panel__body">
        <div className="bet-panel__stake">
          <label className="field-label" htmlFor={`stake-${slot}`}>
            Stake ({currency})
          </label>
          <div className="stepper">
            <button type="button" className="stepper__btn" aria-label="Decrease stake" disabled={locked} onClick={() => setStake((stakeValid ? stake : LIMITS.minStake) - step(stake))}>
              <MinusIcon width={18} height={18} />
            </button>
            <input
              id={`stake-${slot}`}
              className="stepper__input"
              inputMode="decimal"
              value={locked ? String(bet.stake) : stakeText}
              disabled={locked}
              onChange={(e) => setStakeText(e.target.value.replace(/[^\d.]/g, '').slice(0, 8))}
              onBlur={() => stakeText !== '' && setStake(Number(stakeText) || LIMITS.minStake)}
              aria-invalid={!stakeValid}
            />
            <button type="button" className="stepper__btn" aria-label="Increase stake" disabled={locked} onClick={() => setStake((stakeValid ? stake : 0) + step(stake))}>
              <PlusIcon width={18} height={18} />
            </button>
          </div>
          <div className="quick-stakes">
            {QUICK.map((q) => (
              <button key={q} type="button" className={`chip${!locked && stake === q ? ' is-active' : ''}`} disabled={locked} onClick={() => setStakeText(String(q))}>
                {q >= 1000 ? `${q / 1000}K` : q}
              </button>
            ))}
            <button type="button" className="chip chip--double" disabled={locked} onClick={() => setStake(stakeValid ? stake * 2 : LIMITS.minStake)} title="Double stake">
              x2
            </button>
          </div>
        </div>

        <div className="bet-panel__side">
          <div className={`auto${autoOn ? ' is-on' : ''}`}>
            <label className="switch">
              <input type="checkbox" checked={autoOn} onChange={(e) => setAutoOn(e.target.checked)} disabled={active} />
              <span className="switch__track" />
              <span className="switch__text">
                Auto<span className="switch__text-more"> cash-out</span>
              </span>
            </label>
            <div className="auto__input">
              <input
                aria-label="Auto cash-out multiplier"
                inputMode="decimal"
                value={autoText}
                disabled={!autoOn || active}
                onChange={(e) => setAutoText(e.target.value.replace(/[^\d.]/g, '').slice(0, 7))}
                onBlur={() => setAutoText(Math.max(LIMITS.minAutoCashOut, Number(autoText) || 2).toFixed(2))}
              />
              <span>x</span>
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        className={`bet-panel__action action--${primaryKind}`}
        onClick={onPrimary}
        disabled={primaryKind === 'bet' && (!stakeValid || !canAfford)}
      >
        <span className="action__label">{primaryLabel}</span>
        {primaryKind === 'cashout' ? (
          <span key="live" ref={liveRef} className="action__amount">
            {formatMoney(bet.stake, currency)}
          </span>
        ) : primaryKind === 'bet' ? (
          <span key="bet" className="action__amount">{canAfford ? formatMoney(stakeValid ? stake : 0, currency) : 'Not enough balance'}</span>
        ) : (
          <span key="caption" className="action__amount">{caption}</span>
        )}
      </button>
      <p className={`bet-panel__error${error ? ' is-visible' : ''}`} role="alert">
        {error ?? ' '}
      </p>
    </section>
  )
})
