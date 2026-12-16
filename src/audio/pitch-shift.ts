/**
 * Real-time pitch shifter (two crossfaded read heads on a short delay line). Changes key
 * without changing tempo: used for key shift / key sync and for key lock (master tempo).
 *
 * Beat lock: with a beat grid, the grain sweep is tied to the track's beat position so that every
 * beat (and off-beat) passes through one read head at full weight, always with the same delay
 * (`latency`). A free-running sweep would delay each kick by a different 0…grain ms, so a shifted
 * deck's kicks would wander ±12 ms or more against the other deck (measured in the Automix beta test).
 *
 * shortcut: granular delay-line shifting adds slight phasing on long sustained sounds, and shifting up leaves faint ghost
 * copies of each transient (strongest copy measured -28 dB at +2, -21 dB at +3, -11 dB at +5 semitones; none shifting
 * down). A shorter crossfade between the heads removes them but raises sidebands on tones (-42 → -26 dB at +5), so Automix
 * keeps its key shifts within -5…+2 (`harmonicShift`). Upgrade to WSOLA or a phase vocoder for studio-quality key lock.
 */

/** grain length without a beat grid, and the target length for beat-locked grains */
const WINDOW_SEC = 0.05;
/** shorter beat-locked grains sound buzzy: below this the sweep spans several beats instead */
const MIN_LOCK_SEC = 0.008;

/**
 * Beat-locked grain: sweep cycles per beat (an integer, or 1/n = one cycle per n beats); 0 = no lock.
 * The grain length is then |1 - ratio| · beatOut / q output frames, which makes the sweep give pitch factor `ratio`.
 * (Returns a number, not an object: it runs once per audio block.)
 * @param beatOut output frames per beat
 */
export function beatLockCycles(ratio: number, beatOut: number, sampleRate: number): number {
  const sweep = Math.abs(1 - ratio) * beatOut; // how far the grain delay moves per beat
  if (!(sweep > 0) || !Number.isFinite(sweep)) return 0;
  const w0 = WINDOW_SEC * sampleRate;
  const minW = MIN_LOCK_SEC * sampleRate;
  const q = sweep >= 1.5 * w0 ? Math.round(sweep / w0) : 1;
  return sweep / q < minW ? 1 / Math.ceil(minW / sweep) : q;
}

export class PitchShifter {
  private readonly w0: number;
  private readonly bufL: Float32Array;
  private readonly bufR: Float32Array;
  private write = 0;
  private phase = 0; // 0..1 position of read head A within the grain window
  private w: number; // grain length (frames), gliding to the target
  private mix = 0; // 0 = dry (bypass), 1 = shifted; ramps to avoid clicks
  /** output delay (frames) of the shifted signal's beats; 0 while bypassed */
  latency = 0;

  constructor(private readonly sampleRate: number) {
    this.w0 = Math.max(64, Math.round(sampleRate * WINDOW_SEC));
    this.w = this.w0;
    // read heads reach 1 + grain frames back; beat-locked grains are at most 1.5 × WINDOW_SEC (see beatLockCycles)
    const len = Math.ceil(this.w0 * 3.2);
    this.bufL = new Float32Array(len);
    this.bufR = new Float32Array(len);
  }

  /** Delay (output frames) the shifter will add for these settings (what `latency` becomes). */
  delayFor(ratio: number, beatOut = 0): number {
    if (Math.abs(ratio - 1) <= 1e-4) return 0;
    const q = beatOut > 0 ? beatLockCycles(ratio, beatOut, this.sampleRate) : 0;
    return 1 + (q ? (Math.abs(1 - ratio) * beatOut) / q : this.w0) / 2;
  }

  private read(buf: Float32Array, delay: number): number {
    const len = buf.length;
    let pos = this.write - delay;
    while (pos < 0) pos += len;
    const i = Math.floor(pos);
    const t = pos - i;
    return buf[i % len] * (1 - t) + buf[(i + 1) % len] * t;
  }

