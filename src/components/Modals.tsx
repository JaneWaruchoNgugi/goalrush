import { useEffect, useRef, useState, type ReactNode } from 'react'
import { verifyRound } from '../game/CrashController'
import type { RoundRecord } from '../game/GameState'
import { useEngineState, useGameEngine } from '../hooks/useGameEngine'
import { settingsStore, uiStore, useStore, pushToast } from '../store/gameStore'
import { formatMoney, multiplierTier } from '../utils/format'
import { CloseIcon } from './icons'
import { ThemeSelector } from './ThemeSelector'

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="modal__head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>
  )
}

function VerifyCell({ record }: { record: RoundRecord }) {
  const [state, setState] = useState<'idle' | 'ok' | 'bad'>('idle')
  return (
    <button
      type="button"
      className={`verify verify--${state}`}
      title={`Seed: ${record.seed}\nHash: ${record.hash}`}
      onClick={async () => {
        const res = await verifyRound(record.seed, record.roundId)
        setState(res.hash === record.hash && res.crashPoint === record.crashPoint ? 'ok' : 'bad')
      }}
    >
      {state === 'idle' ? 'Verify' : state === 'ok' ? 'Verified' : 'Mismatch'}
    </button>
  )
}

export function HistoryModal() {
  const open = useStore(uiStore, (s) => s.historyOpen)
  const history = useEngineState((s) => s.history)
  const currency = useEngineState((s) => s.currency)
  if (!open) return null
  const close = () => uiStore.set({ historyOpen: false })
  const played = history.flatMap((r) => r.bets)
  const staked = played.reduce((s, b) => s + b.stake, 0)
  const returned = played.reduce((s, b) => s + b.payout, 0)
  return (
    <Modal title="Game history" onClose={close}>
      <div className="stats">
        <div>
          <span>Rounds</span>
          <strong>{history.length}</strong>
        </div>
        <div>
          <span>Your bets</span>
          <strong>{played.length}</strong>
        </div>
        <div>
          <span>Net result</span>
          <strong className={returned - staked >= 0 ? 'pos' : 'neg'}>{formatMoney(returned - staked, currency)}</strong>
        </div>
      </div>
      {history.length === 0 ? (
        <p className="muted">No rounds finished yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Round</th>
                <th>Crash</th>
                <th>Your bets</th>
                <th>Time</th>
                <th>Fair</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.roundId}>
                  <td>#{r.roundId}</td>
                  <td>
                    <span className={`badge badge--${multiplierTier(r.crashPoint)}`}>{r.crashPoint.toFixed(2)}x</span>
                  </td>
                  <td>
                    {r.bets.length === 0 ? (
                      <span className="muted">-</span>
                    ) : (
                      r.bets.map((b) => (
                        <div key={b.slot} className={b.payout > 0 ? 'pos' : 'neg'}>
                          Bet {b.slot + 1}: {formatMoney(b.stake, currency)} →{' '}
                          {b.cashOutMultiplier ? `${formatMoney(b.payout, currency)} @ ${b.cashOutMultiplier.toFixed(2)}x` : 'lost'}
                        </div>
                      ))
                    )}
                  </td>
                  <td className="muted">{new Date(r.endedAt).toLocaleTimeString()}</td>
                  <td>
                    <VerifyCell record={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="fine-print">
        Each round's hash is shown before kick-off. After the crash the seed is revealed; "Verify" recomputes the hash and the crash point from it.
      </p>
    </Modal>
  )
}

export function SettingsModal() {
  const open = useStore(uiStore, (s) => s.settingsOpen)
  const settings = useStore(settingsStore, (s) => s)
  const engine = useGameEngine()
  const [confirmReset, setConfirmReset] = useState(false)
  if (!open) return null
  const close = () => {
    setConfirmReset(false)
    uiStore.set({ settingsOpen: false })
  }
  return (
    <Modal title="Settings" onClose={close}>
      <div className="settings">
        <section>
          <h3>Sound</h3>
          <label className="switch">
            <input type="checkbox" checked={settings.soundOn} onChange={(e) => settingsStore.set({ soundOn: e.target.checked })} />
            <span className="switch__track" />
            <span className="switch__text">Sound effects</span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={settings.ambienceOn} onChange={(e) => settingsStore.set({ ambienceOn: e.target.checked })} />
            <span className="switch__track" />
            <span className="switch__text">Background ambience</span>
          </label>
          <label className="slider">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.volume * 100)}
              onChange={(e) => settingsStore.set({ volume: Number(e.target.value) / 100, soundOn: true })}
            />
            <output>{Math.round(settings.volume * 100)}%</output>
          </label>
        </section>
        <section>
          <h3>World</h3>
          <ThemeSelector />
        </section>
        <section>
          <h3>Display</h3>
          <label className="switch">
            <input type="checkbox" checked={settings.reducedMotion} onChange={(e) => settingsStore.set({ reducedMotion: e.target.checked })} />
            <span className="switch__track" />
            <span className="switch__text">Reduce motion (no screen shake)</span>
          </label>
          <label className="switch">
            <input type="checkbox" checked={settings.showFps} onChange={(e) => settingsStore.set({ showFps: e.target.checked })} />
            <span className="switch__track" />
            <span className="switch__text">Show FPS counter</span>
          </label>
        </section>
        <section>
          <h3>Demo account</h3>
          <p className="muted">GoalRush runs on virtual credits in this prototype. Resetting restores the starting balance and clears your history.</p>
          {confirmReset ? (
            <div className="row">
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  engine.resetAccount()
                  setConfirmReset(false)
                  pushToast({ kind: 'info', title: 'Demo account reset' })
                }}
              >
                Reset balance and history
              </button>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>
                Keep my account
              </button>
            </div>
          ) : (
            <button type="button" className="btn" onClick={() => setConfirmReset(true)}>
              Reset demo account…
            </button>
          )}
        </section>
      </div>
    </Modal>
  )
}

export function Toasts() {
  const toasts = useStore(uiStore, (s) => s.toasts)
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`}>
          <strong>{t.title}</strong>
          {t.detail && <span>{t.detail}</span>}
        </div>
      ))}
    </div>
  )
}
