import type { GameAssets, WorldId } from '../assets'
import { makeGlowSprite } from '../ParticleSystem'
import { SkyBackground } from './SkyBackground'
import { SpaceBackground } from './SpaceBackground'
import { StadiumBackground } from './StadiumBackground'
import { Starfield, createLayer, type BackgroundFrame, type WorldBackground } from './common'

/**
 * One continuous climb instead of separate worlds: the ball leaves the
 * stadium, rises through the clouds, breaks out of the atmosphere past the
 * Moon and then flies on among the planets. Which leg is on screen follows
 * the camera altitude (`depth`, which tracks ln(multiplier)), so a bigger
 * multiplier literally takes the ball further. Between rounds the altitude
 * eases back down and the journey rewinds to the stadium.
 *
 * Neighbouring legs are blended through an offscreen layer so each world can
 * keep using its own alpha internally.
 */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

interface Leg {
  world: WorldBackground
  /** depth where this leg starts fading in, and where it fully covers the previous one */
  from: number
  to: number
  /** depth at which this leg's own camera starts climbing */
  base: number
  id: WorldId
}

// ln(multiplier) thresholds: clouds from ~1.35x, Moon from ~2.2x, planets from ~5.2x
const CLOUDS = [0.3, 0.47]
const MOON = [0.8, 1.1]
const PLANETS = [1.65, 1.95]

export class JourneyBackground implements WorldBackground {
  private readonly legs: Leg[]
  private layer: HTMLCanvasElement | null = null
  private layerCtx: CanvasRenderingContext2D | null = null
  private dpr = 1

  constructor(assets: GameAssets) {
    this.legs = [
      { world: new StadiumBackground(assets), from: -1, to: 0, base: 0, id: 'stadium' },
      { world: new SkyBackground(assets), from: CLOUDS[0], to: CLOUDS[1], base: CLOUDS[0], id: 'sky' },
      { world: new MoonPass(), from: MOON[0], to: MOON[1], base: MOON[0], id: 'space' },
      { world: new SpaceBackground(assets), from: PLANETS[0], to: PLANETS[1], base: PLANETS[0], id: 'space' },
    ]
  }

  /** The world the camera is mostly in, for ambience. */
  worldAt(depth: number): WorldId {
    let id: WorldId = 'stadium'
    for (const leg of this.legs) if (depth >= (leg.from + leg.to) / 2) id = leg.id
    return id
  }

  resize(width: number, height: number, dpr: number): void {
    this.dpr = dpr
    for (const leg of this.legs) leg.world.resize(width, height, dpr)
    const [c, g] = createLayer(width * dpr, height * dpr)
    this.layer = c
    this.layerCtx = g
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame): void {
    const d = f.depth
    // the deepest leg that fully covers the screen, and the next one fading in over it
    let top = 0
    for (let i = 1; i < this.legs.length; i++) if (d >= this.legs[i].to) top = i
    const base = this.legs[top]
    base.world.draw(ctx, { ...f, depth: Math.max(0, d - base.base) })

    const next = this.legs[top + 1]
    if (!next) return
    const fade = smooth(next.from, next.to, d)
    if (fade <= 0) return
    if (!this.layer || this.layer.width !== Math.round(f.width * this.dpr)) this.resize(f.width, f.height, this.dpr)
    const g = this.layerCtx!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
    g.clearRect(0, 0, this.layer!.width, this.layer!.height)
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    next.world.draw(g, { ...f, depth: Math.max(0, d - next.base) })
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = fade
    ctx.drawImage(this.layer!, 0, 0)
    ctx.restore()
  }
}

/**
 * The leg between the clouds and the planets: the blue fades to black, stars
 * come out, and a big Moon rises from below, sweeps past the ball and drops
 * away beneath it, lit by a hot Sun glowing off to the side.
 */
class MoonPass implements WorldBackground {
  private readonly stars = new Starfield(7, 1.1)
  private readonly sunGlow = makeGlowSprite(256, 'rgba(255,250,225,1)', 'rgba(255,190,90,0.35)')
  private readonly moonGlow = makeGlowSprite(256, 'rgba(220,230,255,0.9)', 'rgba(140,170,255,0.2)')
  private moon: HTMLCanvasElement | null = null

  resize(width: number, height: number): void {
    this.stars.resize(width, height)
    if (!this.moon) this.moon = this.buildMoon(512)
  }

