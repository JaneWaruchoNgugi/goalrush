/**
 * Pooled particle system for flame sparks, embers, smoke and football
 * fragments. Particles are pre-allocated and recycled, and every look is a
 * pre-rendered sprite, so nothing is allocated per frame.
 */

const Kind = { SPARK: 0, EMBER: 1, SMOKE: 2, FRAGMENT: 3, FLASH: 4 } as const
type Kind = (typeof Kind)[keyof typeof Kind]

interface Particle {
  alive: boolean
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  growth: number
  rotation: number
  spin: number
  gravity: number
  drag: number
  sprite: number
  shape: number
}

function makeCanvas(size: number): [HTMLCanvasElement | OffscreenCanvas, CanvasRenderingContext2D] {
  const c: HTMLCanvasElement | OffscreenCanvas =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size })
  return [c, c.getContext('2d') as CanvasRenderingContext2D]
}

export function makeGlowSprite(size: number, inner: string, outer: string): CanvasImageSource {
  const [c, g] = makeCanvas(size)
  const r = size / 2
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, inner)
  grad.addColorStop(0.25, inner)
  grad.addColorStop(0.55, outer)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

function makeSmokeSprite(size: number, tone: number): CanvasImageSource {
  const [c, g] = makeCanvas(size)
  const r = size / 2
  // a few overlapping soft blobs for a billowy edge
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const ox = r + Math.cos(a) * r * 0.25
    const oy = r + Math.sin(a) * r * 0.25
    const grad = g.createRadialGradient(ox, oy, 0, ox, oy, r * 0.7)
    grad.addColorStop(0, `rgba(${tone},${tone},${tone + 6},0.55)`)
    grad.addColorStop(1, `rgba(${tone},${tone},${tone + 6},0)`)
    g.fillStyle = grad
    g.fillRect(0, 0, size, size)
  }
  return c
}

/** Irregular pentagon-ish football fragments. */
function makeFragmentSprite(size: number, white: boolean, seed: number): CanvasImageSource {
  const [c, g] = makeCanvas(size)
  const r = size / 2
  let s = seed
  const rnd = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  g.beginPath()
  const n = 5 + Math.floor(rnd() * 2)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5
    const rr = r * (0.55 + rnd() * 0.4)
    const px = r + Math.cos(a) * rr
    const py = r + Math.sin(a) * rr
    if (i === 0) g.moveTo(px, py)
    else g.lineTo(px, py)
  }
  g.closePath()
  g.fillStyle = white ? '#f4f4f4' : '#141414'
  g.fill()
  g.lineWidth = size * 0.08
  g.strokeStyle = white ? '#1a1a1a' : '#ff7a1a'
  g.stroke()
  if (white) {
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.beginPath()
    g.arc(r * 1.15, r * 1.2, r * 0.3, 0, Math.PI * 2)
    g.fill()
  }
  return c
}

export class ParticleSystem {
  private readonly pool: Particle[]
  private readonly sprites: CanvasImageSource[] = []
  private cursor = 0

  // sprite indices
  private readonly SPR_ORANGE = 0
  private readonly SPR_YELLOW = 1
  private readonly SPR_GREEN = 2
  private readonly SPR_WHITE = 3
  private readonly SPR_SMOKE_DARK = 4
  private readonly SPR_SMOKE_LIGHT = 5
  private readonly SPR_FRAG_FIRST = 6
  private readonly FRAG_COUNT = 8

  constructor(capacity = 900) {
    this.pool = Array.from({ length: capacity }, () => ({
      alive: false,
      kind: Kind.SPARK as Kind,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 1,
      growth: 0,
      rotation: 0,
      spin: 0,
      gravity: 0,
      drag: 0,
      sprite: 0,
      shape: 0,
    }))
    this.sprites.push(makeGlowSprite(64, 'rgba(255,220,140,1)', 'rgba(255,90,10,0.5)'))
    this.sprites.push(makeGlowSprite(64, 'rgba(255,255,220,1)', 'rgba(255,200,40,0.45)'))
    this.sprites.push(makeGlowSprite(64, 'rgba(220,255,200,1)', 'rgba(60,255,120,0.45)'))
    this.sprites.push(makeGlowSprite(64, 'rgba(255,255,255,1)', 'rgba(180,210,255,0.4)'))
    this.sprites.push(makeSmokeSprite(128, 40))
    this.sprites.push(makeSmokeSprite(128, 95))
    for (let i = 0; i < this.FRAG_COUNT; i++) this.sprites.push(makeFragmentSprite(48, i % 2 === 0, 1234 + i * 977))
  }

  private spawn(): Particle {
    // Ring buffer: when full, the oldest particle is recycled.
    const p = this.pool[this.cursor]
    this.cursor = (this.cursor + 1) % this.pool.length
    p.alive = true
    p.rotation = 0
    p.spin = 0
    p.gravity = 0
    p.drag = 0
    p.growth = 0
    return p
  }

