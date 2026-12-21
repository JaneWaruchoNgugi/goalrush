import { memo } from 'react'
import { useEngineState } from '../hooks/useGameEngine'
import { uiStore } from '../store/gameStore'
import { multiplierTier } from '../utils/format'
import { HistoryIcon } from './icons'

/**
 * Previous odds across the top of the game screen: the crash multiplier of
 * each recent round, newest first, coloured by size. Tapping a badge (or the
 * history button) opens the full round history with verification.
 */
export const GameHistory = memo(function GameHistory() {
  const history = useEngineState((s) => s.history)
  return (
    <section className="odds-strip" aria-label="Previous odds">
      <ol className="odds-strip__list">
        {history.length === 0 && <li className="odds-strip__empty">Previous odds will appear here</li>}
        {history.slice(0, 30).map((r, i) => (
          <li key={r.roundId} className={i === 0 ? 'is-latest' : undefined}>
            <button
              type="button"
              className={`badge badge--${multiplierTier(r.crashPoint)}`}
              title={`Round #${r.roundId}: ${r.crashPoint.toFixed(2)}x`}
              onClick={() => uiStore.set({ historyOpen: true })}
            >
              {r.crashPoint.toFixed(2)}x
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className="odds-strip__more" aria-label="Open round history" title="Round history" onClick={() => uiStore.set({ historyOpen: true })}>
        <HistoryIcon width={16} height={16} />
      </button>
    </section>
  )
})