  /** A large, lit Moon painted procedurally: grey highlands, dark maria, soft craters, sunlit limb. */
  private buildMoon(size: number): HTMLCanvasElement {
    const [c, g] = createLayer(size, size)
    const r = size / 2
    let seed = 11
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    g.save()
    g.beginPath()
    g.arc(r, r, r - 1, 0, Math.PI * 2)
    g.clip()
    // highlands
    const base = g.createRadialGradient(r * 0.75, r * 0.7, r * 0.05, r, r, r)
    base.addColorStop(0, '#e9e7e2')
    base.addColorStop(1, '#a9a7a6')
    g.fillStyle = base
    g.fillRect(0, 0, size, size)
    // maria: big soft dark patches
    g.filter = `blur(${Math.round(size * 0.025)}px)`
    for (let i = 0; i < 9; i++) {
      const x = r + (rand() - 0.45) * r * 1.2
      const y = r + (rand() - 0.5) * r * 1.1
      const rx = r * (0.12 + rand() * 0.22)
      const ry = rx * (0.6 + rand() * 0.5)
      g.fillStyle = `rgba(95,98,110,${0.35 + rand() * 0.25})`
      g.beginPath()
      g.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2)
      g.fill()
    }
    // fine mottling
    g.filter = `blur(${Math.max(1, Math.round(size * 0.004))}px)`
    for (let i = 0; i < 260; i++) {
      const x = rand() * size
      const y = rand() * size
      const rr = r * (0.004 + rand() * 0.02)
      g.fillStyle = rand() < 0.5 ? 'rgba(80,80,90,0.12)' : 'rgba(255,255,255,0.1)'
      g.beginPath()
      g.arc(x, y, rr, 0, Math.PI * 2)
      g.fill()
    }
    g.filter = 'none'
    // craters: a shadowed upper-left wall and a lit lower-right rim (sun from the upper left)
    for (let i = 0; i < 38; i++) {
      const cr = r * (0.015 + rand() * rand() * 0.09)
      const a = rand() * Math.PI * 2
      const dist = Math.sqrt(rand()) * (r - cr * 1.5)
      const x = r + Math.cos(a) * dist
      const y = r + Math.sin(a) * dist
      g.fillStyle = 'rgba(70,70,82,0.28)'
      g.beginPath()
      g.arc(x, y, cr, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(255,255,250,0.32)'
      g.lineWidth = Math.max(1, cr * 0.22)
      g.beginPath()
      g.arc(x, y, cr * 0.92, Math.PI * -0.05, Math.PI * 0.75)
      g.stroke()
      g.strokeStyle = 'rgba(40,40,52,0.3)'
      g.beginPath()
      g.arc(x, y, cr * 0.85, Math.PI * 0.95, Math.PI * 1.75)
      g.stroke()
    }
    // sunlight from the upper left, night side lower right
    const shade = g.createLinearGradient(size * 0.1, size * 0.05, size * 0.95, size * 0.95)
    shade.addColorStop(0, 'rgba(255,245,220,0.18)')
    shade.addColorStop(0.5, 'rgba(0,0,0,0)')
    shade.addColorStop(0.78, 'rgba(5,8,25,0.55)')
    shade.addColorStop(1, 'rgba(2,4,15,0.88)')
    g.fillStyle = shade
    g.fillRect(0, 0, size, size)
    // limb darkening
    const limb = g.createRadialGradient(r, r, r * 0.7, r, r, r)
    limb.addColorStop(0, 'rgba(0,0,0,0)')
    limb.addColorStop(1, 'rgba(10,12,30,0.35)')
    g.fillStyle = limb
    g.fillRect(0, 0, size, size)
    g.restore()
    return c
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame): void {
    const { width: w, height: h, time, depth } = f
    if (!this.moon) this.resize(w, h)
    const min = Math.min(w, h)
    // depth runs 0 -> ~1.2 across this leg; the sky has gone fully black by ~0.6
    const night = smooth(0, 0.6, depth)
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    const lerp = (a: number, b: number) => Math.round(a + (b - a) * night)
    sky.addColorStop(0, `rgb(${lerp(18, 3)},${lerp(52, 4)},${lerp(140, 18)})`)
    sky.addColorStop(1, `rgb(${lerp(70, 6)},${lerp(140, 10)},${lerp(225, 34)})`)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    // thin blue atmosphere glow along the bottom as we leave it behind
    const rim = ctx.createLinearGradient(0, h * 0.55, 0, h)
    rim.addColorStop(0, 'rgba(60,140,255,0)')
    rim.addColorStop(1, `rgba(90,170,255,${0.55 * (1 - night * 0.6)})`)
    ctx.fillStyle = rim
    ctx.fillRect(0, h * 0.55, w, h * 0.45)

    this.stars.draw(ctx, f, time * 3, depth * h * 0.3, 0.25 + night * 0.75)

    // the Sun, off to the upper left
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const pulse = 1 + Math.sin(time * 0.7) * 0.05
    const ss = min * 0.55 * pulse
    const sx = w * 0.08
    const sy = h * 0.12 + depth * h * 0.08
    ctx.globalAlpha = 0.75
    ctx.drawImage(this.sunGlow, sx - ss, sy - ss, ss * 2, ss * 2)
    ctx.globalAlpha = 1
    ctx.drawImage(this.sunGlow, sx - ss * 0.25, sy - ss * 0.25, ss * 0.5, ss * 0.5)
    ctx.restore()

    // the Moon rises from below, sweeps up past the ball and slides away beneath it
    const t = depth / 1.15 // 0 -> 1 across the leg
    const size = min * (0.55 + t * 0.6)
    const mx = w * (0.62 + Math.sin(time * 0.05) * 0.01)
    const my = h * (1.2 - t * 1.05) + Math.sin(time * 0.3) * h * 0.004
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.55
    const gs = size * 0.85
    ctx.drawImage(this.moonGlow, mx - gs, my - gs, gs * 2, gs * 2)
    ctx.restore()
    ctx.save()
    ctx.translate(mx, my)
    ctx.rotate(time * 0.01)
    ctx.drawImage(this.moon!, -size / 2, -size / 2, size, size)
    ctx.restore()
  }
}
