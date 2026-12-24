/**
 * Where the visuals get their sound from: the master analyser (main window), or frames sent from
 * the main window (the visuals window on a second monitor) or computed offline (video capture).
 */
export interface VizSource {
  readonly sampleRate: number;
  /** byte spectrum, analyser style (0…255 per bin) */
  getFreq(out: Uint8Array<ArrayBuffer>): void;
  /** time-domain samples (-1…1) */
  getWave(out: Float32Array<ArrayBuffer>): void;
  readonly bins: number;
  readonly waveSize: number;
}

export class AnalyserSource implements VizSource {
  constructor(private analyser: AnalyserNode) {}
  get sampleRate(): number {
    return this.analyser.context.sampleRate;
  }
  get bins(): number {
    return this.analyser.frequencyBinCount;
  }
  get waveSize(): number {
    return this.analyser.fftSize;
  }
  getFreq(out: Uint8Array<ArrayBuffer>): void {
    this.analyser.getByteFrequencyData(out);
  }
  getWave(out: Float32Array<ArrayBuffer>): void {
    this.analyser.getFloatTimeDomainData(out);
  }
}

/** Holds the latest frame pushed in from elsewhere. */
export class FeedSource implements VizSource {
  readonly freq: Uint8Array<ArrayBuffer>;
  readonly wave: Float32Array<ArrayBuffer>;
  constructor(
    readonly sampleRate: number,
    readonly bins = 512,
    readonly waveSize = 1024,
  ) {
    this.freq = new Uint8Array(bins);
    this.wave = new Float32Array(waveSize);
  }
  push(freq: ArrayLike<number>, wave: ArrayLike<number>): void {
    this.freq.set(freq.length > this.bins ? Array.prototype.slice.call(freq, 0, this.bins) : freq);
    this.wave.set(wave.length > this.waveSize ? Array.prototype.slice.call(wave, 0, this.waveSize) : wave);
  }
  getFreq(out: Uint8Array<ArrayBuffer>): void {
    out.set(this.freq.subarray(0, out.length));
  }
  getWave(out: Float32Array<ArrayBuffer>): void {
    out.set(this.wave.subarray(0, out.length));
  }
}
