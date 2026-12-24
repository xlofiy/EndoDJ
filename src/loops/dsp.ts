/**
 * Tiny offline synthesis toolkit (pure TypeScript, no Web Audio) used to render the
 * Loop Lab's built-in loops and sound effects. Everything is deterministic (seeded noise),
 * so a loop sounds identical on every machine and nothing has to be downloaded.
 */

export const TAU = Math.PI * 2;

/** Deterministic PRNG (mulberry32) → white noise in [-1, 1]. */
export function noise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

export function midiToHz(n: number): number {
  return 440 * Math.pow(2, (n - 69) / 12);
}

/** Topology-preserving-transform state-variable filter (stable at any cutoff/resonance). */
export class SVF {
  private ic1 = 0;
  private ic2 = 0;
  private g = 0;
  private k = 0;
  constructor(private sr: number) {}
  set(cutoff: number, q: number): void {
    const fc = Math.min(Math.max(cutoff, 10), this.sr * 0.45);
    this.g = Math.tan((Math.PI * fc) / this.sr);
    this.k = 1 / Math.max(0.05, q);
  }
  /** returns [low, band, high] */
  process(x: number): [number, number, number] {
    const { g, k } = this;
    const a1 = 1 / (1 + g * (g + k));
    const v3 = x - this.ic2;
    const v1 = a1 * this.ic1 + g * a1 * v3;
    const v2 = this.ic2 + g * v1;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return [v2, v1, x - k * v1 - v2];
  }
}

export function softClip(x: number, drive = 1): number {
  return Math.tanh(x * drive);
}

/** Reduce bit depth (hyperpop / scene crunch). */
export function crush(x: number, bits: number): number {
  const s = Math.pow(2, bits - 1);
  return Math.round(x * s) / s;
}

/** Naive (aliasing) oscillators: fine for noise-like metal; the synth voices use the PolyBLEP versions below. */
export function saw(phase: number): number {
  return 2 * (phase - Math.floor(phase + 0.5));
}
export function square(phase: number, pw = 0.5): number {
  return phase - Math.floor(phase) < pw ? 1 : -1;
}
export function tri(phase: number): number {
  const p = phase - Math.floor(phase);
  return 4 * Math.abs(p - 0.5) - 1;
}

/** PolyBLEP residual: smooths the step of a band-limited oscillator (t = phase in [0,1), dt = freq / sr). */
function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}
/** Band-limited saw (same shape as `saw`, falling edge smoothed). */
export function sawBL(phase: number, dt: number): number {
  const t = phase - Math.floor(phase);
  return 2 * t - 1 - blep(t, dt);
}
/** Band-limited pulse. */
export function squareBL(phase: number, dt: number, pw = 0.5): number {
  const t = phase - Math.floor(phase);
  let t2 = t + 1 - pw;
  t2 -= Math.floor(t2);
  return (t < pw ? 1 : -1) + blep(t, dt) - blep(t2, dt);
}

