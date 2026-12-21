/**
 * Cash-out celebration on the canvas: a fountain of spinning gold coins and a
 * golden shock ring bursting from the ball at the moment a bet is cashed out.
 * Coins live in canvas space and fall under gravity, so they keep tumbling
 * even if the round crashes straight afterwards.
 */

interface Coin {
  alive: boolean
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  spin: number
  spinSpeed: number
  tilt: number
}

interface Ring {
  x: number
  y: number
  r: number
  age: number
}

function makeCoinSprite(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const r = size / 2
  // rim
  const rim = g.createLinearGradient(0, 0, size, size)
  rim.addColorStop(0, '#fff3b0')
  rim.addColorStop(0.45, '#f5b81c')
  rim.addColorStop(1, '#9a5a05')
  g.fillStyle = rim
  g.beginPath()
  g.arc(r, r, r - 1, 0, Math.PI * 2)
  g.fill()
  // face
  const face = g.createRadialGradient(r * 0.7, r * 0.6, r * 0.1, r, r, r * 0.8)
  face.addColorStop(0, '#fff7c8')
  face.addColorStop(0.5, '#ffcf3a')
  face.addColorStop(1, '#d88a0c')
  g.fillStyle = face
  g.beginPath()
  g.arc(r, r, r * 0.78, 0, Math.PI * 2)
  g.fill()
  // embossed star
  g.fillStyle = 'rgba(160,90,5,0.55)'
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 === 0 ? r * 0.42 : r * 0.18
    g.lineTo(r + Math.cos(a) * rr, r + Math.sin(a) * rr)
  }
  g.closePath()
  g.fill()
  return c
}

function makeGlint(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const r = size / 2
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, 'rgba(255,250,220,1)')
  grad.addColorStop(0.3, 'rgba(255,210,90,0.6)')
  grad.addColorStop(1, 'rgba(255,170,40,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

export class CoinBurst {
  private readonly coins: Coin[]
  private readonly rings: Ring[] = []
  private readonly sprite = makeCoinSprite(64)
  private readonly glint = makeGlint(64)
  private cursor = 0

  constructor(capacity = 120) {
    this.coins = Array.from({ length: capacity }, () => ({
      alive: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, spin: 0, spinSpeed: 0, tilt: 0,
    }))
  }

  /** Burst coins from (x, y). `scale` is the ball radius; `count` grows with the win. */
  emit(x: number, y: number, scale: number, count = 32): void {
    this.rings.push({ x, y, r: scale, age: 0 })
    for (let i = 0; i < count; i++) {
      const c = this.coins[this.cursor]
      this.cursor = (this.cursor + 1) % this.coins.length
      // a fountain: mostly upwards, fanned out to both sides
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25
      const speed = scale * (9 + Math.random() * 10)
      c.alive = true
      c.x = x + (Math.random() - 0.5) * scale * 0.6
      c.y = y + (Math.random() - 0.5) * scale * 0.6
      c.vx = Math.cos(a) * speed
      c.vy = Math.sin(a) * speed
      c.age = 0
      c.life = 1.6 + Math.random() * 1.0
      c.size = scale * (0.32 + Math.random() * 0.22)
      c.spin = Math.random() * Math.PI * 2
      c.spinSpeed = 8 + Math.random() * 10
      c.tilt = (Math.random() - 0.5) * 0.8
    }
  }

  clear(): void {
    for (const c of this.coins) c.alive = false
    this.rings.length = 0
  }

  get active(): boolean {
    return this.rings.length > 0 || this.coins.some((c) => c.alive)
  }

  update(dt: number, gravity: number): void {
    const drag = Math.exp(-0.9 * dt)
    for (const c of this.coins) {
      if (!c.alive) continue
      c.age += dt
      if (c.age >= c.life) {
        c.alive = false
        continue
      }
      c.vx *= drag
      c.vy = c.vy * drag + gravity * dt
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.spin += c.spinSpeed * dt
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt
      if (this.rings[i].age > 0.7) this.rings.splice(i, 1)
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    // golden shock ring + flash
    for (const ring of this.rings) {
      const t = ring.age / 0.7
      const ease = 1 - (1 - t) ** 3
      const rad = ring.r * (1.2 + ease * 3.6)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = (1 - t) * 0.9
      ctx.strokeStyle = '#ffd34a'
      ctx.lineWidth = ring.r * 0.35 * (1 - t) + 1
      ctx.beginPath()
      ctx.arc(ring.x, ring.y, rad, 0, Math.PI * 2)
      ctx.stroke()
      const g = ring.r * (2.5 + ease * 3)
      ctx.globalAlpha = (1 - t) ** 2 * 0.8
      ctx.drawImage(this.glint, ring.x - g, ring.y - g, g * 2, g * 2)
    }
    ctx.globalCompositeOperation = 'source-over'
    for (const c of this.coins) {
      if (!c.alive) continue
      const t = c.age / c.life
      const fade = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1
      const flip = Math.cos(c.spin)
      ctx.globalAlpha = fade
      ctx.save()
      ctx.translate(c.x, c.y)
      ctx.rotate(c.tilt)
      ctx.scale(Math.max(0.08, Math.abs(flip)), 1)
      ctx.drawImage(this.sprite, -c.size, -c.size, c.size * 2, c.size * 2)
      ctx.restore()
      // a glint when the face turns towards the camera
      if (flip > 0.92) {
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = fade * (flip - 0.92) * 10
        const g = c.size * 1.6
        ctx.drawImage(this.glint, c.x - g, c.y - g, g * 2, g * 2)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    ctx.restore()
  }
}
