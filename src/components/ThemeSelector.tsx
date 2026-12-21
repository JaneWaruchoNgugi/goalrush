import thumbStadium from '../assets/backgrounds/thumb-stadium.webp'
import thumbSky from '../assets/backgrounds/thumb-sky.webp'
import thumbSpace from '../assets/backgrounds/thumb-space.webp'
import type { ThemeId } from '../game/assets'
import { settingsStore, useStore } from '../store/gameStore'

const OPTIONS: { id: ThemeId; label: string; thumb: string }[] = [
  { id: 'stadium', label: 'Stadium', thumb: thumbStadium },
  { id: 'sky', label: 'Blue Sky', thumb: thumbSky },
  { id: 'space', label: 'Space', thumb: thumbSpace },
]

/** Switching worlds is purely visual: it never touches the running round. */
export function ThemeSelector({ compact = false }: { compact?: boolean }) {
  const theme = useStore(settingsStore, (s) => s.theme)
  return (
    <div className={`theme-selector${compact ? ' is-compact' : ''}`} role="radiogroup" aria-label="Game world">
      {!compact && <span className="theme-selector__label">World</span>}
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={theme === o.id}
          className={`theme-selector__option${theme === o.id ? ' is-active' : ''}`}
          onClick={() => settingsStore.set({ theme: o.id })}
          title={o.label}
        >
          <img src={o.thumb} alt="" width={56} height={36} />
          <span className="sr-only">{o.label}</span>
        </button>
      ))}
    </div>
  )
}
