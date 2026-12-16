/**
 * Library filters (pure, tested): BPM range (optionally counting half / double time) and key —
 * either one Camelot code ("8A") or "fits the key on deck A / B" (same key, ±1, relative).
 */
import { camelot, parseKey } from '../audio/key';
import { keyMatch } from '../app/suggest';

export interface TrackFilter {
  bpmMin: number; // 0 = no lower limit
  bpmMax: number; // 0 = no upper limit
  /** also match half / double time (87 matches 170–180) */
  halfDouble: boolean;
  /** '' = any, 'A' / 'B' = fits that deck's key, else a Camelot code like '8A' */
  key: string;
}

export const NO_FILTER: TrackFilter = { bpmMin: 0, bpmMax: 0, halfDouble: true, key: '' };

export const isFiltering = (f: TrackFilter) => f.bpmMin > 0 || f.bpmMax > 0 || f.key !== '';

export function matchesFilter(t: { bpm: number; key?: string }, f: TrackFilter, deckKeys: { A?: string | null; B?: string | null } = {}): boolean {
  if (f.bpmMin > 0 || f.bpmMax > 0) {
    if (!(t.bpm > 0)) return false;
    const lo = f.bpmMin > 0 ? f.bpmMin : 0;
    const hi = f.bpmMax > 0 ? f.bpmMax : Infinity;
    const tempos = f.halfDouble ? [t.bpm, t.bpm * 2, t.bpm / 2] : [t.bpm];
    if (!tempos.some((b) => b >= lo - 1e-9 && b <= hi + 1e-9)) return false;
  }
  if (f.key === 'A' || f.key === 'B') {
    const deckKey = deckKeys[f.key];
    if (deckKey && keyMatch(deckKey, t.key) < 0.8) return false;
  } else if (f.key) {
    const k = parseKey(t.key);
    if (!k || camelot(k) !== f.key) return false;
  }
  return true;
}
