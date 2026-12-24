import { describe, expect, it } from 'vitest';
import { isFiltering, matchesFilter, NO_FILTER } from '../src/library/filters';

const f = (patch: Partial<typeof NO_FILTER>) => ({ ...NO_FILTER, ...patch });

describe('library filters', () => {
  it('passes everything without a filter', () => {
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(matchesFilter({ bpm: 0 }, NO_FILTER)).toBe(true);
  });

  it('filters by BPM range, with or without half / double time', () => {
    const range = f({ bpmMin: 170, bpmMax: 176 });
    expect(matchesFilter({ bpm: 174 }, range)).toBe(true);
    expect(matchesFilter({ bpm: 87 }, range)).toBe(true); // half time of 174
    expect(matchesFilter({ bpm: 87 }, { ...range, halfDouble: false })).toBe(false);
    expect(matchesFilter({ bpm: 128 }, range)).toBe(false);
    expect(matchesFilter({ bpm: 0 }, range)).toBe(false); // not analysed yet
    expect(matchesFilter({ bpm: 300 }, f({ bpmMin: 140 }))).toBe(true); // open upper end
  });

  it('filters by Camelot code or by what fits a deck', () => {
    expect(matchesFilter({ bpm: 128, key: 'Am' }, f({ key: '8A' }))).toBe(true);
    expect(matchesFilter({ bpm: 128, key: 'C' }, f({ key: '8A' }))).toBe(false);
    const fitsA = f({ key: 'A' });
    expect(matchesFilter({ bpm: 128, key: 'Em' }, fitsA, { A: 'Am' })).toBe(true); // 9A next to 8A
    expect(matchesFilter({ bpm: 128, key: 'F#' }, fitsA, { A: 'Am' })).toBe(false);
    expect(matchesFilter({ bpm: 128, key: 'F#' }, fitsA, {})).toBe(true); // empty deck: no key limit
  });
});