  clear(): void {
    for (const p of this.pool) p.alive = false
  }

  /** Flame sparks shed behind the flying ball. `angle` is the travel direction. */
  emitTrail(x: number, y: number, angle: number, radius: number, intensity: number, dt: number): void {
    const count = Math.min(8, Math.round((10 + intensity * 8) * dt * 6))
    const back = angle + Math.PI
    for (let i = 0; i < count; i++) {
      const p = this.spawn()
      const spread = (Math.random() - 0.5) * 1.1
      const speed = radius * (2 + Math.random() * 4)
      const off = radius * (0.4 + Math.random() * 0.8)
      p.kind = Math.random() < 0.7 ? Kind.SPARK : Kind.EMBER
      p.x = x + Math.cos(back) * off + (Math.random() - 0.5) * radius * 0.6
      p.y = y + Math.sin(back) * off + (Math.random() - 0.5) * radius * 0.6
      p.vx = Math.cos(back + spread) * speed
      p.vy = Math.sin(back + spread) * speed - radius * 0.5
      p.life = p.maxLife = 0.35 + Math.random() * 0.55
      p.size = radius * (0.12 + Math.random() * 0.22)
      p.gravity = radius * 1.5
      p.drag = 1.8
      p.sprite = Math.random() < 0.25 ? this.SPR_YELLOW : this.SPR_ORANGE
    }
    // occasional wisp of smoke
    if (Math.random() < dt * 10) {
      const p = this.spawn()
      p.kind = Kind.SMOKE
      p.x = x + Math.cos(back) * radius * 1.8
      p.y = y + Math.sin(back) * radius * 1.8
      p.vx = Math.cos(back) * radius * 0.6
      p.vy = -radius * 0.4
      p.life = p.maxLife = 0.9 + Math.random() * 0.6
      p.size = radius * 0.9
      p.growth = radius * 1.6
      p.sprite = this.SPR_SMOKE_LIGHT
      p.drag = 0.6
      p.rotation = Math.random() * Math.PI * 2
      p.spin = (Math.random() - 0.5) * 0.8
    }
  }

  /** Fire, smoke, sparks and football fragments bursting from (x, y). */
  emitExplosion(x: number, y: number, radius: number): void {
    // flash
    {
      const p = this.spawn()
      p.kind = Kind.FLASH
      p.x = x
      p.y = y
      p.vx = p.vy = 0
      p.life = p.maxLife = 0.45
      p.size = radius * 3
      p.growth = radius * 14
      p.sprite = this.SPR_YELLOW
    }
    // fragments
    for (let i = 0; i < 22; i++) {
      const p = this.spawn()
      const a = Math.random() * Math.PI * 2
      const speed = radius * (5 + Math.random() * 9)
      p.kind = Kind.FRAGMENT
      p.x = x + Math.cos(a) * radius * 0.3
      p.y = y + Math.sin(a) * radius * 0.3
      p.vx = Math.cos(a) * speed
      p.vy = Math.sin(a) * speed - radius * 3
      p.life = p.maxLife = 1.2 + Math.random() * 0.9
      p.size = radius * (0.22 + Math.random() * 0.35)
      p.gravity = radius * 14
      p.drag = 0.9
      p.rotation = Math.random() * Math.PI * 2
      p.spin = (Math.random() - 0.5) * 14
      p.sprite = this.SPR_FRAG_FIRST + (i % this.FRAG_COUNT)
    }
    // fire sparks
    for (let i = 0; i < 90; i++) {
      const p = this.spawn()
      const a = Math.random() * Math.PI * 2
      const speed = radius * (3 + Math.random() * 14)
      p.kind = Kind.SPARK
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * speed
      p.vy = Math.sin(a) * speed - radius * 2
      p.life = p.maxLife = 0.5 + Math.random() * 0.9
      p.size = radius * (0.1 + Math.random() * 0.25)
      p.gravity = radius * 6
      p.drag = 2.2
      const roll = Math.random()
      p.sprite = roll < 0.1 ? this.SPR_WHITE : roll < 0.4 ? this.SPR_YELLOW : this.SPR_ORANGE
    }
    // embers floating up
    for (let i = 0; i < 30; i++) {
      const p = this.spawn()
      const a = Math.random() * Math.PI * 2
      p.kind = Kind.EMBER
      p.x = x + Math.cos(a) * radius * Math.random() * 1.5
      p.y = y + Math.sin(a) * radius * Math.random() * 1.5
      p.vx = (Math.random() - 0.5) * radius * 3
      p.vy = -radius * (1 + Math.random() * 3)
      p.life = p.maxLife = 1.2 + Math.random() * 1.4
      p.size = radius * (0.08 + Math.random() * 0.14)
      p.gravity = -radius * 0.5
      p.drag = 0.8
      p.sprite = this.SPR_ORANGE
    }
    // smoke
    for (let i = 0; i < 18; i++) {
      const p = this.spawn()
      const a = Math.random() * Math.PI * 2
      const speed = radius * (0.8 + Math.random() * 2.6)
      p.kind = Kind.SMOKE
      p.x = x + Math.cos(a) * radius * 0.5
      p.y = y + Math.sin(a) * radius * 0.5
      p.vx = Math.cos(a) * speed
      p.vy = Math.sin(a) * speed - radius * 0.8
      p.life = p.maxLife = 1.6 + Math.random() * 1.4
      p.size = radius * (1 + Math.random() * 1.2)
      p.growth = radius * (1.5 + Math.random() * 1.5)
      p.drag = 1.2
      p.rotation = Math.random() * Math.PI * 2
      p.spin = (Math.random() - 0.5) * 0.6
      p.sprite = i % 3 === 0 ? this.SPR_SMOKE_LIGHT : this.SPR_SMOKE_DARK
    }
  }

