import { BALL_SPIN, FLAME_SHEET, FOOTBALL_SHEET, type GameAssets, type ThemeId } from './assets'
import { SkyBackground } from './backgrounds/SkyBackground'
import { SpaceBackground } from './backgrounds/SpaceBackground'
import { StadiumBackground } from './backgrounds/StadiumBackground'
import type { WorldBackground } from './backgrounds/common'
import { GamePhase, type EngineEvent, type GameEngineApi } from './GameState'
import { CoinBurst } from './CoinBurst'
import { FireTrail } from './FireTrail'
import { makeGlowSprite, ParticleSystem } from './ParticleSystem'
import { SpriteAnimation, SpriteSheet } from './SpriteAnimator'
import { Trajectory, type Point } from './Trajectory'

const THEME_FADE_MS = 900
const TRAIL_SEGMENTS = 64

export interface RendererOptions {
  reducedMotion?: boolean
  showFps?: boolean
}

/**
 * Canvas renderer. Reads the engine every frame (it never decides outcomes)
 * and draws: background world, flight trail, the flaming football, and the
 * crash explosion at the ball's actual position.
 */
export class GameRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly engine: GameEngineApi
  private readonly assets: GameAssets
  private readonly sheet: SpriteSheet
  private readonly fire = new FireTrail(700)
  private readonly crashAnim = new SpriteAnimation(FOOTBALL_SHEET.crashFrames, 12, false)
  private readonly particles = new ParticleSystem(900)
  private readonly trajectory = new Trajectory()
  private readonly fireGlow = makeGlowSprite(128, 'rgba(255,230,160,1)', 'rgba(255,100,20,0.45)')
  private readonly emberGlow = makeGlowSprite(128, 'rgba(255,140,40,0.9)', 'rgba(200,50,10,0.35)')
  private readonly greenGlow = makeGlowSprite(128, 'rgba(200,255,210,1)', 'rgba(40,255,120,0.4)')

  private readonly backgrounds = new Map<ThemeId, WorldBackground>()
  private theme: ThemeId = 'stadium'
  private previousTheme: ThemeId | null = null
  private themeChangedAt = 0

  private width = 0
  private height = 0
  private dpr = 1
  private rafId: number | null = null
  private startTime = 0
  private lastFrame = 0
  private depth = 0
  private spin = 0
  private ballPos: Point = { x: 0, y: 0 }
  private ballAngle = 0
  private flameBoost = 0
  private readonly coins = new CoinBurst()
  private readonly hoverOffset: Point = { x: 0, y: 0 }
  private ballVisible = false
  /** True when the last drawn frame showed the ball in flight. */
  private wasFlying = false
  private crashPos: Point | null = null
  private crashAngle = 0
  private crashSeenAt = 0
  private explodedRound = -1
  private shakeUntil = 0
  private phaseSeenAt = 0
  private lastPhase: GamePhase | null = null
  private readonly scratch: Point = { x: 0, y: 0 }
  private readonly unsubscribe: () => void
  private options: Required<RendererOptions>
  private fps = 60
  private fpsAccum = 0
  private fpsFrames = 0

  constructor(canvas: HTMLCanvasElement, engine: GameEngineApi, assets: GameAssets, options: RendererOptions = {}) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas 2D is not supported in this browser')
    this.ctx = ctx
    this.engine = engine
    this.assets = assets
    this.options = { reducedMotion: false, showFps: false, ...options }
    this.sheet = new SpriteSheet(
      assets.footballSheet,
      FOOTBALL_SHEET.frameWidth,
      FOOTBALL_SHEET.frameHeight,
      FOOTBALL_SHEET.columns,
      FOOTBALL_SHEET.count,
      FOOTBALL_SHEET.anchors,
    )
    this.unsubscribe = engine.on((e) => this.onEngineEvent(e))
  }

  setOptions(options: RendererOptions): void {
    this.options = { ...this.options, ...options }
  }

  setTheme(theme: ThemeId): void {
    if (theme === this.theme) return
    this.previousTheme = this.theme
    this.theme = theme
    this.themeChangedAt = performance.now()
    const bg = this.getBackground(theme)
    bg.resize(this.width, this.height, this.dpr)
  }

  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void {
    const dpr = Math.min(2, Math.max(1, devicePixelRatio || 1))
    const w = Math.max(1, Math.round(cssWidth))
    const h = Math.max(1, Math.round(cssHeight))
    if (w === this.width && h === this.height && dpr === this.dpr) return
    this.width = w
    this.height = h
    this.dpr = dpr
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.trajectory.resize(w, h)
    for (const bg of this.backgrounds.values()) bg.resize(w, h, dpr)
    if (this.crashPos) {
      // keep an explosion that is playing inside the new bounds
      this.crashPos = { x: Math.min(this.crashPos.x, w), y: Math.min(this.crashPos.y, h) }
    }
  }

  start(): void {
    if (this.rafId !== null) return
    this.startTime = performance.now()
    this.lastFrame = this.startTime
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop)
      this.frame(now)
    }
    this.rafId = requestAnimationFrame(loop)
  }

  stop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.rafId = null
  }

  dispose(): void {
    this.stop()
    this.unsubscribe()
    this.particles.clear()
    this.backgrounds.clear()
  }

  /** Render a single frame at `now` (also used by tests). */
  frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000))
    this.lastFrame = now
    this.trackFps(dt)

    this.engine.update(now)
    const snap = this.engine.getSnapshot()
    if (snap.phase !== this.lastPhase) {
      this.lastPhase = snap.phase
      this.phaseSeenAt = now
    }
    const multiplier = this.engine.getMultiplier(now)
    const flying = snap.phase === GamePhase.FLYING || snap.phase === GamePhase.CASHED_OUT

    // camera altitude follows ln(multiplier) while flying and eases home afterwards
    const targetDepth = flying ? Math.log(multiplier) : snap.phase === GamePhase.CRASHED ? this.depth : 0
    const ease = flying ? 1 - Math.exp(-dt * 6) : 1 - Math.exp(-dt * (snap.phase === GamePhase.CRASHED ? 0 : 1.6))
    this.depth += (targetDepth - this.depth) * ease

    const ctx = this.ctx
    const w = this.width
    const h = this.height
    const time = (now - this.startTime) / 1000
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.imageSmoothingEnabled = true

    // screen shake after the explosion
    if (now < this.shakeUntil && !this.options.reducedMotion) {
      const k = (this.shakeUntil - now) / 450
      ctx.translate((Math.random() - 0.5) * 14 * k, (Math.random() - 0.5) * 14 * k)
    }

    this.drawBackground(ctx, now, time, dt, w, h)

    const r = this.ballRadius()

    if (flying) {
      const u = Trajectory.progressFor(multiplier)
      this.trajectory.pointAt(u, this.scratch)
      // once at the top, the ball hovers and bobs while the multiplier keeps climbing
      const hover = smoothstep(0.85, 1, u)
      const flightTime = (now - (snap.flightStartedAt ?? now)) / 1000
      this.hoverOffset.x = Math.sin(flightTime * 1.1) * w * 0.02 * hover
      this.hoverOffset.y = Math.sin(flightTime * 2.2) * h * 0.045 * hover
      this.ballPos.x = this.scratch.x + this.hoverOffset.x
      this.ballPos.y = this.scratch.y + this.hoverOffset.y
      // aim along the path, tilting with the bob while hovering
      this.ballAngle = this.trajectory.angleAt(u) - Math.cos(flightTime * 2.2) * 0.25 * hover
      this.ballVisible = true
      this.wasFlying = true
      this.spin += dt * (7.5 + Math.log(multiplier) * 3)
      this.flameBoost = Math.log(multiplier)
      this.fire.emit(this.ballPos.x, this.ballPos.y, this.ballAngle, r, Math.log(multiplier), dt)
      this.fire.update(dt)
      this.drawTrail(ctx, u, 1, false, this.hoverOffset)
      this.particles.emitTrail(this.ballPos.x, this.ballPos.y, this.ballAngle, r, Math.log(multiplier), dt)
      this.particles.update(dt)
      this.particles.draw(ctx)
      this.drawFlyingBall(ctx, now, r, Math.min(1, (now - (snap.flightStartedAt ?? now)) / 250 + 0.4))
    } else if (snap.phase === GamePhase.CRASHED || snap.phase === GamePhase.ROUND_COMPLETE) {
      if (this.explodedRound !== snap.roundId) this.startExplosion(snap.roundId, snap.crashPoint ?? 1, now)
      const sinceCrash = now - this.crashSeenAt
      const fade = snap.phase === GamePhase.ROUND_COMPLETE ? Math.max(0, 1 - (now - this.phaseSeenAt) / 600) : 1
      const u = Trajectory.progressFor(snap.crashPoint ?? 1)
      const end = this.trajectory.pointAt(u)
      const off = this.crashPos ? { x: this.crashPos.x - end.x, y: this.crashPos.y - end.y } : { x: 0, y: 0 }
      this.drawTrail(ctx, u, fade * Math.max(0.25, 1 - sinceCrash / 2500), true, off)
      this.fire.update(dt) // flames left in the air die out naturally
      this.fire.draw(ctx)
      this.particles.update(dt)
      this.particles.draw(ctx)
      this.drawExplosion(ctx, sinceCrash, r)
      this.ballVisible = false
      this.wasFlying = false
    } else {
      // WAITING / COUNTDOWN: the ball rests on its launch spot
      this.crashPos = null
      this.wasFlying = false
      this.fire.clear()
      this.particles.update(dt)
      this.particles.draw(ctx)
      const p0 = this.trajectory.p0
      const appear = Math.min(1, (now - this.phaseSeenAt) / 500)
      const countdown = snap.phase === GamePhase.COUNTDOWN
      const charge = countdown && snap.phaseEndsAt ? 1 - Math.max(0, (snap.phaseEndsAt - now) / 3000) : 0
      this.ballPos.x = p0.x
      this.ballPos.y = p0.y - Math.abs(Math.sin(time * 3)) * r * 0.25 * (countdown ? 0.3 + charge : 1)
      this.ballAngle = this.trajectory.angleAt(0)
      this.spin += dt * (countdown ? 2 + charge * 14 : 0.8)
      this.ballVisible = true
      this.drawRestingBall(ctx, r, appear, charge, time)
    }

    // cash-out coin fountain, drawn over everything so it reads as a reward
    if (this.coins.active) {
      this.coins.update(dt, h * 1.1)
      this.coins.draw(ctx)
    }

    if (this.options.showFps) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
      ctx.font = '600 12px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.fillRect(w - 118, h - 26, 112, 20)
      ctx.fillStyle = '#7dffb0'
      ctx.fillText(`${Math.round(this.fps)} FPS · ${this.particles.activeCount}p`, w - 112, h - 12)
    }
  }

  // ---------------------------------------------------------------- pieces

  private getBackground(theme: ThemeId): WorldBackground {
    let bg = this.backgrounds.get(theme)
    if (!bg) {
      bg = theme === 'stadium' ? new StadiumBackground(this.assets) : theme === 'sky' ? new SkyBackground(this.assets) : new SpaceBackground(this.assets)
      bg.resize(this.width, this.height, this.dpr)
      this.backgrounds.set(theme, bg)
    }
    return bg
  }

  private drawBackground(ctx: CanvasRenderingContext2D, now: number, time: number, dt: number, w: number, h: number): void {
    const frame = { time, dt, depth: this.depth, width: w, height: h }
    const current = this.getBackground(this.theme)
    const fadeT = this.previousTheme ? (now - this.themeChangedAt) / THEME_FADE_MS : 1
    current.draw(ctx, frame)
    if (this.previousTheme && fadeT < 1) {
      ctx.save()
      ctx.globalAlpha = 1 - smoothstep(0, 1, fadeT)
      // draw the outgoing world into a layer-less alpha pass
      this.getBackground(this.previousTheme).draw(ctx, frame)
      ctx.restore()
      ctx.globalAlpha = 1
    } else if (this.previousTheme) {
      this.previousTheme = null
    }
  }

  private ballRadius(): number {
    return Math.max(20, Math.min(54, Math.min(this.width, this.height) * 0.06))
  }

  /** Glowing path from the launch spot to the ball; `offset` bends its end onto the hovering ball. */
  private drawTrail(ctx: CanvasRenderingContext2D, u: number, alpha: number, crashed: boolean, offset: Point): void {
    if (u <= 0.001 || alpha <= 0) return
    const tr = this.trajectory
    const pts: Point[] = []
    for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
      const k = i / TRAIL_SEGMENTS
      const p = tr.pointAt(u * k)
      const bend = k * k
      p.x += offset.x * bend
      p.y += offset.y * bend
      pts.push(p)
    }
    const end = pts[pts.length - 1]
    const start = pts[0]

    ctx.save()
    ctx.globalAlpha = alpha
    // area under the curve
    const area = ctx.createLinearGradient(0, end.y, 0, start.y)
    area.addColorStop(0, crashed ? 'rgba(255,60,60,0.22)' : 'rgba(57,255,136,0.22)')
    area.addColorStop(1, 'rgba(57,255,136,0)')
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    for (const p of pts) ctx.lineTo(p.x, p.y)
    ctx.lineTo(end.x, start.y)
    ctx.closePath()
    ctx.fillStyle = area
    ctx.fill()

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const path = () => {
      ctx.beginPath()
      ctx.moveTo(start.x, start.y)
      for (const p of pts) ctx.lineTo(p.x, p.y)
    }
    ctx.globalCompositeOperation = 'lighter'
    path()
    ctx.strokeStyle = crashed ? 'rgba(255,80,60,0.18)' : 'rgba(57,255,136,0.18)'
    ctx.lineWidth = 16
    ctx.stroke()
    path()
    ctx.lineWidth = 7
    ctx.strokeStyle = crashed ? 'rgba(255,90,60,0.3)' : 'rgba(120,255,150,0.3)'
    ctx.stroke()
    ctx.globalCompositeOperation = 'source-over'
    path()
    const core = ctx.createLinearGradient(start.x, start.y, end.x, end.y)
    if (crashed) {
      core.addColorStop(0, 'rgba(255,90,90,0.6)')
      core.addColorStop(1, 'rgba(255,60,40,1)')
    } else {
      core.addColorStop(0, 'rgba(40,235,120,0.6)')
      core.addColorStop(0.65, 'rgba(150,255,60,1)')
      core.addColorStop(1, 'rgba(255,190,40,1)')
    }
    ctx.strokeStyle = core
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.restore()
  }

  private drawFlyingBall(ctx: CanvasRenderingContext2D, now: number, r: number, alpha: number): void {
    const { x, y } = this.ballPos
    // warm light thrown around the ball by the fire
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const flicker = 0.85 + Math.sin(now * 0.03) * 0.08 + Math.random() * 0.07
    const g = r * 3.4 * flicker
    ctx.globalAlpha = 0.28 * alpha
    ctx.drawImage(this.emberGlow, x - g - Math.cos(this.ballAngle) * r * 1.6, y - g - Math.sin(this.ballAngle) * r * 1.6, g * 2, g * 2)
    ctx.restore()

    // looping flame sheet attached to the ball, plus live flame particles on top
    this.drawFlameSheet(ctx, now, x, y, r, alpha)
    this.fire.draw(ctx, alpha * 0.8)

    // the football tumbling a full 360 degrees as it flies
    this.drawSpinningBall(ctx, x, y, r, alpha)
    this.drawBallShading(ctx, x, y, r, alpha)
    this.drawHeatRim(ctx, x, y, r, alpha, now)
  }

  /** Fire-lit edge on the side of the ball facing the flames. */
  private drawFlameSheet(ctx: CanvasRenderingContext2D, now: number, x: number, y: number, r: number, alpha: number): void {
    const img = this.assets.flameSheet
    const F = FLAME_SHEET
    const frame = Math.floor((now / 1000) * F.fps) % F.frames
    const sx = (frame % F.cols) * F.frameW
    const sy = Math.floor(frame / F.cols) * F.frameH
    // longer flame as the multiplier climbs
    const k = (r / F.ballRadius) * 0.92
    const stretch = 1 + Math.min(0.45, this.flameBoost * 0.18)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(this.ballAngle)
    // the fire only ever burns behind the ball: nothing past its centre line
    // towards the direction of travel
    ctx.beginPath()
    ctx.rect(-r * 40, -r * 20, r * 40 - r * 0.15, r * 40)
    ctx.clip()
    ctx.scale(k * stretch, k)
    ctx.globalAlpha = alpha
    ctx.drawImage(img, sx, sy, F.frameW, F.frameH, -F.headX, -F.headY, F.frameW, F.frameH)
    ctx.restore()
  }

  private drawHeatRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number, now: number): void {
    const back = this.ballAngle + Math.PI
    const bx = x + Math.cos(back) * r
    const by = y + Math.sin(back) * r
    const fx = x + Math.cos(this.ballAngle) * r * 0.5
    const fy = y + Math.sin(this.ballAngle) * r * 0.5
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, r * 0.99, 0, Math.PI * 2)
    ctx.clip()
    const flicker = 0.8 + Math.sin(now * 0.031) * 0.12 + Math.random() * 0.08
    const heat = ctx.createLinearGradient(bx, by, fx, fy)
    heat.addColorStop(0, `rgba(255,190,70,${0.85 * flicker})`)
    heat.addColorStop(0.3, `rgba(255,110,20,${0.35 * flicker})`)
    heat.addColorStop(1, 'rgba(255,90,0,0)')
    ctx.globalAlpha = alpha
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = heat
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.restore()
  }

  /**
   * One frame of the 3D spin sheet. `spin` is the turn in radians (one frame
   * per 10 degrees); the sheet is turned to the flight direction so the ball
   * always rolls forward along its path.
   */
  private drawSpinningBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
    const B = BALL_SPIN
    const turn = ((this.spin / (Math.PI * 2)) % 1 + 1) % 1
    const frame = Math.floor(turn * B.frames) % B.frames
    const sx = (frame % B.cols) * B.size
    const sy = Math.floor(frame / B.cols) * B.size
    const size = (B.size / B.radius) * r
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, y)
    ctx.rotate(this.ballAngle)
    ctx.drawImage(this.assets.ballSpin, sx, sy, B.size, B.size, -size / 2, -size / 2, size, size)
    ctx.restore()
  }

  /** Static lighting over the spinning ball so it reads as a sphere. */
  private drawBallShading(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
    ctx.save()
    ctx.globalAlpha = alpha
    const shade = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
    shade.addColorStop(0, 'rgba(255,255,255,0.28)')
    shade.addColorStop(0.55, 'rgba(255,255,255,0)')
    shade.addColorStop(0.85, 'rgba(0,0,0,0.12)')
    shade.addColorStop(1, 'rgba(0,0,0,0.4)')
    ctx.fillStyle = shade
    ctx.beginPath()
    ctx.arc(x, y, r * 0.98, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  private drawRestingBall(ctx: CanvasRenderingContext2D, r: number, appear: number, charge: number, time: number): void {
    const { x, y } = this.ballPos
    const p0 = this.trajectory.p0
    ctx.save()
    // ground shadow
    ctx.globalAlpha = 0.45 * appear
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.beginPath()
    ctx.ellipse(p0.x, p0.y + r * 0.95, r * 0.9, r * 0.22, 0, 0, Math.PI * 2)
    ctx.fill()
    // charge-up glow during countdown
    ctx.globalCompositeOperation = 'lighter'
    const pulse = 0.6 + 0.4 * Math.sin(time * (4 + charge * 10))
    const g = r * (2 + charge * 1.6)
    ctx.globalAlpha = appear * (0.25 + charge * 0.6) * pulse
    ctx.drawImage(charge > 0.66 ? this.fireGlow : this.greenGlow, x - g, y - g, g * 2, g * 2)
    ctx.restore()

    const s = 0.6 + 0.4 * easeOutBack(appear)
    this.drawSpinningBall(ctx, x, y, r * s, appear)
    this.drawBallShading(ctx, x, y, r * s, appear)
  }

  private startExplosion(roundId: number, crashPoint: number, now: number): void {
    this.explodedRound = roundId
    this.crashSeenAt = now
    // explode where the ball actually was; if it was never drawn (instant crash,
    // hidden tab) use the curve position for the crash multiplier
    if (this.wasFlying) {
      this.crashPos = { ...this.ballPos }
      this.crashAngle = this.ballAngle
    } else {
      const u = Trajectory.progressFor(crashPoint)
      this.crashPos = this.trajectory.pointAt(u)
      this.crashAngle = this.trajectory.angleAt(u)
    }
    const r = this.ballRadius()
    if (!this.options.reducedMotion) this.shakeUntil = now + 450
    this.particles.emitExplosion(this.crashPos.x, this.crashPos.y, r)
  }

  private drawExplosion(ctx: CanvasRenderingContext2D, since: number, r: number): void {
    if (!this.crashPos) return
    const { x, y } = this.crashPos
    // fireball glow
    if (since < 1400) {
      const k = 1 - since / 1400
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = k
      const g = r * (3 + (1 - k) * 4)
      ctx.drawImage(this.fireGlow, x - g, y - g, g * 2, g * 2)
      ctx.restore()
    }
    // shockwave ring
    if (since < 650) {
      const k = since / 650
      ctx.save()
      ctx.globalAlpha = (1 - k) * 0.8
      ctx.strokeStyle = '#ffd27a'
      ctx.lineWidth = 6 * (1 - k) + 1
      ctx.beginPath()
      ctx.arc(x, y, r * (1 + k * 6), 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    // sprite sheet explosion
    const frame = this.crashAnim.frameAt(since)
    if (frame >= 0) {
      const base = r / FOOTBALL_SHEET.ballRadius
      const isBurst = frame >= 8
      const scale = isBurst ? base * 1.7 : base * 1.08
      const alpha = frame >= 13 ? 1 - (this.crashAnim.blendAt(since) * 0.3 + (frame - 13) * 0.25) : 1
      this.sheet.draw(ctx, frame, x, y, scale, isBurst ? 0 : this.crashAngle, Math.max(0, alpha))
    }
  }

  private onEngineEvent(e: EngineEvent): void {
    if (e.type === 'cashOut' && this.ballVisible) {
      const r = this.ballRadius()
      this.particles.emitCashOut(this.ballPos.x, this.ballPos.y, r)
      // bigger wins throw more coins
      const count = this.options.reducedMotion ? 10 : Math.round(22 + Math.min(30, Math.log(e.multiplier) * 14))
      this.coins.emit(this.ballPos.x, this.ballPos.y, r, count)
    }
  }

  private trackFps(dt: number): void {
    if (dt <= 0) return
    this.fpsAccum += dt
    this.fpsFrames++
    if (this.fpsAccum >= 0.5) {
      this.fps = this.fpsFrames / this.fpsAccum
      this.fpsAccum = 0
      this.fpsFrames = 0
    }
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function easeOutBack(t: number): number {
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}
