import { useEffect, useState } from 'react'
import { GameCanvas } from './components/GameCanvas'
import { GameControls } from './components/GameControls'
import { GameHeader } from './components/GameHeader'
import { GameHistory } from './components/GameHistory'
import { BallIcon } from './components/icons'
import { HistoryModal, SettingsModal } from './components/Modals'
import { AudioManager } from './game/AudioManager'
import { ScriptedCrashSource } from './game/CrashController'
import { GameEngine } from './game/GameEngine'
import { GameContext, type GameServices } from './hooks/useGameEngine'
import { useGameAssets } from './hooks/useGameAssets'
import { pushToast, settingsStore } from './store/gameStore'
import { formatMoney } from './utils/format'

/**
 * One engine and one audio manager for the app's lifetime. To go online,
 * swap GameEngine for a WebSocket client that implements GameEngineApi.
 */
function createServices(): GameServices {
  // Dev-only QA hook: ?crash=1.5,8,30 plays those crash points in order.
  const scripted = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('crash') : null
  const crashSource = scripted ? new ScriptedCrashSource(scripted.split(',').map(Number).filter((n) => n >= 1)) : undefined
  const engine = new GameEngine({ currency: 'KES', crashSource })
  const audio = new AudioManager()
  audio.attach(engine)
  return { engine, audio }
}

function LoadingScreen({ progress, error }: { progress: number; error: string | null }) {
  return (
    <div className="loading">
      <BallIcon className="loading__ball" />
      <div className="loading__title">
        GOAL<em>RUSH</em>
      </div>
      {error ? (
        <div className="loading__error" role="alert">
          {error}
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="loading__bar" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
    </div>
  )
}

export default function App() {
  const [services] = useState(createServices)
  const { assets, progress, error } = useGameAssets()
  const { engine, audio } = services

  useEffect(() => {
    engine.start()
  }, [engine])

  // settings -> audio
  useEffect(() => {
    const apply = () => {
      const s = settingsStore.get()
      audio.setVolume(s.volume)
      audio.setAmbienceEnabled(s.ambienceOn)
      audio.setTheme(s.theme)
      audio.setEnabled(s.soundOn && audioUnlocked)
    }
    let audioUnlocked = false
    // browsers only allow audio after a user gesture
    const unlock = () => {
      audioUnlocked = true
      if (settingsStore.get().soundOn) audio.unlock()
      apply()
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    apply()
    const unsub = settingsStore.subscribe(apply)
    return () => {
      unsub()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [audio])

  // engine events -> toasts
  useEffect(() => {
    return engine.on((e) => {
      const currency = engine.getSnapshot().currency
      if (e.type === 'cashOut') {
        pushToast({
          kind: 'win',
          title: `+${formatMoney(e.payout, currency)}`,
          detail: `Bet ${e.slot + 1} ${e.auto ? 'auto ' : ''}cashed out at ${e.multiplier.toFixed(2)}x`,
        })
      } else if (e.type === 'error' && e.slot === undefined) {
        pushToast({ kind: 'error', title: e.message })
      }
    })
  }, [engine])

  if (!assets) return <LoadingScreen progress={progress} error={error} />

  return (
    <GameContext.Provider value={services}>
      <div className="app">
        <GameHeader />
        <main className="layout">
          <GameCanvas assets={assets} />
          <GameControls />
          <div className="footer-row">
            <GameHistory />
            <div className="tagline">
              <span className="tagline__star" aria-hidden>
                ★
              </span>
              Play Smart. Win Big!
            </div>
          </div>
        </main>
        <p className="disclaimer">Demo game with virtual credits. No real money is involved.</p>
        <HistoryModal />
        <SettingsModal />
      </div>
    </GameContext.Provider>
  )
}