  /** Small green burst used for a successful cash-out. */
  emitCashOut(x: number, y: number, radius: number): void {
    for (let i = 0; i < 26; i++) {
      const p = this.spawn()
      const a = (i / 26) * Math.PI * 2
      const speed = radius * (4 + Math.random() * 4)
      p.kind = Kind.SPARK
      p.x = x
      p.y = y
      p.vx = Math.cos(a) * speed
      p.vy = Math.sin(a) * speed
      p.life = p.maxLife = 0.5 + Math.random() * 0.4
      p.size = radius * (0.12 + Math.random() * 0.12)
      p.drag = 2.5
      p.sprite = this.SPR_GREEN
    }
  }

  get activeCount(): number {
    let n = 0
    for (const p of this.pool) if (p.alive) n++
    return n
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.alive) continue
      p.life -= dt
      if (p.life <= 0) {
        p.alive = false
        continue
      }
      const drag = Math.exp(-p.drag * dt)
      p.vx *= drag
      p.vy = p.vy * drag + p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.size += p.growth * dt
      p.rotation += p.spin * dt
    }
  }

  /** Offsets every live particle (used when the camera moves). */
  shift(dx: number, dy: number): void {
    if (!dx && !dy) return
    for (const p of this.pool) {
      if (!p.alive) continue
      p.x += dx
      p.y += dy
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    // pass 1: smoke and fragments (normal blending)
    for (const p of this.pool) {
      if (!p.alive) continue
      const t = p.life / p.maxLife
      if (p.kind === Kind.SMOKE) {
        const fadeIn = Math.min(1, (1 - t) * 6)
        ctx.globalAlpha = Math.min(1, t * 1.3) * fadeIn * 0.85
        const s = p.size
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.drawImage(this.sprites[p.sprite], -s, -s, s * 2, s * 2)
        ctx.restore()
      } else if (p.kind === Kind.FRAGMENT) {
        ctx.globalAlpha = Math.min(1, t * 3)
        const s = p.size
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.drawImage(this.sprites[p.sprite], -s, -s, s * 2, s * 2)
        ctx.restore()
      }
    }
    // pass 2: additive glows
    const prev = ctx.globalCompositeOperation
    ctx.globalCompositeOperation = 'lighter'
    for (const p of this.pool) {
      if (!p.alive) continue
      const t = p.life / p.maxLife
      if (p.kind === Kind.SPARK || p.kind === Kind.EMBER) {
        ctx.globalAlpha = p.kind === Kind.EMBER ? Math.min(1, t * 2) * (0.6 + 0.4 * Math.sin(p.life * 30)) : t
        const s = p.size * (p.kind === Kind.SPARK ? 0.6 + t * 0.6 : 1)
        if (p.kind === Kind.SPARK) {
          // stretched along velocity for a streak look
          const v = Math.hypot(p.vx, p.vy)
          const stretch = Math.min(4, 1 + v / 400)
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(Math.atan2(p.vy, p.vx))
          ctx.drawImage(this.sprites[p.sprite], -s * stretch, -s, s * 2 * stretch, s * 2)
          ctx.restore()
        } else {
          ctx.drawImage(this.sprites[p.sprite], p.x - s, p.y - s, s * 2, s * 2)
        }
      } else if (p.kind === Kind.FLASH) {
        ctx.globalAlpha = t * t
        const s = p.size
        ctx.drawImage(this.sprites[p.sprite], p.x - s, p.y - s, s * 2, s * 2)
      }
    }
    ctx.globalCompositeOperation = prev
    ctx.globalAlpha = 1
  }
}