/** Bus-processing biquads and level tools (shared render path, see catalog.renderLoop). */
export function peakingCoeffs(sr: number, f0: number, q: number, gainDb: number): number[] {
  const A = Math.pow(10, gainDb / 40);
  const w = (TAU * f0) / sr;
  const al = Math.sin(w) / (2 * q);
  const a0 = 1 + al / A;
  const c = Math.cos(w);
  return [(1 + al * A) / a0, (-2 * c) / a0, (1 - al * A) / a0, (-2 * c) / a0, (1 - al / A) / a0];
}
export function highpassCoeffs(sr: number, f0: number, q = 0.707): number[] {
  const w = (TAU * f0) / sr;
  const al = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  const a0 = 1 + al;
  return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0];
}
/** Run a biquad ([b0,b1,b2,a1,a2]) in place; `passes` 2 on a wrapping loop carries the state across the seam. */
export function biquad(x: Float32Array, k: number[], passes = 1): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let p = 0; p < passes; p++)
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      const y = k[0] * v + k[1] * x1 + k[2] * x2 - k[3] * y1 - k[4] * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y;
      if (p === passes - 1) x[i] = y;
    }
}
/** Peak level after 4x cubic oversampling (what a DAC / codec can reach). */
export function truePeak(chs: Float32Array[]): number {
  let m = 0;
  for (const x of chs) for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  let tp = m;
  for (const x of chs)
    for (let i = 1; i < x.length - 2; i++) {
      if (Math.abs(x[i]) < m * 0.5 && Math.abs(x[i + 1]) < m * 0.5) continue;
      const y0 = x[i - 1], y1 = x[i], y2 = x[i + 1], y3 = x[i + 2];
      for (let f = 1; f < 4; f++) {
        const t = f / 4;
        tp = Math.max(tp, Math.abs(y1 + 0.5 * t * (y2 - y0 + t * (2 * y0 - 5 * y1 + 4 * y2 - y3 + t * (3 * (y1 - y2) + y3 - y0)))));
      }
    }
  return tp;
}
/** Short fade in / longer fade out for one-shot voices: no clicks at the start or the truncated tail. */
function edge(i: number, n: number, sr: number): number {
  return Math.min(1, i / (0.0006 * sr)) * Math.min(1, (n - i) / (0.004 * sr));
}

/** A stereo render target that wraps sounds past the end back to the start (seamless loops). */
export class Canvas {
  readonly L: Float32Array;
  readonly R: Float32Array;
  constructor(
    readonly sr: number,
    readonly length: number,
    readonly wrap: boolean,
  ) {
    this.L = new Float32Array(length);
    this.R = new Float32Array(length);
  }
  add(i: number, l: number, r = l): void {
    if (i < 0) return;
    if (i >= this.length) {
      if (!this.wrap) return;
      i %= this.length;
    }
    this.L[i] += l;
    this.R[i] += r;
  }
  /** Normalise to a peak level (default -1 dBFS). */
  normalize(peak = 0.89): void {
    let m = 0;
    for (let i = 0; i < this.length; i++) m = Math.max(m, Math.abs(this.L[i]), Math.abs(this.R[i]));
    if (m < 1e-9) return;
    const k = peak / m;
    for (let i = 0; i < this.length; i++) {
      this.L[i] *= k;
      this.R[i] *= k;
    }
  }
}

// ------------------------------------------------------------------ instruments

export interface KickOpts {
  f0?: number; // start pitch Hz
  f1?: number; // end pitch Hz
  sweep?: number; // pitch sweep time constant (s)
  decay?: number; // amplitude decay (s)
  drive?: number;
  click?: number;
  gain?: number;
}

export function kick(c: Canvas, t: number, o: KickOpts = {}): void {
  const { f0 = 160, f1 = 48, sweep = 0.035, decay = 0.28, drive = 1.5, click = 0.3, gain = 1 } = o;
  const start = Math.round(t * c.sr);
  const n = Math.round(decay * 5 * c.sr);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const s = i / c.sr;
    const f = f1 + (f0 - f1) * Math.exp(-s / sweep);
    phase += f / c.sr;
    const env = Math.exp(-s / decay);
    let x = Math.sin(TAU * phase) * env;
    // beater click: a short 2.4 kHz tick (the old +/- alternating sample was a full-scale 22 kHz spike)
    x += click * 0.5 * Math.sin(TAU * 2400 * s) * Math.exp(-s / 0.0018);
    const y = softClip(x, drive) * gain * edge(i, n, c.sr);
    c.add(start + i, y);
  }
}

export function snare(c: Canvas, t: number, seed: number, o: { tone?: number; decay?: number; gain?: number; bright?: number } = {}): void {
  const { tone = 190, decay = 0.13, gain = 0.8, bright = 2500 } = o;
  const rnd = noise(seed);
  const f = new SVF(c.sr);
  f.set(bright, 0.8);
  const start = Math.round(t * c.sr);
  const n = Math.round(decay * 5 * c.sr);
  for (let i = 0; i < n; i++) {
    const s = i / c.sr;
    const body = Math.sin(TAU * tone * s) * Math.exp(-s / 0.04) * 0.6;
    const [, band, high] = f.process(rnd());
    const nz = (band + high * 0.5) * Math.exp(-s / decay);
    c.add(start + i, (body + nz) * gain * edge(i, n, c.sr));
  }
}

