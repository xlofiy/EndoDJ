/**
 * Where Automix mixes out of a track (pure, tested). Times are seconds of track time.
 * - With an outro (last section, in the second half), the blend starts where the outro starts:
 *   the next track takes over while the outgoing one winds down.
 * - Otherwise it starts on the last 8-bar phrase boundary that still leaves room for the whole
 *   blend, so both tracks change phrase together.
 * - The blend always ends before the track does.
 */
import { beatAt, syncTempo, timeOfBeat } from '../audio/mixmath';
import type { Section } from '../audio/sections';

/** Calm: long blends at the outro (the original Automix). Aggressive: short club-style mixes into the next drop. */
export type MixEnergy = 'calm' | 'aggressive';

export interface MixPlan {
  start: number;
  end: number;
  /** Aggressive: where to cue the incoming track (its own time), so its drop lands on `swapAt` */
  cueIn?: number;
  /** Aggressive: outgoing track time of the bass swap, a downbeat (Calm swaps halfway through the blend) */
  swapAt?: number;
}

const PHRASE_BEATS = 32;

export function planMixOut(duration: number, grid: { bpm: number; firstBeat: number } | null, sections: Section[], lenSec: number): MixPlan {
  const margin = grid ? 60 / grid.bpm : 0.5; // finish a beat before the end
  const len = Math.max(1, Math.min(lenSec, duration * 0.5));
  const latest = Math.max(0, duration - len - margin);
  if (!grid) return { start: latest, end: latest + len };
  const outro = sections.length > 1 ? sections[sections.length - 1] : undefined;
  if (outro && outro.label === 'Outro' && outro.start >= duration * 0.5 && outro.start <= latest) {
    return { start: outro.start, end: outro.start + len };
  }
  const phrase = (PHRASE_BEATS * 60) / grid.bpm;
  const n = Math.floor((latest - grid.firstBeat) / phrase);
  const onPhrase = grid.firstBeat + n * phrase;
  // a phrase boundary far before the end would cut a lot of the track: fall back to the last bar
  const bar = (4 * 60) / grid.bpm;
  const start = n >= 0 && latest - onPhrase <= phrase / 2 ? onPhrase : grid.firstBeat + Math.max(0, Math.floor((latest - grid.firstBeat) / bar)) * bar;
  return { start, end: start + len };
}

type Grid = { bpm: number; firstBeat: number };
interface TrackShape {
  duration: number;
  grid: Grid;
  sections: Section[];
}

/** an Aggressive mix plays the outgoing track alone for at least this many bars after it came in */
const MIN_SOLO_BARS = 8;
/** with no drop to leave after, an Aggressive mix leaves after this many phrases */
const LEAVE_AFTER_PHRASES = 4;
const EPS = 1e-6;

/** Aggressive blends are half of Calm's, as 4, 8 or 16 whole bars, so the bass swap at the end falls on a downbeat. */
export function aggressiveBars(calmBars: number): number {
  const half = calmBars / 2;
  return half < 6 ? 4 : half < 12 ? 8 : 16;
}

/**
 * Aggressive (club-style) mix, pure and tested. All times are track seconds.
 * - Mix out: the blend ENDS where the outgoing track's next drop ends (it has played its drop), at least
 *   8 bars after the 4-bar block `now` is in; with no such drop, on the first 8-bar phrase boundary 4 phrases after `now`.
 *   Never later than the Calm plan with the same blend length (outro, else last phrase).
 * - Blend: half of Calm's, 4 / 8 / 16 bars; the bass swaps on the blend's last downbeat (`swapAt` = `end`).
 * - Cue in: the incoming track starts the blend's length before its first drop (after its intro), so its
 *   drop hits exactly on the swap; no drop in its first half: its first beat, like Calm.
 * @param now outgoing track position when planning
 * @param leaderBpm the outgoing deck's playing BPM (the incoming deck syncs to it, maybe at half / double time)
 */
export function planAggressive(from: TrackShape, to: TrackShape, calmLenSec: number, now: number, leaderBpm = from.grid.bpm): MixPlan {
  const barOut = 240 / from.grid.bpm;
  const bars = aggressiveBars(calmLenSec / barOut);
  const len = bars * barOut;
  const cap = planMixOut(from.duration, from.grid, from.sections, len);
  if (cap.end - cap.start < len - EPS) return cap; // too short for the blend: the Calm plan, cut to fit
  // counted from the 4-bar block `now` is in: it came in on a section start, planning runs a little later (loading)
  const block = 4 * barOut;
  const minStart = from.grid.firstBeat + Math.floor((now - from.grid.firstBeat) / block + EPS) * block + MIN_SOLO_BARS * barOut;
  // the last section ends at the track's end, not on a bar: never mix out "after" it
  const drop = from.sections.find((s, i) => s.label === 'Drop' && i < from.sections.length - 1 && s.end - len >= minStart - EPS);
  const phrase = 8 * barOut;
  let end = drop
    ? drop.end
    : from.grid.firstBeat + Math.ceil((now + LEAVE_AFTER_PHRASES * phrase - from.grid.firstBeat) / phrase - EPS) * phrase;
  if (end - len > cap.start + EPS) end = cap.end;
  // incoming beats per outgoing beat: 1, or 2 / 0.5 when sync matches half / double time
  const ratio = leaderBpm > 0 ? (syncTempo(to.grid.bpm, leaderBpm) * to.grid.bpm) / leaderBpm : 1;
  const lenIn = (bars * 4 * ratio * 60) / to.grid.bpm;
  const first = to.sections.findIndex((s) => s.label === 'Drop');
  const dropIn = first > 0 ? to.sections[first].start : NaN; // first > 0: after an intro (section 0 starts at 0, off the grid)
  const cueIn = dropIn - lenIn >= to.grid.firstBeat - EPS && dropIn <= to.duration * 0.5 ? dropIn - lenIn : to.grid.firstBeat;
  return { start: end - len, end, cueIn, swapAt: end };
}

/**
 * Crossfader position (0 = outgoing side … 1 = incoming side) at blend progress `t` (0…1).
 * 'fade': a straight move. 'layer': both tracks at full level through the middle half (Aggressive: the middle 3/4).
 */
export function blendPosition(t: number, style: 'fade' | 'layer', energy: MixEnergy = 'calm'): number {
  t = Math.max(0, Math.min(1, t));
  if (style === 'fade') return t;
  // Aggressive layer: in within the first eighth (1 bar of 8), out within the last, landing on the swap
  const edge = energy === 'aggressive' ? 0.125 : 0.25;
  if (t < edge) return (t / edge) * 0.5;
  if (t > 1 - edge) return 0.5 + ((t - (1 - edge)) / edge) * 0.5;
  return 0.5;
}

/**
 * Where to count a late start from (leader track time): the planned mix point, moved on by whole 8-bar phrases so the
 * incoming track starts at most a phrase into its intro, bars and phrases still aligned ("From the top" near a track's end
 * would otherwise start the next one minutes in). `ratio`: incoming beats per leader beat (`syncRatio`).
 */
export function lateCue(leader: Grid, planStart: number, leaderAt: number, ratio = 1): number {
  // in half time (ratio ½) an incoming phrase spans two leader phrases: step by those, or it lands mid-phrase
  const step = ratio < 1 ? 32 / ratio : 32;
  const late = beatAt(leader, leaderAt) - beatAt(leader, planStart);
  return late > step ? timeOfBeat(leader, beatAt(leader, planStart) + step * Math.floor(late / step)) : planStart;
}
