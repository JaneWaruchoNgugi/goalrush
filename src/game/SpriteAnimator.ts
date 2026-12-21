export interface SpriteFrame {
  sx: number
  sy: number
  /** Anchor point inside the frame (the ball centre / explosion core). */
  ax: number
  ay: number
}

/** A uniform-grid sprite sheet with a per-frame anchor. */
export class SpriteSheet {
  readonly frames: SpriteFrame[]
  readonly image: CanvasImageSource
  readonly frameWidth: number
  readonly frameHeight: number

  constructor(
    image: CanvasImageSource,
    frameWidth: number,
    frameHeight: number,
    columns: number,
    count: number,
    anchors: ReadonlyArray<readonly [number, number]>,
  ) {
    this.image = image
    this.frameWidth = frameWidth
    this.frameHeight = frameHeight
    this.frames = []
    for (let i = 0; i < count; i++) {
      const [ax, ay] = anchors[i] ?? [frameWidth / 2, frameHeight / 2]
      this.frames.push({ sx: (i % columns) * frameWidth, sy: Math.floor(i / columns) * frameHeight, ax, ay })
    }
  }

  /** Draw frame `index` with its anchor at (x, y). */
  draw(ctx: CanvasRenderingContext2D, index: number, x: number, y: number, scale: number, rotation = 0, alpha = 1): void {
    const f = this.frames[index]
    if (!f || alpha <= 0) return
    ctx.save()
    ctx.globalAlpha *= alpha
    ctx.translate(x, y)
    if (rotation) ctx.rotate(rotation)
    ctx.scale(scale, scale)
    ctx.drawImage(this.image, f.sx, f.sy, this.frameWidth, this.frameHeight, -f.ax, -f.ay, this.frameWidth, this.frameHeight)
    ctx.restore()
  }
}

/** Time-based playback of a list of frames. */
export class SpriteAnimation {
  readonly frames: readonly number[]
  readonly fps: number
  readonly loop: boolean

  constructor(frames: readonly number[], fps: number, loop: boolean) {
    this.frames = frames
    this.fps = fps
    this.loop = loop
  }

  get durationMs(): number {
    return (this.frames.length / this.fps) * 1000
  }

  /** Frame for an elapsed time, or -1 once a non-looping animation has finished. */
  frameAt(elapsedMs: number): number {
    const i = Math.floor((Math.max(0, elapsedMs) / 1000) * this.fps)
    if (this.loop) return this.frames[i % this.frames.length]
    return i < this.frames.length ? this.frames[i] : -1
  }

  /** 0..1 progress within the current frame (for cross-fading). */
  blendAt(elapsedMs: number): number {
    const f = (Math.max(0, elapsedMs) / 1000) * this.fps
    return f - Math.floor(f)
  }
}
