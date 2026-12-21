import type { WorldId } from './assets'
import type { EngineEvent, GameEngineApi } from './GameState'
import { GamePhase } from './GameState'

/**
 * All sounds are synthesised at runtime with the Web Audio API, so there are
 * no third-party audio files to license. Audio is optional: nothing plays
 * until the player interacts with the page and turns sound on.
 */
export class AudioManager {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sfx: GainNode | null = null
  private ambienceBus: GainNode | null = null
  private noise: AudioBuffer | null = null

  private fire: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null
  private ambience: { stop: () => void } | null = null
  private theme: WorldId = 'stadium'

  private enabled = false
  private ambienceEnabled = true
  private volume = 0.7
  private unsubscribe: (() => void) | null = null
  private engine: GameEngineApi | null = null
  private fireTimer: ReturnType<typeof setInterval> | null = null

  attach(engine: GameEngineApi): void {
    this.detach()
    this.engine = engine
    this.unsubscribe = engine.on((e) => this.onEvent(e))
  }

  detach(): void {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.stopFire()
  }

  /** Must be called from a user gesture the first time (browser autoplay rules). */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      this.ctx = new Ctor()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.enabled ? this.volume : 0
      this.master.connect(this.ctx.destination)
      this.sfx = this.ctx.createGain()
      this.sfx.connect(this.master)
      this.ambienceBus = this.ctx.createGain()
      this.ambienceBus.gain.value = this.ambienceEnabled ? 0.5 : 0
      this.ambienceBus.connect(this.master)
      this.noise = this.makeNoise(2)
      this.startAmbience()
      // resume the flight loop if a round is already in the air
      const phase = this.engine?.getSnapshot().phase
      if (phase === GamePhase.FLYING || phase === GamePhase.CASHED_OUT) this.startFire()
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (on) this.unlock()
    this.ramp(this.master, on ? this.volume : 0)
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v))
    if (this.enabled) this.ramp(this.master, this.volume)
  }

  setAmbienceEnabled(on: boolean): void {
    this.ambienceEnabled = on
    this.ramp(this.ambienceBus, on ? 0.5 : 0)
  }

  /** Switch the ambience to the world the journey is in. */
  setWorld(theme: WorldId): void {
    if (theme === this.theme) return
    this.theme = theme
    if (this.ctx) this.startAmbience()
  }

  dispose(): void {
    this.detach()
    this.ambience?.stop()
    void this.ctx?.close()
    this.ctx = null
  }

  // ------------------------------------------------------------------ events

  private onEvent(e: EngineEvent): void {
    if (!this.ctx || !this.enabled) {
      if (e.type === 'crash') this.stopFire()
      return
    }
    switch (e.type) {
      case 'countdownTick':
        this.beep(e.secondsLeft === 1 ? 880 : 660, 0.12, 0.25)
        break
      case 'launch':
        this.launch()
        this.startFire()
        break
      case 'milestone':
        this.milestone(e.multiplier)
        break
      case 'cashOut':
        this.cashOut()
        break
      case 'crash':
        this.stopFire()
        this.explosion()
        break
      case 'betPlaced':
        this.click(1200)
        break
      case 'betCancelled':
        this.click(500)
        break
      default:
        break
    }
  }

  // ------------------------------------------------------------------ voices

  private ramp(node: GainNode | null, value: number, time = 0.15): void {
    if (!node || !this.ctx) return
    const t = this.ctx.currentTime
    node.gain.cancelScheduledValues(t)
    node.gain.setValueAtTime(node.gain.value, t)
    node.gain.linearRampToValueAtTime(value, t + time)
  }

  private makeNoise(seconds: number): AudioBuffer {
    const ctx = this.ctx!
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return buf
  }

  private envGain(start: number, peak: number, attack: number, decay: number): GainNode {
    const ctx = this.ctx!
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(peak, start + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay)
    return g
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, peak: number, endFreq?: number): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur)
    const g = this.envGain(start, peak, 0.008, dur)
    osc.connect(g).connect(this.sfx!)
    osc.start(start)
    osc.stop(start + dur + 0.05)
  }

  private noiseBurst(start: number, dur: number, peak: number, filterType: BiquadFilterType, f0: number, f1: number, q = 1): void {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = q
    filter.frequency.setValueAtTime(f0, start)
    filter.frequency.exponentialRampToValueAtTime(f1, start + dur)
    const g = this.envGain(start, peak, 0.01, dur)
    src.connect(filter).connect(g).connect(this.sfx!)
    src.start(start, Math.random())
    src.stop(start + dur + 0.1)
  }

  private beep(freq: number, dur: number, peak: number): void {
    const t = this.ctx!.currentTime
    this.tone(freq, t, dur, 'sine', peak)
    this.tone(freq * 2, t, dur * 0.6, 'triangle', peak * 0.25)
  }

  private click(freq: number): void {
    const t = this.ctx!.currentTime
    this.tone(freq, t, 0.05, 'triangle', 0.12)
  }

  private launch(): void {
    const t = this.ctx!.currentTime
    // kick thump + rising whoosh
    this.tone(140, t, 0.25, 'sine', 0.8, 45)
    this.noiseBurst(t, 0.12, 0.5, 'lowpass', 2000, 300)
    this.noiseBurst(t + 0.02, 0.9, 0.35, 'bandpass', 300, 2600, 1.2)
  }

  private milestone(m: number): void {
    const t = this.ctx!.currentTime
    const base = m >= 10 ? 1046.5 : 784
    this.tone(base, t, 0.18, 'triangle', 0.22)
    this.tone(base * 1.5, t + 0.08, 0.25, 'triangle', 0.18)
  }

  private cashOut(): void {
    const t = this.ctx!.currentTime
    const notes = [1046.5, 1318.5, 1568, 2093]
    notes.forEach((f, i) => {
      this.tone(f, t + i * 0.06, 0.22, 'square', 0.06)
      this.tone(f, t + i * 0.06, 0.3, 'sine', 0.18)
    })
    this.noiseBurst(t, 0.15, 0.1, 'highpass', 6000, 9000)
  }

  private explosion(): void {
    const ctx = this.ctx!
    const t = ctx.currentTime
    this.noiseBurst(t, 1.6, 0.9, 'lowpass', 4000, 120, 0.7)
    this.noiseBurst(t, 0.25, 0.6, 'highpass', 3000, 1500)
    this.tone(90, t, 0.9, 'sine', 1, 28)
    // crackle tail
    for (let i = 0; i < 6; i++) this.noiseBurst(t + 0.25 + Math.random() * 0.8, 0.06, 0.2, 'bandpass', 2500, 1800, 4)
  }

  private startFire(): void {
    if (!this.ctx || this.fire) return
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 500
    filter.Q.value = 2
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.4)
    src.connect(filter).connect(gain).connect(this.sfx!)
    src.start()
    this.fire = { src, filter, gain }
    // the roar brightens as the multiplier climbs
    this.fireTimer = setInterval(() => {
      if (!this.fire || !this.ctx || !this.engine) return
      const m = this.engine.getMultiplier(performance.now())
      const f = Math.min(3200, 450 + Math.log(m) * 700)
      this.fire.filter.frequency.setTargetAtTime(f + Math.random() * 120, this.ctx.currentTime, 0.1)
    }, 120)
  }

  private stopFire(): void {
    if (this.fireTimer) clearInterval(this.fireTimer)
    this.fireTimer = null
    if (!this.fire || !this.ctx) {
      this.fire = null
      return
    }
    const { src, gain } = this.fire
    const t = this.ctx.currentTime
    gain.gain.cancelScheduledValues(t)
    gain.gain.setValueAtTime(gain.gain.value, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    src.stop(t + 0.15)
    this.fire = null
  }

  /** Looping background ambience per world: crowd murmur, wind, or a space drone. */
  private startAmbience(): void {
    this.ambience?.stop()
    this.ambience = null
    if (!this.ctx || !this.ambienceBus) return
    const ctx = this.ctx
    const out = ctx.createGain()
    out.gain.setValueAtTime(0.0001, ctx.currentTime)
    out.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 1.5)
    out.connect(this.ambienceBus)
    const nodes: (AudioScheduledSourceNode)[] = []

    if (this.theme === 'stadium' || this.theme === 'sky') {
      const src = ctx.createBufferSource()
      src.buffer = this.noise
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = this.theme === 'stadium' ? 'bandpass' : 'lowpass'
      filter.frequency.value = this.theme === 'stadium' ? 700 : 380
      filter.Q.value = this.theme === 'stadium' ? 0.6 : 0.8
      const level = ctx.createGain()
      level.gain.value = this.theme === 'stadium' ? 0.12 : 0.16
      // slow swell (crowd chants / gusts of wind)
      const lfo = ctx.createOscillator()
      lfo.frequency.value = this.theme === 'stadium' ? 0.13 : 0.08
      const lfoGain = ctx.createGain()
      lfoGain.gain.value = this.theme === 'stadium' ? 0.05 : 0.08
      lfo.connect(lfoGain).connect(level.gain)
      if (this.theme === 'sky') {
        const lfo2 = ctx.createOscillator()
        lfo2.frequency.value = 0.05
        const g2 = ctx.createGain()
        g2.gain.value = 180
        lfo2.connect(g2).connect(filter.frequency)
        lfo2.start()
        nodes.push(lfo2)
      }
      src.connect(filter).connect(level).connect(out)
      src.start()
      lfo.start()
      nodes.push(src, lfo)
    } else {
      // space: detuned pad through a slowly moving filter
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 600
      filter.Q.value = 4
      const level = ctx.createGain()
      level.gain.value = 0.05
      for (const f of [55, 82.4, 110.3, 164.8]) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = f
        o.detune.value = (Math.random() - 0.5) * 14
        o.connect(filter)
        o.start()
        nodes.push(o)
      }
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 0.04
      const lg = ctx.createGain()
      lg.gain.value = 350
      lfo.connect(lg).connect(filter.frequency)
      lfo.start()
      nodes.push(lfo)
      filter.connect(level).connect(out)
    }

    this.ambience = {
      stop: () => {
        const t = ctx.currentTime
        out.gain.cancelScheduledValues(t)
        out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t)
        out.gain.exponentialRampToValueAtTime(0.0001, t + 0.8)
        for (const n of nodes) n.stop(t + 0.9)
      },
    }
  }
}
