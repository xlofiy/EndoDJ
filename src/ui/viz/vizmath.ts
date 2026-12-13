/** Pure helpers for the visualizer (tested): frequency bands and beat pulses. */

export interface Bands {
  bass: number; // 0…1, ~20-150 Hz
  mid: number; // ~150 Hz-2 kHz
  high: number; // ~2-12 kHz
  level: number; // overall
}

/** Band levels from analyser byte frequency data (0…255 per bin). Writes into `out` (no allocation). */
/** mean level (0…1) of the bins whose centre frequency lies in [lo, hi) — bands never share a bin */
function avg(freq: Uint8Array, hzPerBin: number, lo: number, hi: number): number {
  const a = Math.max(1, Math.ceil(lo / hzPerBin - 0.5));
  const b = Math.min(freq.length - 1, Math.ceil(hi / hzPerBin - 0.5) - 1);
  let s = 0;
  for (let i = a; i <= b; i++) s += freq[i];
  return b >= a ? s / ((b - a + 1) * 255) : 0;
}

export function bandLevels(freq: Uint8Array, sampleRate: number, out: Bands): Bands {
  const hz = sampleRate / 2 / freq.length;
  out.bass = avg(freq, hz, 20, 150);
  out.mid = avg(freq, hz, 150, 2000);
  out.high = avg(freq, hz, 2000, 12000);
  out.level = (out.bass * 2 + out.mid + out.high) / 4;
  return out;
}

/** 1 on the beat, decaying towards 0 before the next one (phase = position within the beat, 0…1). */
export function beatPulse(phase: number, sharpness = 5): number {
  const p = phase - Math.floor(phase);
  return Math.exp(-p * sharpness);
}

/** Position within the beat (0…1) and the beat number, from a deck's grid and time. */
export function beatPosition(
  grid: { bpm: number; firstBeat: number },
  timeSec: number,
  out: { phase: number; beat: number } = { phase: 0, beat: 0 },
): { phase: number; beat: number } {
  const b = ((timeSec - grid.firstBeat) * grid.bpm) / 60;
  out.beat = Math.floor(b);
  out.phase = b - out.beat;
  return out;
}

/** how the scene changes on its own: with each new song on air, every 32 bars, or never */
export type VizAuto = 'song' | 'bars' | 'off';
const AUTO_BEATS = 128; // 32 bars of 4/4
/** seconds between auto changes: a crossfader rocking between two songs must not flick scenes */
export const AUTO_COOLDOWN = 30;

/**
 * Should the auto-changer move on to the next scene? `beat` is the on-air beat index (-1 without a
 * grid), `since` the seconds since the last change.
 */
export function autoChange(auto: VizAuto, prevTrack: string | null, track: string | null, prevBeat: number, beat: number, since = Infinity): boolean {
  if (auto === 'off' || !track || since < AUTO_COOLDOWN) return false;
  if (prevTrack && track !== prevTrack) return true; // a new song is on air
  return auto === 'bars' && track === prevTrack && prevBeat >= 0 && beat > prevBeat && Math.floor(beat / AUTO_BEATS) !== Math.floor(prevBeat / AUTO_BEATS);
}

/**
 * The scene `dir` steps (+1 / -1) from `current` in `ids`, skipping the ones in `off`. With every
 * scene off it uses them all; an unknown `current` counts as the start of the list.
 */
export function nextScene(ids: readonly string[], off: readonly string[], current: string, dir: number): string {
  const on = ids.filter((id) => !off.includes(id));
  const set = on.length ? on : ids;
  const i = ids.indexOf(current);
  for (let k = 1; k <= ids.length; k++) {
    const id = ids[(((i + dir * k) % ids.length) + ids.length) % ids.length];
    if (set.includes(id)) return id;
  }
  return set[0];
}
