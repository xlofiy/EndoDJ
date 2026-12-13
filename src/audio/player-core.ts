import { PitchShifter, pitchRatio } from './pitch-shift';

/**
 * Sample-accurate deck playback core. Runs inside the AudioWorklet (deck-processor.ts),
 * kept free of worklet globals so it can be unit-tested.
 *
 * Positions are in *source* frames (frames of the loaded track, at its own sample rate).
 */

/** a scheduled start runs at full speed at once (a speed ramp would bend its first beat) and fades in over this many frames against a click */
const START_FADE = 64;

export interface LoopRegion {
  start: number; // source frames
  end: number; // source frames, > start
}

export class PlayerCore {
  channels: Float32Array[] = [];
  /** source sample rate / output sample rate */
  private srcRatio = 1;
  length = 0;

  position = 0;
  playing = false;
  /** user tempo factor (1 = original speed). */
  tempo = 1;
  /** temporary additive rate offset from jog-bend / nudge. */
  bend = 0;
  /** While scratching, the platter speed in "rate" units replaces normal playback. */
  scratching = false;
  scratchRate = 0;
  loop: LoopRegion | null = null;
  /** key shift in semitones (independent of tempo) */
  keyShift = 0;
  /** key lock / master tempo: tempo changes do not change the pitch */
  keyLock = false;
  private shifter: PitchShifter | null = null;

  /** beat grid in source frames (`beat` 0 = none): the key shifter locks its grains to it */
  grid = { first: 0, beat: 0 };
  /** scheduled start: output frame (AudioContext frame) until which a playing deck stays silent at `position` */
  private holdUntil: number | null = null;
  /** the position jumped (seek, loop wrap): the key shifter may re-lock to the beat at once */
  private jumped = false;
  private fadeIn = 0;
  private beats = new Float64Array(128);

  /** the rate actually applied this frame (smoothed). */
  private currentRate = 0;
  /** reaching end-of-track sets this so the main thread can react */
  ended = false;

  load(channels: Float32Array[], srcSampleRate: number, outSampleRate: number): void {
    this.channels = channels;
    this.length = channels.length ? channels[0].length : 0;
    this.srcRatio = srcSampleRate / outSampleRate;
    if (!this.shifter) this.shifter = new PitchShifter(outSampleRate);
    this.shifter.reset();
    this.position = 0;
    this.playing = false;
    this.loop = null;
    this.currentRate = 0;
    this.ended = false;
    this.scratching = false;
    this.bend = 0;
    this.grid = { first: 0, beat: 0 };
    this.holdUntil = null;
  }

  unload(): void {
    this.load([], 44100, 44100);
  }

  seek(frame: number): void {
    this.position = Math.max(0, Math.min(frame, Math.max(0, this.length - 1)));
    this.jumped = true;
    this.ended = false;
  }

  private playRate(): number {
    return (this.tempo + this.bend) * this.srcRatio;
  }

  /** output frames per beat at the steady tempo (a jog bend / nudge is temporary) */
  private beatOut(): number {
    const r = Math.abs(this.tempo * this.srcRatio);
    return this.grid.beat > 0 && r > 0 ? this.grid.beat / r : 0;
  }

  /** delay (output frames) between rendering a source frame and hearing it: the key shifter's */
  get latency(): number {
    return this.shifter ? this.shifter.delayFor(pitchRatio(this.keyShift, this.tempo, this.keyLock), this.beatOut()) : 0;
  }

  private pitch(): number {
    return pitchRatio(this.keyShift, this.tempo + this.bend, this.keyLock);
  }

  /**
   * Start playing so that source frame `frame` is heard at output frame `at` (sample-accurate):
   * rendering starts early by the key shifter's delay. Started late, it catches up by advancing the position.
   */
  playAt(frame: number, at: number): void {
    this.seek(frame);
    this.playing = true;
    this.ended = false;
    this.holdUntil = at - this.latency;
  }

  stop(): void {
    this.playing = false;
    this.holdUntil = null;
  }

  /** Target rate in source frames per output frame. */
  targetRate(): number {
    if (this.scratching) return this.scratchRate * this.srcRatio;
    if (!this.playing) return 0;
    return (this.tempo + this.bend) * this.srcRatio;
  }