  /**
   * Process a block in place.
   * @param ratio pitch factor (2 = one octave up, 1 = unchanged → passes the signal through)
   * @param beats beat position (in the track's grid) of each input frame, or null without a grid
   * @param beatOut output frames per beat (with `beats`), at the steady playback rate
   * @param lockRatio the steady pitch factor (without a temporary jog bend / nudge) the grain is sized for
   * @param snap jump straight onto the beat lock instead of gliding: 1 = the source jumped (seek, loop: the jump is
   *   heard anyway), 2 = also the grain size (the input is silent: deck paused / waiting to start)
   */
  process(L: Float32Array, R: Float32Array | null, frames: number, ratio: number, beats: Float64Array | null = null, beatOut = 0, lockRatio = ratio, snap = 0): void {
    const active = Math.abs(ratio - 1) > 1e-4;
    const q = active && beats && beatOut > 0 ? beatLockCycles(lockRatio, beatOut, this.sampleRate) : 0;
    const Wt = q ? (Math.abs(1 - lockRatio) * beatOut) / q : this.w0;
    // nothing audible from the shifter yet: take the new grain at once; otherwise glide to it (a jump would click)
    if (snap === 2 || this.mix === 0) this.w = Wt;
    const len = this.bufL.length;
    // beat lock: phase = frac(phi0 + dir·q·beat). A beat written at frame t_k is heard through head A at the frame t where
    // t - (1 + phase·W) = t_k; with q·W = |1 - ratio|·beatOut that phase is fixed, and phi0 makes it ½: full weight,
    // delay 1 + W/2, head B silent (shifting up, head B still passes two faint fixed copies, -27 dB at +2.5 semitones).
    // The phase follows that target through a slow, rate-limited correction, so tempo changes and nudges never jump it.
    const qd = (lockRatio > 1 ? -1 : 1) * q;
    const phi0 = q ? 0.5 - (qd * (1 + Wt / 2)) / beatOut : 0;
    const jump = snap > 0 || this.mix === 0;
    const mixStep = 1 / (0.01 * this.sampleRate); // 10 ms crossfade into / out of the shifter
    const wGlide = 1 / (0.2 * this.sampleRate);
    for (let f = 0; f < frames; f++) {
      const l = L[f];
      const r = R ? R[f] : l;
      this.bufL[this.write] = l;
      this.bufR[this.write] = r;

      const target = active ? 1 : 0;
      if (this.mix !== target) this.mix = Math.max(0, Math.min(1, this.mix + (target > this.mix ? mixStep : -mixStep)));

      if (this.mix > 0) {
        const W = (this.w += (Wt - this.w) * wGlide);
        this.phase += (1 - ratio) / W; // the grain delay sweeps at 1 - ratio frames per frame: that is the pitch shift
        if (q) {
          const p = phi0 + qd * beats![f];
          let err = p - Math.floor(p) - this.phase;
          err -= Math.round(err);
          // at most ±0.3 % extra pitch while it catches up
          const lim = 0.003 / W;
          this.phase += jump ? err : err > lim ? lim : err < -lim ? -lim : err;
        }
        this.phase -= Math.floor(this.phase);
        const pB = (this.phase + 0.5) % 1;
        // sin² windows on heads half a grain apart always sum to 1
        const gA = Math.sin(Math.PI * this.phase) ** 2;
        const gB = 1 - gA;
        const dA = 1 + this.phase * W;
        const dB = 1 + pB * W;
        const sl = this.read(this.bufL, dA) * gA + this.read(this.bufL, dB) * gB;
        const sr = this.read(this.bufR, dA) * gA + this.read(this.bufR, dB) * gB;
        L[f] = l + (sl - l) * this.mix;
        if (R) R[f] = r + (sr - r) * this.mix;
      }
      this.write = (this.write + 1) % len;
    }
    this.latency = this.mix > 0.5 ? 1 + this.w / 2 : 0;
  }

  reset(): void {
    this.bufL.fill(0);
    this.bufR.fill(0);
    this.phase = 0;
    this.mix = 0;
    this.w = this.w0;
    this.latency = 0;
  }
}

/** Pitch factor for a key shift in semitones, optionally cancelling the tempo's pitch change. */
export function pitchRatio(semitones: number, tempo: number, keyLock: boolean): number {
  const shift = Math.pow(2, semitones / 12);
  const t = Math.abs(tempo);
  return keyLock && t > 0.01 ? shift / t : shift;
}