/** Hand clap: 3 quick noise bursts + tail. */
export function clap(c: Canvas, t: number, seed: number, gain = 0.8): void {
  const rnd = noise(seed);
  const f = new SVF(c.sr);
  f.set(1400, 1.2);
  const start = Math.round(t * c.sr);
  const n = Math.round(0.35 * c.sr);
  for (let i = 0; i < n; i++) {
    const s = i / c.sr;
    let env = Math.exp(-s / 0.09);
    for (const off of [0, 0.011, 0.022]) if (s >= off && s < off + 0.01) env += Math.exp(-(s - off) / 0.004);
    const [, band] = f.process(rnd());
    const e = edge(i, n, c.sr);
    c.add(start + i, band * env * gain * 1.6 * e, band * env * gain * 1.4 * e);
  }
}

export function hat(c: Canvas, t: number, seed: number, o: { decay?: number; gain?: number; pan?: number } = {}): void {
  const { decay = 0.03, gain = 0.35, pan = 0 } = o;
  const rnd = noise(seed);
  const f = new SVF(c.sr);
  f.set(8000, 0.7);
  const lp = new SVF(c.sr);
  lp.set(13000, 0.6); // tame the >15 kHz sizzle of raw white noise
  const start = Math.round(t * c.sr);
  const n = Math.round(decay * 6 * c.sr);
  for (let i = 0; i < n; i++) {
    const [, , high] = f.process(rnd());
    const v = lp.process(high)[0] * Math.exp(-i / (decay * c.sr)) * gain * edge(i, n, c.sr);
    c.add(start + i, v * (1 - pan * 0.5), v * (1 + pan * 0.5));
  }
}

/** Ride / crash-ish metallic noise. */
export function cymbal(c: Canvas, t: number, seed: number, decay = 0.6, gain = 0.25): void {
  const rnd = noise(seed);
  const f = new SVF(c.sr);
  f.set(6000, 0.5);
  const lp = new SVF(c.sr);
  lp.set(12000, 0.6); // the square-ring-mod metal aliases above this; keeps the wash silky
  const start = Math.round(t * c.sr);
  const n = Math.round(decay * 5 * c.sr);
  for (let i = 0; i < n; i++) {
    const s = i / c.sr;
    const metal = square(5170 * s) * square(7230 * s) * 0.3;
    const [, band, high] = f.process(rnd() + metal);
    const v = lp.process(band * 0.4 + high)[0] * Math.exp(-s / decay) * gain * edge(i, n, c.sr);
    c.add(start + i, v, v * 0.9);
  }
}

export interface SynthNote {
  t: number; // start time (s)
  dur: number; // seconds
  note: number; // MIDI note
  vel?: number;
  slide?: number; // glide from this MIDI note (acid slides / 808 glides)
  accent?: boolean;
}

export interface VoiceOpts {
  wave: 'saw' | 'square' | 'sine' | 'tri' | 'supersaw' | 'pulse';
  cutoff: number;
  res?: number;
  envMod?: number; // filter envelope amount (Hz)
  envDecay?: number; // s
  attack?: number;
  release?: number;
  gain?: number;
  drive?: number;
  detune?: number; // cents, for supersaw / hoover
  voices?: number;
  bits?: number; // bitcrush
  glide?: number; // s
  pump?: { beat: number; depth: number }; // sidechain duck every `beat` seconds
  width?: number; // stereo spread 0..1
  vibrato?: number; // semitones
}

