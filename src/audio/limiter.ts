/**
 * Look-ahead peak limiter for the master output (pure; runs in the AudioWorklet, unit-tested).
 * Delays the audio by `lookahead`, so the gain is already down when a peak arrives:
 *  1. needed gain per frame: ceiling / peak (≤ 1),
 *  2. minimum over the look-ahead window (exact, monotonic deque), released exponentially,
 *  3. averaged over the window (a smooth ramp down instead of a step).
 * Every averaged value is ≤ the needed gain of each peak inside its window, so no output sample exceeds the ceiling.
 * The DynamicsCompressor in front of it let +5.8 dBFS through (2 ms attack, auto make-up gain).
 */
export class PeakLimiter {
  private readonly d: number;
  private readonly delayL: Float32Array;
  private readonly delayR: Float32Array;
  private readonly box: Float64Array;
  private readonly dqVal: Float64Array;
  private readonly dqIdx: Float64Array;
  private head = 0;
  private tail = 0;
  private n = 0;
  private sum: number;
  private held = 1;
  private readonly rel: number;
  /** smallest gain applied since the last read (for a meter) */
  minGain = 1;

  constructor(
    sampleRate: number,
    private readonly ceiling = 0.891, // -1 dBFS: headroom for inter-sample peaks
    lookaheadSec = 0.0015,
    releaseSec = 0.08,
  ) {
    this.d = Math.max(1, Math.round(lookaheadSec * sampleRate));
    this.delayL = new Float32Array(this.d);
    this.delayR = new Float32Array(this.d);
    this.box = new Float64Array(this.d).fill(1);
    this.sum = this.d;
    this.dqVal = new Float64Array(this.d + 2);
    this.dqIdx = new Float64Array(this.d + 2);
    this.rel = 1 - Math.exp(-1 / (releaseSec * sampleRate));
  }

  /** latency in frames */
  get latency(): number {
    return this.d;
  }

  /** In place. `r` null: mono. */
  process(l: Float32Array, r: Float32Array | null, frames: number): void {
    const d = this.d;
    const cap = d + 2; // ring size: one more than the d + 1 entries, so full ≠ empty
    for (let i = 0; i < frames; i++) {
      const xl = l[i];
      const xr = r ? r[i] : 0;
      const p = Math.max(Math.abs(xl), Math.abs(xr));
      const need = p > this.ceiling ? this.ceiling / p : 1;
      const n = this.n++;
      // window minimum of `need` over the last d + 1 frames (evict first: the deque holds at most d + 1)
      if (this.head !== this.tail && this.dqIdx[this.head] <= n - d - 1) this.head = (this.head + 1) % cap;
      while (this.head !== this.tail && this.dqVal[(this.tail + cap - 1) % cap] >= need) this.tail = (this.tail + cap - 1) % cap;
      this.dqVal[this.tail] = need;
      this.dqIdx[this.tail] = n;
      this.tail = (this.tail + 1) % cap;
      const m = this.dqVal[this.head];
      // down at once, up with the release
      this.held = m < this.held ? m : this.held + (m - this.held) * this.rel;
      const k = n % d;
      this.sum += this.held - this.box[k];
      this.box[k] = this.held;
      const g = Math.min(1, this.sum / d);
      if (g < this.minGain) this.minGain = g;
      l[i] = this.delayL[k] * g;
      this.delayL[k] = xl;
      if (r) {
        r[i] = this.delayR[k] * g;
        this.delayR[k] = xr;
      }
    }
  }
}
