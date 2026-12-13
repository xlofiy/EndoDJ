import { describe, expect, it } from 'vitest';
import { autoChange, bandLevels, beatPosition, beatPulse, nextScene } from '../src/ui/viz/vizmath';

describe('visualizer maths', () => {
  it('splits a spectrum into bass, mid and high', () => {
    const freq = new Uint8Array(512); // 44.1 kHz → ~43 Hz per bin
    for (let i = 1; i <= 2; i++) freq[i] = 255; // bins centred at 65 and 108 Hz: bass only
    const out = bandLevels(freq, 44100, { bass: 0, mid: 0, high: 0, level: 0 });
    expect(out.bass).toBeGreaterThan(0.7);
    expect(out.mid).toBe(0);
    expect(out.high).toBe(0);
    freq.fill(255);
    expect(bandLevels(freq, 44100, out)).toEqual({ bass: 1, mid: 1, high: 1, level: 1 });
  });

  it('pulses on the beat and fades before the next', () => {
    expect(beatPulse(0)).toBe(1);
    expect(beatPulse(0.5)).toBeLessThan(0.1);
    expect(beatPulse(1.0)).toBe(1); // next beat
  });

  it('finds the beat and its phase from the grid', () => {
    expect(beatPosition({ bpm: 120, firstBeat: 0.25 }, 1.5)).toEqual({ phase: 0.5, beat: 2 });
    expect(beatPosition({ bpm: 120, firstBeat: 0.25 }, 0)).toEqual({ phase: 0.5, beat: -1 });
  });

  it('changes the scene with each new song, or every 32 bars', () => {
    expect(autoChange('song', 'a', 'b', 10, 11)).toBe(true);
    expect(autoChange('song', null, 'a', -1, 0)).toBe(false); // the first song: keep the chosen scene
    expect(autoChange('song', 'a', 'a', 127, 128)).toBe(false);
    expect(autoChange('bars', 'a', 'a', 127, 128)).toBe(true);
    expect(autoChange('bars', 'a', 'a', 128, 129)).toBe(false);
    expect(autoChange('bars', 'a', 'a', 200, 100)).toBe(false); // seeking back
    expect(autoChange('bars', 'a', 'b', 5, 6)).toBe(true);
    expect(autoChange('off', 'a', 'b', 10, 11)).toBe(false);
    expect(autoChange('song', 'a', null, 10, -1)).toBe(false); // stopped
    expect(autoChange('song', 'b', 'a', 10, 11, 5)).toBe(false); // crossfader flicked back within the cooldown
    expect(autoChange('song', 'b', 'a', 10, 11, 31)).toBe(true);
  });

  it('steps through the enabled scenes only', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(nextScene(ids, ['b'], 'a', 1)).toBe('c');
    expect(nextScene(ids, ['a'], 'd', 1)).toBe('b'); // wraps around
    expect(nextScene(ids, ['d'], 'a', -1)).toBe('c'); // backwards, wrapping
    expect(nextScene(ids, ['b', 'c'], 'b', 1)).toBe('d'); // from a scene that was just switched off
    expect(nextScene(ids, ['a'], 'gone', 1)).toBe('b'); // unknown current: from the start
    expect(nextScene(ids, ['b', 'c', 'd'], 'a', 1)).toBe('a'); // the only one left stays
    expect(nextScene(ids, ['a', 'b', 'c', 'd', 'old'], 'a', 1)).toBe('b'); // all off (stale ids too): all on
  });
});