/** Render a monophonic or chord part with a resonant filter + envelopes. */
export function synth(c: Canvas, notes: SynthNote[], o: VoiceOpts, seed = 1): void {
  const rnd = noise(seed);
  const voices = o.wave === 'supersaw' ? (o.voices ?? 7) : o.wave === 'pulse' ? 2 : 1;
  for (const nt of notes) {
    const fl = new SVF(c.sr);
    const fr = new SVF(c.sr);
    const start = Math.round(nt.t * c.sr);
    const rel = o.release ?? 0.05;
    const n = Math.round((nt.dur + rel) * c.sr);
    const phases = Array.from({ length: voices }, () => (rnd() + 1) / 2);
    const vel = nt.vel ?? 1;
    const accent = nt.accent ? 1.6 : 1;
    for (let i = 0; i < n; i++) {
      const s = i / c.sr;
      const glideT = o.glide ?? 0.06;
      const pitch = nt.slide !== undefined ? nt.note + (nt.slide - nt.note) * Math.exp(-s / glideT) : nt.note;
      const vib = o.vibrato ? o.vibrato * Math.sin(TAU * 5.5 * s) * Math.min(1, s / 0.2) : 0;
      const f = midiToHz(pitch + vib);
      let l = 0;
      let r = 0;
      for (let v = 0; v < voices; v++) {
        const spread = voices > 1 ? (v / (voices - 1)) * 2 - 1 : 0;
        const det = Math.pow(2, ((o.detune ?? 0) * spread) / 1200);
        const dt = Math.min(0.45, (f * det) / c.sr);
        phases[v] += dt;
        const p = phases[v];
        let x: number;
        switch (o.wave) {
          case 'square':
            x = squareBL(p, dt);
            break;
          case 'pulse':
            x = squareBL(p, dt, 0.25 + 0.2 * Math.sin(TAU * 0.7 * s + v));
            break;
          case 'sine':
            x = Math.sin(TAU * p);
            break;
          case 'tri':
            x = tri(p);
            break;
          default:
            x = sawBL(p, dt);
        }
        const pan = spread * (o.width ?? 0.6);
        l += x * (1 - pan) / voices;
        r += x * (1 + pan) / voices;
      }
      const fenv = Math.exp(-s / (o.envDecay ?? 0.15));
      const cutoff = o.cutoff + (o.envMod ?? 0) * fenv * accent;
      fl.set(cutoff, o.res ?? 0.8);
      fr.set(cutoff, o.res ?? 0.8);
      let yl = fl.process(l)[0];
      let yr = fr.process(r)[0];
      const att = o.attack ?? 0.003;
      let amp = s < att ? s / att : 1;
      if (s > nt.dur) amp *= Math.max(0, 1 - (s - nt.dur) / rel);
      amp *= vel * (nt.accent ? 1.2 : 1) * (o.gain ?? 0.5);
      if (o.pump) {
        const ph = ((nt.t + s) % o.pump.beat) / o.pump.beat;
        // 1 ms ramp into the duck: an instant gain step on every beat clicks
        amp *= 1 - o.pump.depth * Math.exp(-ph * 6) * Math.min(1, (ph * o.pump.beat) / 0.001);
      }
      if (o.drive) {
        yl = softClip(yl, o.drive);
        yr = softClip(yr, o.drive);
      }
      if (o.bits) {
        yl = crush(yl, o.bits);
        yr = crush(yr, o.bits);
      }
      c.add(start + i, yl * amp, yr * amp);
    }
  }
}

/** Filtered noise sweep (risers, downlifters, wind). */
export function sweep(
  c: Canvas,
  t: number,
  dur: number,
  seed: number,
  o: { from: number; to: number; gainFrom?: number; gainTo?: number; res?: number },
): void {
  const rnd = noise(seed);
  const f = new SVF(c.sr);
  const start = Math.round(t * c.sr);
  const n = Math.round(dur * c.sr);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    f.set(o.from * Math.pow(o.to / o.from, p), o.res ?? 2);
    const [, band] = f.process(rnd());
    const g = (o.gainFrom ?? 0.1) + ((o.gainTo ?? 1) - (o.gainFrom ?? 0.1)) * p;
    c.add(start + i, band * g, band * g * 0.95);
  }
}

