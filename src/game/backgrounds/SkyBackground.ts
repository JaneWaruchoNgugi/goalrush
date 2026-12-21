import type { GameAssets } from '../assets'
import { makeGlowSprite } from '../ParticleSystem'
import { CloudField, Motes, createLayer, drawCover, type BackgroundFrame, type WorldBackground } from './common'

/**
 * World 2: open blue sky. The painted sky is the far layer; three cloud
 * layers drift at different speeds (near clouds faster), a sun glow breathes
 * with rotating rays, and light motes float through the air. Altitude scrolls
 * the clouds downwards and deepens the blue.
 */
export class SkyBackground implements WorldBackground {
  private readonly a: GameAssets
  private readonly far: CloudField
  private readonly mid: CloudField
  private readonly near: CloudField
  private readonly motes = new Motes(5, 46, 'rgba(255,255,255,1)', 'rgba(255,240,200,0.35)')
  private readonly sunGlow = makeGlowSprite(256, 'rgba(255,255,235,1)', 'rgba(255,220,140,0.35)')
  private rays: HTMLCanvasElement | null = null

  constructor(assets: GameAssets) {
    this.a = assets
    const { cloudA, cloudB, cloudC, cloudD } = assets
    this.far = new CloudField([
      { img: cloudD, x: 0.05, y: 0.18, scale: 0.32, speed: 0.004, parallax: 0.35, bob: 0.003, phase: 0, alpha: 0.75 },
      { img: cloudB, x: 0.55, y: 0.3, scale: 0.28, speed: 0.005, parallax: 0.35, bob: 0.004, phase: 1, alpha: 0.7 },
      { img: cloudC, x: 0.85, y: -0.1, scale: 0.3, speed: 0.004, parallax: 0.35, bob: 0.003, phase: 2, alpha: 0.7 },
    ])
    this.mid = new CloudField([
      { img: cloudA, x: 0.25, y: 0.45, scale: 0.5, speed: 0.011, parallax: 0.7, bob: 0.01, phase: 0.5, alpha: 0.9 },
      { img: cloudC, x: 0.8, y: 0.1, scale: 0.45, speed: 0.012, parallax: 0.7, bob: 0.012, phase: 2.5, alpha: 0.85 },
      { img: cloudB, x: 0.5, y: -0.35, scale: 0.42, speed: 0.01, parallax: 0.7, bob: 0.008, phase: 4, alpha: 0.85 },
    ])
    this.near = new CloudField([
      { img: cloudA, x: 0.0, y: 0.72, scale: 0.85, speed: 0.024, parallax: 1.3, bob: 0.015, phase: 1.2, alpha: 0.95 },
      { img: cloudD, x: 0.7, y: 0.78, scale: 0.75, speed: 0.028, parallax: 1.3, bob: 0.012, phase: 3.1, alpha: 0.9 },
      { img: cloudC, x: 0.4, y: -0.05, scale: 0.7, speed: 0.026, parallax: 1.3, bob: 0.014, phase: 5.2, alpha: 0.6 },
    ])
  }

  resize(): void {
    if (this.rays) return
    const size = 512
    const [c, g] = createLayer(size, size)
    g.translate(size / 2, size / 2)
    for (let i = 0; i < 14; i++) {
      g.rotate((Math.PI * 2) / 14)
      const grad = g.createLinearGradient(0, 0, size / 2, 0)
      grad.addColorStop(0, 'rgba(255,250,220,0.5)')
      grad.addColorStop(1, 'rgba(255,250,220,0)')
      g.fillStyle = grad
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(size / 2, -size * (i % 2 ? 0.025 : 0.05))
      g.lineTo(size / 2, size * (i % 2 ? 0.025 : 0.05))
      g.closePath()
      g.fill()
    }
    this.rays = c
  }

  draw(ctx: CanvasRenderingContext2D, f: BackgroundFrame): void {
    const { width: w, height: h, time, depth } = f
    if (!this.rays) this.resize()
    const scroll = depth * h * 0.6
    const zoomDrift = 1.12 + Math.sin(time * 0.05) * 0.02

    // far painted sky, very slow parallax
    drawCover(ctx, this.a.sky, w, h, zoomDrift, Math.sin(time * 0.03) * w * 0.015, Math.min(depth, 4) * h * 0.03, 0.4)

    // higher altitude = deeper, darker blue
    const alt = Math.min(1, depth / 4)
    if (alt > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, `rgba(8,24,90,${0.55 * alt})`)
      g.addColorStop(1, `rgba(20,70,170,${0.15 * alt})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    }

    // sun with breathing glow and rotating rays (sun sits top-left in the artwork)
    const sunX = w * 0.11
    const sunY = h * 0.1 + Math.min(depth, 4) * h * 0.03
    const pulse = 1 + Math.sin(time * 0.8) * 0.06
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const rs = Math.max(w, h) * 0.5 * pulse
    ctx.translate(sunX, sunY)
    ctx.rotate(time * 0.04)
    ctx.globalAlpha = 0.35
    ctx.drawImage(this.rays!, -rs, -rs, rs * 2, rs * 2)
    ctx.rotate(-time * 0.09)
    ctx.globalAlpha = 0.2
    ctx.drawImage(this.rays!, -rs * 0.7, -rs * 0.7, rs * 1.4, rs * 1.4)
    ctx.restore()
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const gs = Math.min(w, h) * 0.32 * pulse
    ctx.globalAlpha = 0.55
    ctx.drawImage(this.sunGlow, sunX - gs, sunY - gs, gs * 2, gs * 2)
    ctx.restore()

    this.far.draw(ctx, f, depth * w * 0.05, scroll * 0.6, 1, 1.8)
    this.motes.draw(ctx, f, scroll * 0.5, 0.7)
    this.mid.draw(ctx, f, depth * w * 0.1, scroll, 1, 1.8)
    this.near.draw(ctx, f, depth * w * 0.18, scroll * 1.4, 1, 2)

    // soft horizon haze when near the ground
    const ground = Math.max(0, 1 - depth / 1.5)
    if (ground > 0) {
      const g = ctx.createLinearGradient(0, h * 0.7, 0, h)
      g.addColorStop(0, 'rgba(255,255,255,0)')
      g.addColorStop(1, `rgba(235,245,255,${0.45 * ground})`)
      ctx.fillStyle = g
      ctx.fillRect(0, h * 0.7, w, h * 0.3)
    }
  }
}
