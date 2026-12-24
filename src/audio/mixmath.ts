/** Pure mixer / sync math. No Web Audio dependencies so it can be unit-tested. */

export type CrossfaderCurve = 'smooth' | 'linear' | 'sharp';

/**
 * Crossfader gains.
 * @param x position 0 (full deck A) .. 1 (full deck B)
 */
export function crossfaderGains(x: number, curve: CrossfaderCurve): [number, number] {
  x = clamp(x, 0, 1);
  switch (curve) {
    case 'linear':
      return [1 - x, x];
    case 'sharp': {
      // "scratch" curve: both decks at full volume except at the very edges
      const cut = 0.05;
      const a = x >= 1 - cut ? (1 - x) / cut : 1;
      const b = x <= cut ? x / cut : 1;
      return [a, b];
    }
    case 'smooth':
    default:
      // constant power
      return [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)];
  }
}

/** Knob 0..1 → EQ gain in dB, centre (0.5) = 0 dB, full left = kill (-40 dB), full right = +6 dB. */
export function eqKnobToDb(v: number): number {
  v = clamp(v, 0, 1);
  if (Math.abs(v - 0.5) < 0.01) return 0;
  if (v < 0.5) {
    const t = v / 0.5; // 0..1
    // perceptual curve: most of the travel is the useful -12..0 range, last bit is the kill
    return t <= 0.1 ? -40 + (t / 0.1) * 28 : -12 * (1 - (t - 0.1) / 0.9);
  }
  return 6 * ((v - 0.5) / 0.5);
}

/** Trim knob 0..1 → linear gain, centre = 0 dB, range -inf..+12 dB. */
export function trimKnobToGain(v: number): number {
  v = clamp(v, 0, 1);
  if (v <= 0) return 0;
  const db = v < 0.5 ? -40 * (1 - v / 0.5) : 12 * ((v - 0.5) / 0.5);
  return Math.pow(10, db / 20);
}

/** Inverse of trimKnobToGain: the TRIM knob position for a gain in dB (-40 … +12). */
export function trimDbToKnob(db: number): number {
  db = clamp(db, -40, 12);
  return db >= 0 ? 0.5 + (db / 12) * 0.5 : 0.5 * (1 + db / 40);
}

export interface FilterSetting {
  type: 'off' | 'lowpass' | 'highpass';
  frequency: number;
  q: number;
}

/**
 * Colour-FX / filter knob 0..1. Centre (with small dead-zone) = off.
 * Left = low-pass sweeping down, right = high-pass sweeping up.
 */
export function filterKnob(v: number): FilterSetting {
  v = clamp(v, 0, 1);
  const dead = 0.02;
  if (Math.abs(v - 0.5) <= dead) return { type: 'off', frequency: 20000, q: 0.707 };
  if (v < 0.5) {
    const t = (0.5 - dead - v) / (0.5 - dead); // 0..1
    return { type: 'lowpass', frequency: 20000 * Math.pow(60 / 20000, t), q: 0.707 + t * 2 };
  }
  const t = (v - 0.5 - dead) / (0.5 - dead);
  return { type: 'highpass', frequency: 20 * Math.pow(8000 / 20, t), q: 0.707 + t * 2 };
}

/**
 * BiquadFilter settings for the filter knob that do not click. Centre keeps the current type at its pass-through end
 * (in Web Audio a low-pass at Nyquist and a high-pass at 0 Hz are exact pass-throughs): an all-pass there inverted the
 * polarity, so engaging the filter jumped the waveform, and a high-pass engaged from 20 kHz dropped out (-68 dB).
 * `from`: the type changes, so set the frequency to this pass-through value first, then glide to `frequency`.
 */
export function filterNodeSetting(v: number, current: 'lowpass' | 'highpass', nyquist: number): { type: 'lowpass' | 'highpass'; frequency: number; q: number; from?: number } {
  const f = filterKnob(v);
  if (f.type === 'off') return { type: current, frequency: current === 'lowpass' ? nyquist : 0, q: f.q };
  return { type: f.type, frequency: f.frequency, q: f.q, from: f.type === current ? undefined : f.type === 'lowpass' ? nyquist : 0 };
}

