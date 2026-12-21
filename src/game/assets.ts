import footballSheet from '../assets/football/football-sheet.webp'
import flameSheet from '../assets/football/flame-sheet.webp'
import ballSpin from '../assets/football/ball-spin.webp'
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
  flameSheet,
  ballSpin,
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

/**
 * Looping flame sheet (scripts/build_flame_sheet.py): 4 x 4 frames of 512 x 224,
 * flame streaming left, ball centre at (400, 112) with radius 48 in every frame.
 */
export const FLAME_SHEET = {
  frameW: 512,
  frameH: 224,
  cols: 4,
  frames: 16,
  fps: 24,
  headX: 400,
  headY: 112,
  ballRadius: 48,
} as const

/**
 * The football turning a full 360 degrees in 3D (scripts/build_ball_spin.py):
 * 6 x 6 frames of 128 px, ball radius 61 px, surface colour only (the renderer
 * lights it).
 */
export const BALL_SPIN = {
  size: 128,
  radius: 61,
  cols: 6,
  frames: 36,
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
  crashFrames: [7, 8, 9, 10, 11, 12, 13, 14, 15],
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

/** The legs of the journey, used to pick the ambience. */
export type WorldId = 'stadium' | 'sky' | 'space'
