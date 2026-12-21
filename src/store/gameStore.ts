import { useSyncExternalStore } from 'react'
import { THEMES, type ThemeId } from '../game/assets'

/** Minimal external store: React components subscribe to slices with selectors. */
export interface Store<T> {
  get(): T
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void
  subscribe(listener: () => void): () => void
}

export function createStore<T extends object>(initial: T, persistKey?: string, persistFields?: (keyof T)[]): Store<T> {
  let state = initial
  if (persistKey) {
    try {
      const raw = localStorage.getItem(persistKey)
      if (raw) state = { ...state, ...(JSON.parse(raw) as Partial<T>) }
    } catch {
      /* ignore corrupt or blocked storage */
    }
  }
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch
      state = { ...state, ...next }
      if (persistKey) {
        try {
          const data: Partial<T> = {}
          for (const k of persistFields ?? (Object.keys(state) as (keyof T)[])) data[k] = state[k]
          localStorage.setItem(persistKey, JSON.stringify(data))
        } catch {
          /* ignore */
        }
      }
      for (const l of listeners) l()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export function useStore<T, S>(store: Store<T>, selector: (s: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()), () => selector(store.get()))
}

// ------------------------------------------------------------------ settings

export interface SettingsState {
  theme: ThemeId
  soundOn: boolean
  ambienceOn: boolean
  volume: number
  reducedMotion: boolean
  showFps: boolean
}

const prefersReducedMotion =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const settingsStore = createStore<SettingsState>(
  { theme: 'stadium', soundOn: false, ambienceOn: true, volume: 0.7, reducedMotion: prefersReducedMotion, showFps: false },
  'goalrush.settings.v1',
)
if (!THEMES.includes(settingsStore.get().theme)) settingsStore.set({ theme: 'stadium' })

// ------------------------------------------------------------------ transient UI

export interface Toast {
  id: number
  kind: 'win' | 'info' | 'error'
  title: string
  detail?: string
}

export interface UiState {
  historyOpen: boolean
  settingsOpen: boolean
  toasts: Toast[]
}

export const uiStore = createStore<UiState>({ historyOpen: false, settingsOpen: false, toasts: [] })

let toastId = 0
export function pushToast(toast: Omit<Toast, 'id'>, ttlMs = 2800): void {
  const id = ++toastId
  uiStore.set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }))
  setTimeout(() => uiStore.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ttlMs)
}