  private read(ch: Float32Array, pos: number): number {
    // 4-point, 3rd-order Hermite interpolation
    const i = Math.floor(pos);
    const t = pos - i;
    const n = ch.length;
    const xm1 = i - 1 >= 0 && i - 1 < n ? ch[i - 1] : 0;
    const x0 = i >= 0 && i < n ? ch[i] : 0;
    const x1 = i + 1 >= 0 && i + 1 < n ? ch[i + 1] : 0;
    const x2 = i + 2 >= 0 && i + 2 < n ? ch[i + 2] : 0;
    const c1 = 0.5 * (x1 - xm1);
    const c2 = xm1 - 2.5 * x0 + 2 * x1 - 0.5 * x2;
    const c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
    return ((c3 * t + c2) * t + c1) * t + x0;
  }

  /**
   * Render `frames` frames into the output channels (1 or 2).
   * @param smoothing 0..1 per-frame approach factor toward the target rate
   *   (lower = more "platter inertia"). Normal play uses fast smoothing; scratching slower.
   */
  process(outL: Float32Array, outR: Float32Array | null, frames: number, now = 0): void {
    const hasAudio = this.length > 0;
    const left = this.channels[0];
    const right = this.channels.length > 1 ? this.channels[1] : this.channels[0];
    let target = this.targetRate();
    const silent = this.currentRate === 0; // nothing was playing at block start
    const smoothing = this.scratching ? 0.02 : 0.01;
    if (this.beats.length < frames) this.beats = new Float64Array(frames);
    const beats = this.beats;
    const g = this.grid;
    for (let f = 0; f < frames; f++) {
      beats[f] = g.beat > 0 ? (this.position - g.first) / g.beat : 0;
      if (this.holdUntil !== null) {
        if (!this.playing) this.holdUntil = null;
        else if (now + f < this.holdUntil) {
          outL[f] = 0;
          if (outR) outR[f] = 0;
          continue;
        } else {
          // started (late by now + f - holdUntil frames: catch up)
          this.position = Math.min(this.length, this.position + (now + f - this.holdUntil) * this.playRate());
          this.holdUntil = null;
          target = this.targetRate();
          this.currentRate = target;
          this.fadeIn = START_FADE;
          beats[f] = g.beat > 0 ? (this.position - g.first) / g.beat : 0;
        }
      }
      this.currentRate += (target - this.currentRate) * smoothing;
      if (Math.abs(this.currentRate - target) < 1e-6) this.currentRate = target;
      if (!hasAudio || this.currentRate === 0) {
        outL[f] = 0;
        if (outR) outR[f] = 0;
        continue;
      }
      const pos = this.position;
      if (pos >= 0 && pos < this.length) {
        const fade = this.fadeIn > 0 ? 1 - this.fadeIn-- / START_FADE : 1;
        outL[f] = this.read(left, pos) * fade;
        if (outR) outR[f] = this.read(right, pos) * fade;
      } else {
        outL[f] = 0;
        if (outR) outR[f] = 0;
      }
      let next = pos + this.currentRate;
      const loop = this.loop;
      if (loop && loop.end > loop.start) {
        const len = loop.end - loop.start;
        if (this.currentRate > 0 && pos < loop.end && next >= loop.end) {
          next -= len;
          this.jumped = true;
        } else if (this.currentRate < 0 && pos >= loop.start && next < loop.start) {
          next += len;
          this.jumped = true;
        }
      }
      if (next < 0) next = 0;
      if (next >= this.length) {
        next = this.length;
        if (this.playing && !this.scratching) {
          this.playing = false;
          this.ended = true;
        }
      }
      this.position = next;
    }
    if (this.shifter && hasAudio) {
      // scratching always sounds like vinyl: no key processing while the platter is held
      const ratio = this.scratching ? 1 : this.pitch();
      const beatOut = this.beatOut();
      const steady = this.scratching ? 1 : pitchRatio(this.keyShift, this.tempo, this.keyLock);
      // the shifter re-locks at once when nothing was playing or the position jumped (seek, loop wrap in this block)
      this.shifter.process(outL, outR, frames, ratio, beatOut > 0 ? beats : null, beatOut, steady, silent ? 2 : this.jumped ? 1 : 0);
      this.jumped = false;
    }
  }

  /** Current rate (source frames per output frame), useful for UI extrapolation. */
  get rate(): number {
    return this.currentRate;
  }
}
