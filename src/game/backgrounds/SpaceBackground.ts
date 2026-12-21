import type { GameAssets } from '../assets'
import { makeGlowSprite } from '../ParticleSystem'
import { Motes, Starfield, createLayer, drawCover, rng, wrap, type BackgroundFrame, type WorldBackground } from './common'

interface Planet {
  img: HTMLImageElement
  x: number
  y: number
  size: number // fraction of min(w,h)
  drift: number // canvas widths per second
  parallax: number
  glow: string
  spin: number
}

interface Asteroid {
  sprite: number
  x: number
  y: number
  size: number
  vx: number
  vy: number
  rot: number
  spin: number
  layer: number
}

interface ShootingStar {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
}

/**
 * World 3: deep space. Painted space backdrop with slow pan, animated nebula
 * and a rotating galaxy, three twinkling star layers, glowing planets that
 * drift, tumbling asteroids, cosmic dust and occasional shooting stars.
 * Altitude pushes everything past the camera with parallax.
 */
export class SpaceBackground implements WorldBackground {
  private readonly a: GameAssets
  private readonly stars = new Starfield(42, 1.2)
  private readonly dust = new Motes(9, 60, 'rgba(240,200,255,1)', 'rgba(140,90,255,0.4)')
  private readonly planets: Planet[]
  private readonly asteroids: Asteroid[] = []
  private readonly asteroidSprites: HTMLCanvasElement[] = []
  private readonly shooting: ShootingStar[] = []
  private readonly glowSprites = new Map<string, CanvasImageSource>()
  private galaxy: HTMLCanvasElement | null = null
  private nebula: HTMLCanvasElement | null = null
  private nextShootingStar = 2
  private readonly rand = rng(1234)