/** Channel fader 0..1 → gain with a logarithmic-ish taper. */
export function faderToGain(v: number): number {
  v = clamp(v, 0, 1);
  return v * v;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// ---------------------------------------------------------------- beat / sync math

export interface Grid {
  bpm: number; // original BPM of the track
  firstBeat: number; // seconds
}

export function beatLength(grid: Grid): number {
  return 60 / grid.bpm;
}

/** Fractional beat index at a track time (seconds). */
export function beatAt(grid: Grid, timeSec: number): number {
  return (timeSec - grid.firstBeat) / beatLength(grid);
}

/** Track time for a (fractional) beat index. */
export function timeOfBeat(grid: Grid, beat: number): number {
  return grid.firstBeat + beat * beatLength(grid);
}

/** Phase in [0,1). */
export function beatPhase(grid: Grid, timeSec: number): number {
  const b = beatAt(grid, timeSec);
  return b - Math.floor(b);
}

/** Snap a time to the nearest beat (quantize). */
export function quantize(grid: Grid, timeSec: number, division = 1): number {
  const b = beatAt(grid, timeSec) * division;
  return timeOfBeat(grid, Math.round(b) / division);
}

/** Tempo factor a follower deck needs so its effective BPM matches the leader's. */
export function syncTempo(followerBpm: number, leaderEffectiveBpm: number): number {
  if (followerBpm <= 0 || leaderEffectiveBpm <= 0) return 1;
  // Match half/double time only when that is clearly closer (e.g. 87 vs 174). For tempos that
  // are far apart in both octaves (180 vs 124) play at the leader's actual BPM.
  const dist = (t: number) => Math.abs(Math.log2(t / followerBpm));
  let target = leaderEffectiveBpm;
  for (const alt of [leaderEffectiveBpm * 2, leaderEffectiveBpm / 2]) {
    if (dist(alt) < dist(target) - 0.25) target = alt;
  }
  return target / followerBpm;
}

/** Follower beats per leader beat once synced: 1, or 2 / ½ when sync matches double / half time. */
export function syncRatio(followerBpm: number, leaderEffectiveBpm: number): number {
  if (followerBpm <= 0 || leaderEffectiveBpm <= 0) return 1;
  return Math.round(((syncTempo(followerBpm, leaderEffectiveBpm) * followerBpm) / leaderEffectiveBpm) * 4) / 4;
}

/**
 * Seconds (in follower track time) to add to the follower's position so its beat phase
 * matches the leader's. Result is the smallest correction, in (-period/2, period/2] beats.
 * @param ratio follower beats per leader beat (`syncRatio`)
 * @param period beats per cycle to line up: 1 = beats, 4 = bars, 32 = 8-bar phrases (counted from each grid's first beat)
 */
export function phaseCorrection(
  leader: Grid,
  leaderTime: number,
  follower: Grid,
  followerTime: number,
  ratio = 1,
  period = 1,
): number {
  const lb = (beatAt(leader, leaderTime) * ratio) / period;
  const fb = beatAt(follower, followerTime) / period;
  const diff = lb - Math.floor(lb) - (fb - Math.floor(fb));
  let d = diff - Math.round(diff); // (-0.5, 0.5]
  if (d <= -0.5) d += 1;
  return d * period * beatLength(follower);
}

/**
 * Where the follower must be (its track time) when the leader is at `leaderAt`, so that the follower's
 * `cue` lines up with the leader's `leaderCue` (a mix-in point): bars and phrases stay aligned even when
 * the follower starts late, and the result is snapped onto the leader's beat phase.
 * @param ratio follower beats per leader beat (`syncRatio`)
 */
export function followerStart(leader: Grid, leaderCue: number, leaderAt: number, follower: Grid, cue: number, ratio = 1): number {
  const t = cue + (beatAt(leader, leaderAt) - beatAt(leader, leaderCue)) * ratio * beatLength(follower);
  return t + phaseCorrection(leader, leaderAt, follower, t, ratio);
}

/**
 * Grid whose first beat is the beat where the music starts (`soundSec`), so that bars and 8-bar
 * phrases count from there: a track with 1 s of silence would otherwise count its bars from a beat
 * inside the silence (detection only finds the beat phase). Starting within half a beat of the
 * grid's first beat leaves it as it is.
 */
export function anchorGrid(grid: Grid, soundSec: number): Grid {
  const k = Math.round(beatAt(grid, soundSec));
  return k > 0 ? { bpm: grid.bpm, firstBeat: timeOfBeat(grid, k) } : grid;
}

/**
 * One-time fix for a grid stored before analyses were anchored at the first sound; null = keep it.
 * Never a hand-edited grid. A legacy grid moves only when its first beat lies in silence before the first sound
 * (a hand-set downbeat almost never does); one that may be hand-set (`maybeHandSet`: old saves marked it only with
 * confidence 1) moves by whole bars only, so its downbeat stays.
 */
export function reanchorStored(grid: Grid, soundSec: number, handEdited: boolean, maybeHandSet: boolean): Grid | null {
  if (handEdited || !(grid.bpm > 0)) return null;
  const k = Math.round(beatAt(grid, soundSec));
  const step = maybeHandSet ? 4 * Math.floor(k / 4) : k;
  return step > 0 ? { bpm: grid.bpm, firstBeat: timeOfBeat(grid, step) } : null;
}

/**
 * Grid moved by whole bars so its first beat is the bar line nearest the first sound: an edited grid keeps its downbeats
 * (bar phase) and counts bars and 8-bar phrases from where the music starts, like a fresh analysis. The editor's
 * `nudgeGrid` / `downbeatAt` keep the first beat within the first bar, so phrases counted from there were off by
 * whole bars. Never more than 50 ms before the track starts (the cue would be clamped off the downbeat).
 */
export function anchorBars(grid: Grid, soundSec: number): Grid {
  const bar = 240 / grid.bpm;
  let first = grid.firstBeat + bar * Math.round((soundSec - grid.firstBeat) / bar);
  if (first < -0.05) first += bar;
  return first === grid.firstBeat ? grid : { bpm: grid.bpm, firstBeat: first };
}

// ------------------------------------------------------------------ beat-grid editing

/** Grid with its first downbeat moved by `deltaSec` (kept within the first bar, so bar numbers stay right). */
export function nudgeGrid(grid: Grid, deltaSec: number): Grid {
  const bar = 240 / grid.bpm;
  return { bpm: grid.bpm, firstBeat: (((grid.firstBeat + deltaSec) % bar) + bar) % bar };
}

/** Grid whose downbeat falls on `timeSec` (a bar line at the playhead). */
export function downbeatAt(bpm: number, timeSec: number): Grid {
  return nudgeGrid({ bpm, firstBeat: 0 }, timeSec);
}

/** Tap tempo: BPM from tap times (s), median of the gaps between 0.25 and 2 s; 0 until 4 taps. */
export function tapBpm(times: number[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const d = times[i] - times[i - 1];
    if (d >= 0.25 && d <= 2) gaps.push(d);
  }
  if (gaps.length < 3) return 0;
  gaps.sort((a, b) => a - b);
  const m = gaps.length % 2 ? gaps[gaps.length >> 1] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2;
  return Math.round((60 / m) * 100) / 100;
}
