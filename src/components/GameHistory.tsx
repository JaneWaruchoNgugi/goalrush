import { memo } from 'react'
import { useEngineState } from '../hooks/useGameEngine'
import { uiStore } from '../store/gameStore'
import { multiplierTier } from '../utils/format'
import { TrophyIcon } from './icons'

/** Horizontally scrolling list of recent crash multipliers, newest first. */
export const GameHistory = memo(function GameHistory() {
  const history = useEngineState((s) => s.history)
  return (
    <section className="history-bar" aria-label="Recent multipliers">
      <div className="history-bar__title">
        <TrophyIcon width={20} height={20} />
        <span>
          Recent<span className="history-bar__title-long"> Multipliers</span>:
        </span>
      </div>
      <ol className="history-bar__list">
        {history.length === 0 && <li className="history-bar__empty">Rounds you play will appear here</li>}
        {history.slice(0, 40).map((r) => (
          <li key={r.roundId}>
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
    </section>
  )
})
