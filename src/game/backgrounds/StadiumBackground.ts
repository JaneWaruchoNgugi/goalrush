import type { GameAssets } from '../assets'
import { makeGlowSprite } from '../ParticleSystem'
import { CloudField, Starfield, createLayer, rng, type BackgroundFrame, type WorldBackground } from './common'

/** Floodlight positions inside stadium.webp (541x346), measured from the artwork. */
const LIGHTS: ReadonlyArray<readonly [number, number, number]> = [
  // x, y, beam direction (radians from straight up)
  [30, 96, -0.55],
  [108, 136, -0.3],
  [428, 138, 0.3],
  [508, 93, 0.55],
]
const STANDS_TOP = 0.3
const STANDS_BOTTOM = 0.78

/**
 * World 1: night football stadium. Layers, back to front:
 * gradient sky + twinkling stars, drifting clouds, the stadium artwork,
 * floodlight glows and sweeping beams, camera flashes in the stands, and
 * two rows of moving supporter silhouettes in the foreground.
 */
export class StadiumBackground implements WorldBackground {
  private readonly a: GameAssets
  private readonly stars = new Starfield(11, 0.7)
  private readonly clouds: CloudField
  private readonly lightGlow = makeGlowSprite(128, 'rgba(255,255,255,1)', 'rgba(150,200,255,0.45)')
  private readonly flashGlow = makeGlowSprite(32, 'rgba(255,255,255,1)', 'rgba(255,255,255,0.3)')
  private beam: HTMLCanvasElement | null = null
  private stadiumLayer: HTMLCanvasElement | null = null
  private w = 0
  private h = 0
  private stadiumW = 0
  private stadiumH = 0
  private flashes: { x: number; y: number; life: number; size: number }[] = []
  private readonly rand = rng(77)

  constructor(assets: GameAssets) {
    this.a = assets
    const { cloudA, cloudB, cloudC, cloudD } = assets
    this.clouds = new CloudField([
      { img: cloudC, x: 0.1, y: 0.04, scale: 0.42, speed: 0.006, parallax: 0.6, bob: 0.004, phase: 0, alpha: 0.55 },
      { img: cloudB, x: 0.65, y: 0.12, scale: 0.36, speed: 0.009, parallax: 0.8, bob: 0.006, phase: 1.3, alpha: 0.5 },
      { img: cloudD, x: 0.35, y: -0.3, scale: 0.5, speed: 0.012, parallax: 1, bob: 0.005, phase: 2.1, alpha: 0.55 },
      { img: cloudA, x: 0.9, y: -0.65, scale: 0.55, speed: 0.015, parallax: 1.2, bob: 0.008, phase: 3.3, alpha: 0.6 },
    ])
  }

  resize(width: number, height: number): void {
    this.w = width
    this.h = height
    this.stars.resize(width, height)

    const img = this.a.stadium
    this.stadiumW = Math.max(width * 1.04, height * 1.3)
    this.stadiumH = (this.stadiumW / img.width) * img.height
    const [layer, g] = createLayer(this.stadiumW, this.stadiumH)
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, 0, 0, layer.width, layer.height)
    // fade the artwork's own sky into the animated sky above it
    g.globalCompositeOperation = 'destination-in'
    const fade = g.createLinearGradient(0, 0, 0, layer.height)
    fade.addColorStop(0, 'rgba(0,0,0,0)')
    fade.addColorStop(0.24, 'rgba(0,0,0,0.35)')
    fade.addColorStop(0.36, 'rgba(0,0,0,1)')
    fade.addColorStop(1, 'rgba(0,0,0,1)')
    g.fillStyle = fade
    g.fillRect(0, 0, layer.width, layer.height)
    this.stadiumLayer = layer