  constructor(assets: GameAssets) {
    this.a = assets
    this.planets = [
      { img: assets.planetJupiter, x: 0.78, y: 0.22, size: 0.3, drift: 0.0016, parallax: 0.25, glow: 'rgba(255,170,120,0.5)', spin: 0.01 },
      { img: assets.planetMars, x: 0.34, y: 0.16, size: 0.11, drift: 0.0028, parallax: 0.45, glow: 'rgba(255,90,40,0.55)', spin: 0.03 },
      { img: assets.planetEarth, x: 0.58, y: 0.62, size: 0.16, drift: 0.0022, parallax: 0.6, glow: 'rgba(80,200,255,0.55)', spin: -0.02 },
      { img: assets.planetMoon, x: 0.12, y: 0.42, size: 0.06, drift: 0.004, parallax: 0.8, glow: 'rgba(200,210,255,0.35)', spin: 0.05 },
    ]
    for (const p of this.planets) {
      if (!this.glowSprites.has(p.glow)) this.glowSprites.set(p.glow, makeGlowSprite(128, p.glow, p.glow.replace(/[\d.]+\)$/, '0.18)')))
    }
    for (let i = 0; i < 6; i++) this.asteroidSprites.push(makeAsteroid(64, 900 + i * 131))
    const r = this.rand
    for (let i = 0; i < 16; i++) {
      const layer = i < 9 ? 0 : i < 14 ? 1 : 2
      this.asteroids.push({
        sprite: i % 6,
        x: r(),
        y: r(),
        size: (0.012 + r() * 0.02) * (1 + layer * 1.1),
        vx: -(0.004 + r() * 0.01) * (1 + layer),
        vy: (0.002 + r() * 0.006) * (1 + layer * 0.5),
        rot: r() * Math.PI * 2,
        spin: (r() - 0.5) * (0.6 + layer * 0.5),
        layer,
      })
    }
  }

  resize(width: number, height: number): void {
    this.stars.resize(width, height)
    if (!this.galaxy) {
      // galaxy with a radial mask so it can rotate without showing its rectangle
      const src = this.a.galaxy
      const size = 256
      const [c, g] = createLayer(size, size)
      const scale = size / Math.min(src.width, src.height)
      g.drawImage(src, (size - src.width * scale) / 2, (size - src.height * scale) / 2, src.width * scale, src.height * scale)
      g.globalCompositeOperation = 'destination-in'
      const m = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
      m.addColorStop(0, 'rgba(0,0,0,1)')
      m.addColorStop(0.55, 'rgba(0,0,0,0.8)')
      m.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = m
      g.fillRect(0, 0, size, size)
      this.galaxy = c
    }
    if (!this.nebula) {
      const src = this.a.nebula
      const [c, g] = createLayer(src.width, src.height)
      g.drawImage(src, 0, 0)
      // elliptical mask: the strip is much wider than tall, so fade both axes
      g.globalCompositeOperation = 'destination-in'
      g.translate(src.width / 2, src.height / 2)
      g.scale(1, src.height / src.width)
      const m = g.createRadialGradient(0, 0, 0, 0, 0, src.width / 2)
      m.addColorStop(0, 'rgba(0,0,0,1)')
      m.addColorStop(0.5, 'rgba(0,0,0,0.75)')
      m.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = m
      g.fillRect(-src.width / 2, -src.width / 2, src.width, src.width)
      this.nebula = c
    }
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame): void {
    const { width: w, height: h, time, dt, depth } = f
    if (!this.galaxy) this.resize(w, h)
    const min = Math.min(w, h)
    const scrollY = depth * h * 0.5
    const scrollX = depth * w * 0.08

    ctx.fillStyle = '#03030f'
    ctx.fillRect(0, 0, w, h)

    // painted backdrop: slow pan + breathing zoom
    ctx.globalAlpha = 0.92
    drawCover(ctx, this.a.space, w, h, 1.18 + Math.sin(time * 0.04) * 0.02, Math.sin(time * 0.02) * w * 0.03 - Math.min(depth, 5) * w * 0.01, Math.min(depth, 5) * h * 0.02)
    ctx.globalAlpha = 1

    // nebula clouds moving softly
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    const nw = w * 0.9
    const nh = (nw / this.nebula!.width) * this.nebula!.height * 1.4
    ctx.globalAlpha = 0.45 + Math.sin(time * 0.3) * 0.08
    ctx.translate(w * 0.62 + Math.sin(time * 0.05) * w * 0.04, h * 0.3 + wrap(scrollY * 0.15, -h, h))
    ctx.rotate(Math.sin(time * 0.03) * 0.05)
    ctx.scale(1 + Math.sin(time * 0.11) * 0.04, 1)
    ctx.drawImage(this.nebula!, -nw / 2, -nh / 2, nw, nh)
    ctx.restore()

    // rotating distant galaxy
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.6
    const gs = min * 0.42
    ctx.translate(w * 0.28, wrap(h * 0.3 + scrollY * 0.2, -gs, h + gs))
    ctx.rotate(time * 0.02)
    ctx.scale(1, 0.55)
    ctx.drawImage(this.galaxy!, -gs / 2, -gs / 2, gs, gs)
    ctx.restore()

    this.stars.draw(ctx, f, scrollX + time * 4, scrollY, 1)

    // planets
    for (const p of this.planets) {
      const size = min * p.size
      const x = wrap(p.x * w - time * p.drift * w - scrollX * p.parallax, -size * 1.5, w + size * 1.5)
      const y = wrap(p.y * h + scrollY * p.parallax, -size * 1.5, h + size * 1.5)
      const glow = this.glowSprites.get(p.glow)!
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.55 + Math.sin(time * 0.6 + p.x * 10) * 0.12
      const gsz = size * 1.25
      ctx.drawImage(glow, x - gsz, y - gsz, gsz * 2, gsz * 2)
      ctx.restore()
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(time * p.spin)
      ctx.drawImage(p.img, -size / 2, -size / 2, size, size)
      ctx.restore()
    }

    this.dust.draw(ctx, f, scrollY * 0.8, 0.8)

    // asteroids
    for (const a of this.asteroids) {
      const size = min * a.size * 2
      const par = 0.6 + a.layer * 0.6
      const x = wrap(a.x * w + time * a.vx * w - scrollX * par, -size, w + size)
      const y = wrap(a.y * h + time * a.vy * h + scrollY * par, -size, h + size)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(a.rot + time * a.spin)
      ctx.globalAlpha = a.layer === 0 ? 0.65 : 1
      ctx.drawImage(this.asteroidSprites[a.sprite], -size / 2, -size / 2, size, size)
      ctx.restore()
    }

    this.drawShootingStars(ctx, w, h, dt)
  }

  private drawShootingStars(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void {
    this.nextShootingStar -= dt
    if (this.nextShootingStar <= 0) {
      this.nextShootingStar = 2.5 + this.rand() * 5
      const speed = Math.max(w, h) * (0.9 + this.rand() * 0.6)
      const a = Math.PI * (0.78 + this.rand() * 0.12)
      this.shooting.push({ x: w * (0.4 + this.rand() * 0.7), y: h * this.rand() * 0.4, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 0.9, maxLife: 0.9 })
    }
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (let i = this.shooting.length - 1; i >= 0; i--) {
      const s = this.shooting[i]
      s.life -= dt
      if (s.life <= 0) {
        this.shooting.splice(i, 1)
        continue
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
      const tail = 0.18
      const tx = s.x - s.vx * tail
      const ty = s.y - s.vy * tail
      const g = ctx.createLinearGradient(s.x, s.y, tx, ty)
      const a = Math.sin((s.life / s.maxLife) * Math.PI)
      g.addColorStop(0, `rgba(255,255,255,${a})`)
      g.addColorStop(0.3, `rgba(170,210,255,${a * 0.5})`)
      g.addColorStop(1, 'rgba(120,160,255,0)')
      ctx.strokeStyle = g
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(s.x, s.y)
      ctx.lineTo(tx, ty)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function makeAsteroid(size: number, seed: number): HTMLCanvasElement {
  const [c, g] = createLayer(size, size)
  const r = rng(seed)
  const cx = size / 2
  const pts: [number, number][] = []
  const n = 9 + Math.floor(r() * 4)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const rr = size * (0.32 + r() * 0.14)
    pts.push([cx + Math.cos(a) * rr, cx + Math.sin(a) * rr])
  }
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  const shade = g.createRadialGradient(cx - size * 0.15, cx - size * 0.15, size * 0.05, cx, cx, size * 0.5)
  shade.addColorStop(0, '#8d7f8f')
  shade.addColorStop(0.6, '#4a4255')
  shade.addColorStop(1, '#1d1a26')
  g.fillStyle = shade
  g.fill()
  g.lineWidth = 1.5
  g.strokeStyle = 'rgba(10,8,20,0.9)'
  g.stroke()
  // craters
  for (let i = 0; i < 4; i++) {
    g.beginPath()
    g.arc(cx + (r() - 0.5) * size * 0.4, cx + (r() - 0.5) * size * 0.4, size * (0.03 + r() * 0.05), 0, Math.PI * 2)
    g.fillStyle = 'rgba(20,16,30,0.55)'
    g.fill()
  }
  // rim light
  g.globalCompositeOperation = 'source-atop'
  const rim = g.createLinearGradient(0, 0, size, size)
  rim.addColorStop(0, 'rgba(170,140,255,0.35)')
  rim.addColorStop(0.5, 'rgba(0,0,0,0)')
  g.fillStyle = rim
  g.fillRect(0, 0, size, size)
  return c
}
