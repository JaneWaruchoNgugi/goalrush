import { useEffect, useRef } from 'react'
import { floor2 } from '../game/MultiplierEngine'
import { formatMoney } from '../utils/format'
import type { GameAssets } from '../game/assets'
import { GameRenderer } from '../game/GameRenderer'
import { GamePhase } from '../game/GameState'
import { useEngineState, useFrame, useGameEngine } from '../hooks/useGameEngine'
import { settingsStore } from '../store/gameStore'
import { Toasts } from './Modals'
import { MultiplierDisplay } from './MultiplierDisplay'
import { ThemeSelector } from './ThemeSelector'
import { CashOutCelebration } from './CashOutCelebration'

const PHASE_LABEL: Record<GamePhase, string> = {
  WAITING: 'Betting open',
  COUNTDOWN: 'Kick-off',
  FLYING: 'In flight',
  CASHED_OUT: 'In flight',
  CRASHED: 'Exploded',
  ROUND_COMPLETE: 'Round over',
}

function RoundStatus() {
  const phase = useEngineState((s) => s.phase)
  const roundId = useEngineState((s) => s.roundId)
  const hash = useEngineState((s) => s.roundHash)
  return (
    <div className="round-status">
      <div className={`round-status__pill phase-${phase.toLowerCase()}`}>
        <span className="dot" />
        <span>Round #{roundId}</span>
        <span className="round-status__phase">{PHASE_LABEL[phase]}</span>
      </div>
      {hash && (
        <div className="round-status__hash" title={`Round hash (SHA-256 of the seed): ${hash}`}>
          Hash {hash.slice(0, 10)}…
        </div>
      )}
    </div>
  )
}

function CrashNotification() {
  const phase = useEngineState((s) => s.phase)
  const crashPoint = useEngineState((s) => s.crashPoint)
  const bets = useEngineState((s) => s.bets)
  const roundId = useEngineState((s) => s.roundId)
  if (phase !== GamePhase.CRASHED && phase !== GamePhase.ROUND_COMPLETE) return null
  const mine = bets.filter((b) => b.roundId === roundId)
  const won = mine.some((b) => b.status === 'CASHED_OUT')
  const lost = mine.some((b) => b.status === 'LOST')
  return (
    <div className={`crash-banner${phase === GamePhase.ROUND_COMPLETE ? ' is-leaving' : ''}`} role="status">
      <span className="crash-banner__title">Ball exploded!</span>
      <span className="crash-banner__value">Crashed @ {(crashPoint ?? 1).toFixed(2)}x</span>
      {(won || lost) && <span className={`crash-banner__you ${won ? 'is-win' : 'is-loss'}`}>{won ? 'You cashed out in time' : 'Your bet went up in flames'}</span>}
    </div>
  )
}

/** Big cash-out button on the stage: cashes out every bet still in play. */
function StageCashOut() {
  const engine = useGameEngine()
  const bets = useEngineState((s) => s.bets)
  const currency = useEngineState((s) => s.currency)
  const amountRef = useRef<HTMLSpanElement>(null)
  const active = bets.filter((b) => b.status === 'ACTIVE')
  const stake = active.reduce((sum, b) => sum + b.stake, 0)
  useFrame((now) => {
    if (amountRef.current) amountRef.current.textContent = formatMoney(floor2(stake * floor2(engine.getMultiplier(now))), currency)
  }, active.length > 0)
  if (active.length === 0) return null
  return (
    <button type="button" className="stage-cashout" onClick={() => active.forEach((b) => engine.cashOut(b.id))}>
      <span className="stage-cashout__label">Cash out{active.length > 1 ? ' all' : ''}</span>
      <span ref={amountRef} className="stage-cashout__amount">
        {formatMoney(stake, currency)}
      </span>
      <span className="stage-cashout__chevron" aria-hidden>
        »
      </span>
    </button>
  )
}

/** The animated stage: canvas renderer plus lightweight DOM overlays. */
export function GameCanvas({ assets }: { assets: GameAssets }) {
  const engine = useGameEngine()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const wrap = wrapRef.current!
    const s = settingsStore.get()
    const renderer = new GameRenderer(canvas, engine, assets, { reducedMotion: s.reducedMotion, showFps: s.showFps })
    renderer.setTheme(s.theme)
    const measure = () => {
      const rect = wrap.getBoundingClientRect()
      renderer.resize(rect.width, rect.height, window.devicePixelRatio)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(wrap)
    window.addEventListener('resize', measure) // catches DPR changes (zoom, moving screens)
    renderer.start()
    const unsub = settingsStore.subscribe(() => {
      const st = settingsStore.get()
      renderer.setTheme(st.theme)
      renderer.setOptions({ reducedMotion: st.reducedMotion, showFps: st.showFps })
    })
    return () => {
      unsub()
      ro.disconnect()
      window.removeEventListener('resize', measure)
      renderer.dispose()
    }
  }, [engine, assets])

  return (
    <section className="stage" aria-label="Game area">
      <div ref={wrapRef} className="stage__canvas-wrap">
        <canvas ref={canvasRef} className="stage__canvas" aria-hidden="true" />
      </div>
      <div className="stage__overlay">
        <RoundStatus />
        <div className="stage__themes-mobile">
          <ThemeSelector compact />
        </div>
        <MultiplierDisplay />
        <CrashNotification />
        <CashOutCelebration />
        <StageCashOut />
        <Toasts />
      </div>
    </section>
  )
}
