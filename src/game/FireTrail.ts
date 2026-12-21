/**
 * Real-time procedural fire behind the flying football.
 *
 * Hundreds of short-lived, additive-blended flame particles are emitted from
 * the back half of the ball. Each one cools as it ages (white-hot core ->
 * yellow -> orange -> deep red -> faint smoke), shrinks, rises a little and
 * wobbles with turbulence. Because particles live in world space, the flame
 * naturally streams along the flight path and curls when the ball bobs.
 */

interface Flame {
  alive: boolean
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  phase: number
  wobble: number
}

const RAMP_STEPS = 24

/** Colour of a flame particle as it cools (t = 0 newborn, 1 dead). */
const RAMP: [number, number, number, number][] = [
  // t, r, g, b
  [0.0, 255, 225, 150],
  [0.06, 255, 185, 70],
  [0.2, 255, 125, 25],
  [0.45, 225, 65, 10],
  [0.7, 140, 25, 6],
  [1.0, 50, 12, 8],
]

function rampColour(t: number): [number, number, number] {
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [t0, r0, g0, b0] = RAMP[i - 1]
      const [t1, r1, g1, b1] = RAMP[i]
      const k = (t - t0) / (t1 - t0)
      return [r0 + (r1 - r0) * k, g0 + (g1 - g0) * k, b0 + (b1 - b0) * k]
    }
  }
  const last = RAMP[RAMP.length - 1]
  return [last[1], last[2], last[3]]
}

function makeSprite(size: number, rgb: [number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const r = size / 2
  const [cr, cg, cb] = rgb.map(Math.round)
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, `rgba(${cr},${cg},${cb},1)`)
  grad.addColorStop(0.45, `rgba(${cr},${cg},${cb},0.8)`)
  grad.addColorStop(0.75, `rgba(${cr},${cg},${cb},0.25)`)
  grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

export class FireTrail {
  private readonly pool: Flame[]
  private readonly sprites: HTMLCanvasElement[] = []
  private readonly smoke: HTMLCanvasElement
  private cursor = 0
  private carry = 0
  private time = 0

  constructor(capacity = 700) {
    this.pool = Array.from({ length: capacity }, () => ({ alive: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, phase: 0, wobble: 0 }))
    for (let i = 0; i < RAMP_STEPS; i++) this.sprites.push(makeSprite(64, rampColour(i / (RAMP_STEPS - 1))))
    this.smoke = makeSprite(64, [40, 34, 38])
  }

  clear(): void {
    for (const p of this.pool) p.alive = false
    this.carry = 0
  }

  /**
   * Emit fire from a ball of radius `r` at (x, y) travelling towards `angle`.
   * `intensity` (>= 0) makes the flame longer and denser as the multiplier climbs.
   */
  emit(x: number, y: number, angle: number, r: number, intensity: number, dt: number): void {
    const rate = 220 + Math.min(intensity, 4) * 50 // particles per second
    this.carry += rate * dt
    const count = Math.floor(this.carry)
    this.carry -= count
    const back = angle + Math.PI
    const bx = Math.cos(back)
    const by = Math.sin(back)
    const stream = r * (11 + Math.min(intensity, 4) * 1.5) // air rushing past the ball
    for (let i = 0; i < count; i++) {
      const p = this.pool[this.cursor]
      this.cursor = (this.cursor + 1) % this.pool.length
      // spawn on the back half of the ball's surface, biased to the centre line
      const spread = (Math.random() + Math.random() - 1) * 1.25
      const a = back + spread
      const rr = r * (0.55 + Math.random() * 0.4)
      p.alive = true
      p.x = x + Math.cos(a) * rr
      p.y = y + Math.sin(a) * rr
      const speed = stream * (0.55 + Math.random() * 0.6)
      // edge particles peel off sideways a little, like fire wrapping a ball
      const side = Math.sin(spread) * r * 1.6
      p.vx = bx * speed - by * side + (Math.random() - 0.5) * r
      p.vy = by * speed + bx * side + (Math.random() - 0.5) * r
      p.age = 0
      p.life = 0.3 + Math.random() * 0.35 + Math.min(intensity, 4) * 0.04
      p.size = r * (0.35 + Math.random() * 0.35) * (1 - Math.abs(spread) * 0.3)
      p.phase = Math.random() * Math.PI * 2
      p.wobble = r * (2 + Math.random() * 4)
    }
  }

  update(dt: number): void {
    this.time += dt
    const drag = Math.exp(-1.3 * dt)
    for (const p of this.pool) {
      if (!p.alive) continue
      p.age += dt
      if (p.age >= p.life) {
        p.alive = false
        continue
      }
      const t = p.age / p.life
      p.vx *= drag
      p.vy = p.vy * drag - p.wobble * 0.9 * dt // hot gas rises
      // turbulence: sideways flicker that grows as the flame cools
      const turb = Math.sin(this.time * 17 + p.phase) * p.wobble * t
      p.x += (p.vx + turb * 0.6) * dt
      p.y += (p.vy + Math.cos(this.time * 13 + p.phase) * p.wobble * t * 0.5) * dt
    }
  }

  get activeCount(): number {
    let n = 0
    for (const p of this.pool) if (p.alive) n++
    return n
  }

  draw(ctx: CanvasRenderingContext2D, alpha = 1): void {
    // faint smoke from the oldest particles, under the fire
    ctx.save()
    for (const p of this.pool) {
      if (!p.alive) continue
      const t = p.age / p.life
      if (t < 0.6) continue
      const s = p.size * (1.1 + t * 0.9)
      ctx.globalAlpha = alpha * (t - 0.6) * 0.35 * (1 - t) * 4
      ctx.drawImage(this.smoke, p.x - s, p.y - s - p.size * t, s * 2, s * 2)
    }
    // additive fire: overlapping particles build a white-hot core; each one is
    // stretched along its motion so the fire breaks into licking tongues
    // 'screen' keeps the colours from blowing out to white over bright skies
    ctx.globalCompositeOperation = 'screen'
    for (const p of this.pool) {
      if (!p.alive) continue
      const t = p.age / p.life
      const s = p.size * (1 - t * 0.75)
      const speed = Math.hypot(p.vx, p.vy)
      const stretch = 1 + Math.min(1.6, speed / (p.size * 9))
      ctx.globalAlpha = alpha * Math.min(1, (1 - t) * 1.6) * 0.34
      const sprite = this.sprites[Math.min(RAMP_STEPS - 1, Math.floor(t * RAMP_STEPS))]
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(Math.atan2(p.vy, p.vx))
      ctx.drawImage(sprite, -s * stretch, -s, s * 2 * stretch, s * 2)
      ctx.restore()
    }
    ctx.restore()
  }
}
