import { useEffect, useRef, useState } from 'react'
import { useGameEngine } from '../hooks/useGameEngine'
import { formatMoney } from '../utils/format'
import { settingsStore } from '../store/gameStore'

interface Win {
  id: number
  slot: number
  multiplier: number
  payout: number
  auto: boolean
  currency: string
}

const SHOW_MS = 2600
const COUNT_MS = 700

/** Count the payout up from zero, written straight to the DOM (no re-renders). */
function CountUp({ value, currency }: { value: number; currency: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (settingsStore.get().reducedMotion) {
      el.textContent = `+${formatMoney(value, currency)}`
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS)
      const eased = 1 - (1 - t) ** 3
      el.textContent = `+${formatMoney(value * eased, currency)}`
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, currency])
  return <span ref={ref} className="cashout-win__amount">+{formatMoney(0, currency)}</span>
}

/**
 * Win card that pops up in the middle of the stage whenever a bet is cashed
 * out: "CASHED OUT", the multiplier, and the payout counting up, with a gold
 * shine sweeping across. Two quick cash-outs stack.
 */
export function CashOutCelebration() {
  const engine = useGameEngine()
  const [wins, setWins] = useState<Win[]>([])
  const nextId = useRef(1)

  useEffect(() => {
    const timers = new Set<number>()
    const unsub = engine.on((e) => {
      if (e.type !== 'cashOut') return
      const win: Win = {
        id: nextId.current++,
        slot: e.slot,
        multiplier: e.multiplier,
        payout: e.payout,
        auto: e.auto,
        currency: engine.getSnapshot().currency,
      }
      setWins((ws) => [...ws.slice(-1), win])
      const t = window.setTimeout(() => {
        timers.delete(t)
        setWins((ws) => ws.filter((w) => w.id !== win.id))
      }, SHOW_MS)
      timers.add(t)
    })
    return () => {
      unsub()
      timers.forEach((t) => clearTimeout(t))
    }
  }, [engine])

  if (wins.length === 0) return null
  return (
    <div className="cashout-wins" aria-live="polite">
      {wins.map((w) => (
        <div key={w.id} className={`cashout-win cashout-win--slot${w.slot + 1}`} style={{ ['--show' as string]: `${SHOW_MS}ms` }}>
          <span className="cashout-win__rays" aria-hidden />
          <span className="cashout-win__label">
            {w.auto ? 'Auto cash-out' : 'Cashed out'} · Bet {w.slot + 1}
          </span>
          <span className="cashout-win__multiplier">{w.multiplier.toFixed(2)}x</span>
          <CountUp value={w.payout} currency={w.currency} />
          <span className="cashout-win__shine" aria-hidden />
        </div>
      ))}
    </div>
  )
}
