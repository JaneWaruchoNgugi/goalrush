import { makeGlowSprite } from '../ParticleSystem'

export interface BackgroundFrame {
  /** Seconds since the renderer started; drives ambient animation only. */
  time: number
  dt: number
  /** Camera altitude: 0 at rest, grows with ln(multiplier) and eases back between rounds. */
  depth: number
  width: number
  height: number
}

export interface WorldBackground {
  resize(width: number, height: number, dpr: number): void
  draw(ctx: CanvasRenderingContext2D, frame: BackgroundFrame): void
}

export function wrap(v: number, min: number, max: number): number {
  const range = max - min
  return ((((v - min) % range) + range) % range) + min
}

/** Seeded PRNG so layouts are stable across resizes. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

export function createLayer(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width))
  c.height = Math.max(1, Math.round(height))
  return [c, c.getContext('2d')!]
}

/** Draw an image covering the rect (like CSS background-size: cover), with optional zoom and offset. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  w: number,
  h: number,
  zoom = 1,
  offsetX = 0,
  offsetY = 0,
  anchorY = 0.5,
): void {
  const scale = Math.max(w / img.width, h / img.height) * zoom
  const dw = img.width * scale
  const dh = img.height * scale
  const x = (w - dw) / 2 + offsetX
  const y = (h - dh) * anchorY + offsetY
  ctx.drawImage(img, x, y, dw, dh)
}

// ------------------------------------------------------------------ star field

interface Star {
  x: number
  y: number
  r: number
  phase: number
  speed: number
  layer: number
  tint: number
}

export class Starfield {
  private stars: Star[] = []
  private readonly glow: CanvasImageSource[]
  private readonly seed: number
  private readonly density: number

  constructor(seed: number, density = 1) {
    this.seed = seed
    this.density = density
    this.glow = [
      makeGlowSprite(32, 'rgba(255,255,255,1)', 'rgba(170,200,255,0.35)'),
      makeGlowSprite(32, 'rgba(255,240,220,1)', 'rgba(255,170,120,0.35)'),
      makeGlowSprite(32, 'rgba(230,220,255,1)', 'rgba(170,120,255,0.4)'),
    ]
  }

  resize(width: number, height: number): void {
    const r = rng(this.seed)
    const count = Math.round(((width * height) / 4200) * this.density)
    this.stars = Array.from({ length: Math.min(count, 600) }, () => {
      const layer = r() < 0.6 ? 0 : r() < 0.7 ? 1 : 2
      return {
        x: r(),
        y: r(),
        r: (0.5 + r() * (layer === 2 ? 1.8 : 1.1)) * (layer + 1) * 0.7,
        phase: r() * Math.PI * 2,
        speed: 0.6 + r() * 2.5,
        layer,
        tint: Math.floor(r() * 3),
      }
    })
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame, scrollX: number, scrollY: number, alpha = 1, maxY = 1): void {
    const { width: w, height: h, time } = f
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const s of this.stars) {
      const par = 0.25 + s.layer * 0.45
      const x = wrap(s.x * w - scrollX * par, -4, w + 4)
      const y = wrap(s.y * h + scrollY * par, -4, h + 4)
      if (y > h * maxY) continue
      const tw = 0.55 + 0.45 * Math.sin(time * s.speed + s.phase)
      ctx.globalAlpha = alpha * tw * (0.45 + s.layer * 0.25)
      const size = s.r * (s.layer === 2 ? 4 : 3)
      ctx.drawImage(this.glow[s.tint], x - size, y - size, size * 2, size * 2)
    }
    ctx.restore()
  }
}

// ------------------------------------------------------------------ clouds

export interface CloudSpec {
  img: HTMLImageElement
  x: number // 0..1 start
  y: number // 0..1 of height
  scale: number // multiple of canvas width
  speed: number // canvas widths per second
  parallax: number
  bob: number
  phase: number
  alpha: number
}

export class CloudField {
  readonly clouds: CloudSpec[]

  constructor(clouds: CloudSpec[]) {
    this.clouds = clouds
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame, depthScrollX: number, depthScrollY: number, tint = 1, verticalRange = 1.6): void {
    const { width: w, height: h, time } = f
    for (const c of this.clouds) {
      const cw = w * c.scale
      const ch = (cw / c.img.width) * c.img.height
      const x = wrap(c.x * w - time * c.speed * w - depthScrollX * c.parallax, -cw, w + cw * 0.2)
      const yBase = c.y * h + depthScrollY * c.parallax + Math.sin(time * 0.35 + c.phase) * c.bob * h
      const y = wrap(yBase, -ch - h * (verticalRange - 1) * 0.5, h + h * (verticalRange - 1) * 0.5)
      ctx.globalAlpha = c.alpha * tint
      ctx.drawImage(c.img, x, y, cw, ch)
    }
    ctx.globalAlpha = 1
  }
}

// ------------------------------------------------------------------ motes

/** Soft drifting particles (dust, pollen, cosmic dust). */
export class Motes {
  private readonly items: { x: number; y: number; r: number; vx: number; vy: number; phase: number }[]
  private readonly sprite: CanvasImageSource

  constructor(seed: number, count: number, inner: string, outer: string) {
    const r = rng(seed)
    this.sprite = makeGlowSprite(32, inner, outer)
    this.items = Array.from({ length: count }, () => ({
      x: r(),
      y: r(),
      r: 1 + r() * 3,
      vx: (r() - 0.5) * 0.02,
      vy: -0.005 - r() * 0.015,
      phase: r() * Math.PI * 2,
    }))
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame, scrollY: number, alpha: number): void {
    const { width: w, height: h, time } = f
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const m of this.items) {
      const x = wrap(m.x * w + time * m.vx * w + Math.sin(time * 0.6 + m.phase) * 12, -10, w + 10)
      const y = wrap(m.y * h + time * m.vy * h + scrollY, -10, h + 10)
      ctx.globalAlpha = alpha * (0.35 + 0.35 * Math.sin(time * 1.3 + m.phase))
      const s = m.r * 3
      ctx.drawImage(this.sprite, x - s, y - s, s * 2, s * 2)
    }
    ctx.restore()
  }
}
