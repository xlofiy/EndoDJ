import { describe, expect, it } from 'vitest';
import { visibleRange } from '../src/ui/virtual';

describe('virtual list window', () => {
  it('covers the viewport plus overscan, clamped to the list', () => {
    expect(visibleRange(0, 260, 5000, 26, 12)).toEqual([0, 22]);
    expect(visibleRange(2600, 260, 5000, 26, 12)).toEqual([88, 122]);
    expect(visibleRange(26 * 5000, 260, 5000, 26, 12)).toEqual([4988, 5000]); // scrolled to the end: last row reachable
    expect(visibleRange(-400, 260, 5000, 26, 12)).toEqual([0, 7]); // rows start below the viewport: only the overscan
    expect(visibleRange(0, 260, 3, 26, 12)).toEqual([0, 3]);
    expect(visibleRange(99999, 260, 0, 26, 12)).toEqual([0, 0]);
  });
});
