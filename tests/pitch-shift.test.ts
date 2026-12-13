import { describe, expect, it } from 'vitest';
import { PitchShifter, pitchRatio } from '../src/audio/pitch-shift';

const SR = 44100;

function sine(freq: number, seconds: number): Float32Array {
  return new Float32Array(Math.round(seconds * SR)).map((_, i) => 0.5 * Math.sin((2 * Math.PI * freq * i) / SR));
}

/** Frequency from positive-going zero crossings over the second half of the buffer. */
function measureFreq(x: Float32Array): number {
  const from = Math.floor(x.length / 2);
  let first = -1;
  let last = -1;
  let count = 0;
  for (let i = from + 1; i < x.length; i++) {
    if (x[i - 1] < 0 && x[i] >= 0) {
      if (first < 0) first = i;
      last = i;
      count++;
    }
  }
  return ((count - 1) * SR) / (last - first);
}

function shift(x: Float32Array, ratio: number): Float32Array {
  const out = x.slice();
  const ps = new PitchShifter(SR);
  for (let i = 0; i < out.length; i += 128) ps.process(out.subarray(i, i + 128), null, Math.min(128, out.length - i), ratio);
  return out;
}

describe('PitchShifter', () => {
  it('passes audio through unchanged at ratio 1', () => {
    const x = sine(440, 0.5);
    expect(shift(x, 1)).toEqual(x);
  });

  for (const semis of [12, 7, 2, -5, -12]) {
    it(`shifts a 440 Hz tone by ${semis} semitones`, () => {
      const ratio = Math.pow(2, semis / 12);
      const f = measureFreq(shift(sine(440, 2), ratio));
      expect(f / (440 * ratio)).toBeGreaterThan(0.97);
      expect(f / (440 * ratio)).toBeLessThan(1.03);
    });
  }

  it('keeps the level bounded', () => {
    const out = shift(sine(220, 1), 1.5);
    expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(0.51);
  });
});

describe('pitchRatio', () => {
  it('combines key shift and key lock', () => {
    expect(pitchRatio(0, 1.1, false)).toBe(1);
    expect(pitchRatio(0, 1.1, true)).toBeCloseTo(1 / 1.1);
    expect(pitchRatio(12, 1, true)).toBeCloseTo(2);
    expect(pitchRatio(-12, 1, false)).toBeCloseTo(0.5);
  });
});

describe('PitchShifter beat lock', () => {
  /** impulses on every beat (and off-beat) through the shifter; returns each impulse's main output peak delay and the stray energy */
  function impulses(ratio: number, beatOut: number, beatsN = 24) {
    const n = Math.round(beatOut * beatsN);
    const x = new Float32Array(n);
    const half = beatOut / 2;
    for (let k = 1; k * half < n - 4000; k++) x[Math.round(k * half)] = 1;
    const beats = new Float64Array(n);
    for (let i = 0; i < n; i++) beats[i] = i / beatOut;
    const ps = new PitchShifter(SR);
    const out = x.slice();
    for (let i = 0; i < n; i += 128) ps.process(out.subarray(i, i + 128), null, Math.min(128, n - i), ratio, beats.subarray(i, i + 128), beatOut);
    const res: { delay: number; peak: number; stray: number }[] = [];
    for (let k = 4; k * half < n - 4000; k++) {
      // skip the first beats while the 10 ms mix ramp settles
      const at = Math.round(k * half);
      let best = 0, bi = 0, sum = 0;
      for (let i = at; i < at + 4000; i++) {
        sum += Math.abs(out[i]);
        if (Math.abs(out[i]) > best) { best = Math.abs(out[i]); bi = i; }
      }
      let main = 0;
      for (let i = bi - 3; i <= bi + 3; i++) main += Math.abs(out[i]); // interpolation spreads the copy over a few samples
      res.push({ delay: bi - at, peak: best, stray: sum - main });
    }
    return { res, latency: ps.latency };
  }

  for (const semis of [-5, -1, 1, 2, 5]) {
    for (const tempo of [1, 1.032]) {
      it(`gives every beat the same delay (${semis} semitones, key lock at tempo ${tempo})`, () => {
        const ratio = pitchRatio(semis, tempo, true);
        const beatOut = (SR * 60) / (128 * tempo);
        const { res, latency } = impulses(ratio, beatOut);
        expect(latency).toBeGreaterThan(1);
        for (const r of res) {
          expect(Math.abs(r.delay - latency)).toBeLessThanOrEqual(1.5);
          expect(r.peak).toBeGreaterThan(0.3); // one copy at full weight (a head reading r samples per frame splits it over 2-3 samples)
          // shifting up, the other head also passes two faint fixed copies (each about -16 dB at +5 semitones)
          expect(r.stray).toBeLessThan(semis > 2 ? 0.25 : 0.08);
        }
      });
    }
  }

  it('still shifts pitch when locked to a grid', () => {
    const beatOut = (SR * 60) / 128;
    const x = sine(440, 2);
    const beats = new Float64Array(x.length).map((_, i) => i / beatOut);
    const ps = new PitchShifter(SR);
    const ratio = Math.pow(2, 3 / 12);
    for (let i = 0; i < x.length; i += 128) ps.process(x.subarray(i, i + 128), null, Math.min(128, x.length - i), ratio, beats.subarray(i, i + 128), beatOut);
    const f = measureFreq(x);
    expect(f / (440 * ratio)).toBeGreaterThan(0.97);
    expect(f / (440 * ratio)).toBeLessThan(1.03);
  });

  it('reports the delay it will use before it runs', () => {
    const ps = new PitchShifter(SR);
    expect(ps.delayFor(1)).toBe(0);
    const beatOut = (SR * 60) / 128;
    const ratio = pitchRatio(2, 1.02, true);
    const { latency } = impulses(ratio, beatOut, 8);
    expect(ps.delayFor(ratio, beatOut)).toBeCloseTo(latency, 6);
  });
});
