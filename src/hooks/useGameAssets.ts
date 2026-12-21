import { useEffect, useState } from 'react'
import { ASSET_URLS, type AssetKey, type GameAssets } from '../game/assets'

export interface AssetLoadState {
  assets: GameAssets | null
  progress: number
  error: string | null
}

let cache: Promise<GameAssets> | null = null
const progressListeners = new Set<(p: number) => void>()
let loadedCount = 0

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      // decode up-front so the first draw never stalls the frame
      const done = () => resolve(img)
      if (typeof img.decode === 'function') img.decode().then(done, done)
      else done()
    }
    img.onerror = () => reject(new Error(`Failed to load ${url}`))
    img.src = url
  })
}

/** Load every image once for the whole app (subsequent calls reuse the same promise). */
export function preloadGameAssets(): Promise<GameAssets> {
  if (!cache) {
    const entries = Object.entries(ASSET_URLS) as [AssetKey, string][]
    const total = entries.length
    cache = Promise.all(
      entries.map(([key, url]) =>
        loadImage(url).then((img) => {
          loadedCount++
          for (const l of progressListeners) l(loadedCount / total)
          return [key, img] as const
        }),
      ),
    ).then((pairs) => Object.fromEntries(pairs) as GameAssets)
    cache.catch(() => {
      cache = null
      loadedCount = 0
    })
  }
  return cache
}

export function useGameAssets(): AssetLoadState {
  const [state, setState] = useState<AssetLoadState>({ assets: null, progress: 0, error: null })
  useEffect(() => {
    let alive = true
    const onProgress = (p: number) => alive && setState((s) => ({ ...s, progress: p }))
    progressListeners.add(onProgress)
    preloadGameAssets().then(
      (assets) => alive && setState({ assets, progress: 1, error: null }),
      (err: unknown) => alive && setState((s) => ({ ...s, error: err instanceof Error ? err.message : String(err) })),
    )
    return () => {
      alive = false
      progressListeners.delete(onProgress)
    }
  }, [])
  return state
}
