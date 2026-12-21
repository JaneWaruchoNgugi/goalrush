import { memo } from 'react'
import { useEngineState, useGameEngine } from '../hooks/useGameEngine'
import { LIMITS } from '../game/GameState'
import { settingsStore, uiStore, useStore, pushToast } from '../store/gameStore'
import { formatMoney } from '../utils/format'
import { BallIcon, CoinIcon, HistoryIcon, MusicIcon, PlusIcon, SettingsIcon, SoundOffIcon, SoundOnIcon } from './icons'
import { ThemeSelector } from './ThemeSelector'

function Logo() {
  return (
    <div className="logo" aria-label="GoalRush Football Crash">
      <BallIcon className="logo__ball" />
      <div className="logo__text">
        <span className="logo__word">
          GOAL<em>RUSH</em>
        </span>
        <span className="logo__tag">Football Crash</span>
      </div>
    </div>
  )
}

const Balance = memo(function Balance() {
  const engine = useGameEngine()
  const balance = useEngineState((s) => s.balance)
  const currency = useEngineState((s) => s.currency)
  return (
    <div className="balance" title="Demo balance (virtual credits)">
      <CoinIcon />
      <div className="balance__value">
        <span className="balance__label">Demo balance</span>
        <span className="balance__amount">{formatMoney(balance, currency)}</span>
      </div>
      <button
        type="button"
        className="icon-btn icon-btn--green balance__add"
        aria-label={`Add ${LIMITS.topUpAmount} demo credits`}
        title={`Add ${LIMITS.topUpAmount} demo credits`}
        onClick={() => {
          engine.topUp(LIMITS.topUpAmount)
          pushToast({ kind: 'info', title: `+${formatMoney(LIMITS.topUpAmount, currency)}`, detail: 'Demo credits added' })
        }}
      >
        <PlusIcon width={18} height={18} />
      </button>
    </div>
  )
})

export function GameHeader() {
  const soundOn = useStore(settingsStore, (s) => s.soundOn)
  const ambienceOn = useStore(settingsStore, (s) => s.ambienceOn)
  return (
    <header className="game-header">
      <Logo />
      <Balance />
      <nav className="game-header__actions" aria-label="Game options">
        <button
          type="button"
          className={`icon-btn${soundOn ? ' is-on' : ''}`}
          aria-pressed={soundOn}
          aria-label={soundOn ? 'Mute sound' : 'Turn sound on'}
          title={soundOn ? 'Mute sound' : 'Turn sound on'}
          onClick={() => settingsStore.set({ soundOn: !soundOn })}
        >
          {soundOn ? <SoundOnIcon /> : <SoundOffIcon />}
        </button>
        <button
          type="button"
          className={`icon-btn${ambienceOn && soundOn ? ' is-on' : ''}`}
          aria-pressed={ambienceOn}
          aria-label={ambienceOn ? 'Turn ambience off' : 'Turn ambience on'}
          title={ambienceOn ? 'Ambience on' : 'Ambience off'}
          onClick={() => settingsStore.set(ambienceOn ? { ambienceOn: false } : { ambienceOn: true, soundOn: true })}
        >
          <MusicIcon />
        </button>
        <button type="button" className="icon-btn" aria-label="Settings" title="Settings" onClick={() => uiStore.set({ settingsOpen: true })}>
          <SettingsIcon />
        </button>
        <button type="button" className="pill-btn" onClick={() => uiStore.set({ historyOpen: true })}>
          <HistoryIcon />
          <span>History</span>
        </button>
      </nav>
      <div className="game-header__themes">
        <ThemeSelector />
      </div>
    </header>
  )
}