    const [beam, bg] = createLayer(120, 600)
    const grad = bg.createLinearGradient(0, 600, 0, 0)
    grad.addColorStop(0, 'rgba(200,225,255,0.55)')
    grad.addColorStop(0.5, 'rgba(160,200,255,0.12)')
    grad.addColorStop(1, 'rgba(160,200,255,0)')
    bg.fillStyle = grad
    bg.beginPath()
    bg.moveTo(56, 600)
    bg.lineTo(64, 600)
    bg.lineTo(120, 0)
    bg.lineTo(0, 0)
    bg.closePath()
    bg.fill()
    this.beam = beam

  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame): void {
    const { width: w, height: h, time, dt } = f
    if (w !== this.w || h !== this.h || !this.stadiumLayer) this.resize(w, h)

    const depth = f.depth
    const sink = Math.min(depth, 3) * h * 0.34 // stadium drops away as the ball climbs
    const skyScroll = depth * h * 0.55

    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    const lift = Math.min(1, depth / 3)
    sky.addColorStop(0, lift > 0.5 ? '#02041a' : '#040b2c')
    sky.addColorStop(0.45, '#0a2a78')
    sky.addColorStop(1, '#1a4fbf')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    this.stars.draw(ctx, f, depth * w * 0.05, skyScroll * 0.6, 0.6 + lift * 0.4, 1)
    this.clouds.draw(ctx, f, depth * w * 0.12, skyScroll, 1)

    // stadium artwork, sinking with altitude
    const sx = (w - this.stadiumW) / 2
    const sy = h - this.stadiumH + sink
    if (sy < h) {
      ctx.drawImage(this.stadiumLayer!, sx, sy, this.stadiumW, this.stadiumH)
      this.drawLights(ctx, sx, sy, time)
      this.drawFlashes(ctx, sx, sy, dt)
    }

    // foreground supporters
    this.drawCrowd(ctx, w, h, time, sink * 1.5)

    // vignette
    const v = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.max(w, h) * 0.75)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(2,6,24,0.55)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, w, h)
  }

  private drawLights(ctx: CanvasRenderingContext2D, sx: number, sy: number, time: number): void {
    const k = this.stadiumW / this.a.stadium.width
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    LIGHTS.forEach(([lx, ly, dir], i) => {
      const x = sx + lx * k
      const y = sy + ly * k
      // beam sweeping slowly
      const sweep = dir + Math.sin(time * 0.25 + i * 1.7) * 0.12
      const beamLen = this.h * 1.1
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(sweep)
      ctx.globalAlpha = 0.22 + 0.06 * Math.sin(time * 1.1 + i)
      ctx.drawImage(this.beam!, -beamLen * 0.1, -beamLen, beamLen * 0.2, beamLen)
      ctx.restore()
      // glow
      const pulse = 0.85 + 0.15 * Math.sin(time * 2.3 + i * 2.1) + (Math.sin(time * 17 + i) > 0.97 ? 0.15 : 0)
      const size = 46 * k * pulse
      ctx.globalAlpha = 0.9
      ctx.drawImage(this.lightGlow, x - size, y - size, size * 2, size * 2)
    })
    ctx.restore()
  }

  private drawFlashes(ctx: CanvasRenderingContext2D, sx: number, sy: number, dt: number): void {
    if (this.rand() < dt * 7) {
      this.flashes.push({
        x: this.rand(),
        y: STANDS_TOP + this.rand() * (STANDS_BOTTOM - STANDS_TOP - 0.1),
        life: 0.14,
        size: 2 + this.rand() * 3,
      })
    }
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i]
      fl.life -= dt
      if (fl.life <= 0) {
        this.flashes.splice(i, 1)
        continue
      }
      ctx.globalAlpha = fl.life / 0.14
      const s = fl.size * 3
      ctx.drawImage(this.flashGlow, sx + fl.x * this.stadiumW - s, sy + fl.y * this.stadiumH - s, s * 2, s * 2)
    }
    ctx.restore()
  }

  private drawCrowd(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, shift: number): void {
    const rows = [
      { height: h * 0.13, y: h * 0.985, alpha: 0.75, speed: 2.1, amp: 0.018, offset: 0.37 },
      { height: h * 0.17, y: h * 1.03, alpha: 1, speed: 2.7, amp: 0.024, offset: 0 },
    ]
    const imgs = [this.a.crowdA, this.a.crowdB]
    for (const row of rows) {
      let x = -row.offset * row.height * 3
      let i = 0
      while (x < w) {
        const img = imgs[i % 2]
        const tw = (row.height / img.height) * img.width
        // subtle bounce, with occasional bigger cheers rolling across the stands
        const wave = Math.max(0, Math.sin(time * 0.7 - i * 0.6)) ** 6
        const bob = Math.sin(time * row.speed + i * 1.9) * row.amp * 0.4 + wave * row.amp
        const y = row.y - row.height + shift - bob * row.height * 2
        if (y < h) {
          ctx.globalAlpha = row.alpha
          if (i % 3 === 1) {
            ctx.save()
            ctx.translate(x + tw, y)
            ctx.scale(-1, 1)
            ctx.drawImage(img, 0, 0, tw, row.height)
            ctx.restore()
          } else {
            ctx.drawImage(img, x, y, tw, row.height)
          }
        }
        x += tw - 2
        i++
      }
    }
    ctx.globalAlpha = 1
  }
}