/**
 * Variable-speed playback (tape stop, backspin, rewind): reads `src` with a moving playhead and writes `out`.
 * `rate(i)` is the playhead speed at output sample i (1 = normal, 0 = stopped, negative = backwards).
 * Cubic interpolation; reading outside `src` gives silence. Feed it material band-limited to sr / (2 * max |rate|).
 */
export function varispeed(src: Float32Array, out: Float32Array, rate: (i: number) => number, start = 0): void {
  const at = (k: number): number => (k >= 0 && k < src.length ? src[k] : 0);
  let pos = start;
  for (let i = 0; i < out.length; i++) {
    const k = Math.floor(pos);
    const t = pos - k;
    const y0 = at(k - 1), y1 = at(k), y2 = at(k + 1), y3 = at(k + 2);
    out[i] = y1 + 0.5 * t * (y2 - y0 + t * (2 * y0 - 5 * y1 + 4 * y2 - y3 + t * (3 * (y1 - y2) + y3 - y0)));
    pos += rate(i);
  }
}

/**
 * Small stereo room / hall (Freeverb-style: 4 damped combs + 2 allpasses per side) added to the canvas.
 * `size` 0..1 sets the decay, `mix` the wet level. Wrapping canvases run it twice so the tail carries over the seam.
 */
export function reverb(c: Canvas, o: { size?: number; damp?: number; mix?: number } = {}): void {
  const { size = 0.7, damp = 0.35, mix = 0.25 } = o;
  const scale = c.sr / 44100;
  const fb = 0.7 + 0.28 * size;
  const wet = [new Float32Array(c.length), new Float32Array(c.length)];
  [c.L, c.R].forEach((x, ch) => {
    const spread = ch * 23;
    const combs = [1116, 1188, 1277, 1356].map((d) => ({ buf: new Float32Array(Math.round((d + spread) * scale)), i: 0, lp: 0 }));
    const aps = [556, 441].map((d) => ({ buf: new Float32Array(Math.round((d + spread) * scale)), i: 0 }));
    const y = wet[ch];
    for (let pass = 0; pass < (c.wrap ? 2 : 1); pass++)
      for (let n = 0; n < c.length; n++) {
        const inp = x[n] * 0.25;
        let acc = 0;
        for (const cb of combs) {
          const out = cb.buf[cb.i];
          cb.lp = out * (1 - damp) + cb.lp * damp;
          cb.buf[cb.i] = inp + cb.lp * fb;
          cb.i = (cb.i + 1) % cb.buf.length;
          acc += out;
        }
        for (const ap of aps) {
          const b = ap.buf[ap.i];
          ap.buf[ap.i] = acc + b * 0.5;
          ap.i = (ap.i + 1) % ap.buf.length;
          acc = b - acc;
        }
        y[n] = acc;
      }
  });
  for (let n = 0; n < c.length; n++) {
    c.L[n] += wet[0][n] * mix;
    c.R[n] += wet[1][n] * mix;
  }
}

/** Ping-pong echo added to the canvas (dub chords, throws). Wrapping canvases carry the repeats over the seam. */
export function echo(c: Canvas, time: number, feedback: number, mix: number): void {
  const d = Math.max(1, Math.min(c.length - 1, Math.round(time * c.sr)));
  const n = c.length;
  const wl = new Float32Array(n);
  const wr = new Float32Array(n);
  for (let pass = 0; pass < (c.wrap ? 3 : 1); pass++)
    for (let i = 0; i < n; i++) {
      const j = i - d < 0 ? (c.wrap ? i - d + n : -1) : i - d;
      if (j < 0) continue;
      wl[i] = feedback * ((c.L[j] + c.R[j]) * 0.5 + wr[j]);
      wr[i] = feedback * wl[j];
    }
  for (let i = 0; i < n; i++) {
    c.L[i] += wl[i] * mix;
    c.R[i] += wr[i] * mix;
  }
}
