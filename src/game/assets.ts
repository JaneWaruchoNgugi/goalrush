import footballSheet from '../assets/football/football-sheet.webp'
import ball from '../assets/football/ball.webp'
import flames from '../assets/football/flames.webp'
import stadium from '../assets/backgrounds/stadium.webp'
import sky from '../assets/backgrounds/sky.webp'
import space from '../assets/backgrounds/space.webp'
import nebula from '../assets/backgrounds/nebula.webp'
import galaxy from '../assets/backgrounds/galaxy.webp'
import cloudA from '../assets/backgrounds/cloud-a.webp'
import cloudB from '../assets/backgrounds/cloud-b.webp'
import cloudC from '../assets/backgrounds/cloud-c.webp'
import cloudD from '../assets/backgrounds/cloud-d.webp'
import crowdA from '../assets/backgrounds/crowd-a.webp'
import crowdB from '../assets/backgrounds/crowd-b.webp'
import planetJupiter from '../assets/backgrounds/planet-jupiter.webp'
import planetMars from '../assets/backgrounds/planet-mars.webp'
import planetEarth from '../assets/backgrounds/planet-earth.webp'
import planetMoon from '../assets/backgrounds/planet-moon.webp'

export const ASSET_URLS = {
  footballSheet,
  ball,
  flames,
  stadium,
  sky,
  space,
  nebula,
  galaxy,
  cloudA,
  cloudB,
  cloudC,
  cloudD,
  crowdA,
  crowdB,
  planetJupiter,
  planetMars,
  planetEarth,
  planetMoon,
} as const

export type AssetKey = keyof typeof ASSET_URLS
export type GameAssets = Record<AssetKey, HTMLImageElement>

/**
 * Football sprite sheet layout (design-assets/football-crash-sheet.png):
 * a 4x4 grid of 384x256 frames. Frames 0-4 are the flaming ball in flight,
 * 5-7 the ball cracking apart, 8-15 the fire/smoke explosion fading out.
 * Anchors were measured from the artwork (ball centre for 0-7, explosion
 * core for 8-15) so every frame lines up on the ball's real position.
 */
export const FOOTBALL_SHEET = {
  frameWidth: 384,
  frameHeight: 256,
  columns: 4,
  count: 16,
  /** Radius of the ball in sheet pixels; used to scale sprites to the in-game ball size. */
  ballRadius: 66,
  flyFrames: [0, 1, 2, 3, 4],
  crashFrames: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  anchors: [
    [311, 106],
    [314, 102],
    [309, 106],
    [304, 102],
    [307, 104],
    [292, 104],
    [292, 106],
    [262, 112],
    [196, 124],
    [200, 128],
    [198, 128],
    [196, 127],
    [193, 122],
    [200, 121],
    [204, 120],
    [204, 122],
  ] as ReadonlyArray<readonly [number, number]>,
} as const

/**
 * flames.webp: flight frames 0-4 side by side with the ball removed (only the
 * fire that overlaps its back edge is kept), drawn over the spinning ball.
 */
export const FLAMES_SHEET = {
  frameWidth: 384,
  frameHeight: 256,
  columns: 5,
  count: 5,
  anchors: FOOTBALL_SHEET.anchors.slice(0, 5),
} as const

export const THEMES = ['stadium', 'sky', 'space'] as const
export type ThemeId = (typeof THEMES)[number]
