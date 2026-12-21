export interface Point {
  x: number
  y: number
}

/**
 * Cubic Bezier flight path, defined in canvas-relative coordinates so it
 * scales with any canvas size. Starts bottom-left and curves up to the right.
 */
export class Trajectory {
  p0: Point = { x: 0, y: 0 }
  p1: Point = { x: 0, y: 0 }
  p2: Point = { x: 0, y: 0 }
  p3: Point = { x: 0, y: 0 }

  resize(width: number, height: number): void {
    const portrait = height > width
    const left = width * (portrait ? 0.1 : 0.08)
    const right = width * (portrait ? 0.8 : 0.84)
    const bottom = height * (portrait ? 0.86 : 0.86)
    const top = height * (portrait ? 0.3 : 0.26)
    this.p0 = { x: left, y: bottom }
    this.p1 = { x: left + (right - left) * 0.45, y: bottom - (bottom - top) * 0.04 }
    this.p2 = { x: left + (right - left) * 0.75, y: bottom - (bottom - top) * 0.45 }
    this.p3 = { x: right, y: top }
  }

  pointAt(u: number, out: Point = { x: 0, y: 0 }): Point {
    const t = Math.min(Math.max(u, 0), 1)
    const it = 1 - t
    const a = it * it * it
    const b = 3 * it * it * t
    const c = 3 * it * t * t
    const d = t * t * t
    out.x = a * this.p0.x + b * this.p1.x + c * this.p2.x + d * this.p3.x
    out.y = a * this.p0.y + b * this.p1.y + c * this.p2.y + d * this.p3.y
    return out
  }

  /** Direction of travel (radians) at u. */
  angleAt(u: number): number {
    const t = Math.min(Math.max(u, 0.0001), 1)
    const it = 1 - t
    const dx = 3 * it * it * (this.p1.x - this.p0.x) + 6 * it * t * (this.p2.x - this.p1.x) + 3 * t * t * (this.p3.x - this.p2.x)
    const dy = 3 * it * it * (this.p1.y - this.p0.y) + 6 * it * t * (this.p2.y - this.p1.y) + 3 * t * t * (this.p3.y - this.p2.y)
    return Math.atan2(dy, dx)
  }

  /**
   * How far along the curve the ball is for a multiplier. The ball covers most
   * of the path by ~5x; after that the camera (background parallax) carries
   * the sense of altitude.
   */
  static progressFor(multiplier: number): number {
    if (multiplier <= 1) return 0
    return 1 - Math.exp(-Math.log(multiplier) * 1.15)
  }
}
