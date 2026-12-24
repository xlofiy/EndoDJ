import { describe, expect, it } from 'vitest';
import { PeakLimiter } from '../src/audio/limiter';

describe('master peak limiter', () => {
  it('never exceeds the ceiling, passes quiet audio unchanged (delayed), and recovers', () => {
    const sr = 48000;
    const lim = new PeakLimiter(sr);
    const n = sr;
    const l = new Float32Array(n);
    const r = new Float32Array(n);
    let seed = 1;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      const hot = i > 12000 && i < 24000; // +12 dB burst with random spikes
      l[i] = (hot ? 4 : 0.5) * Math.sin(i * 0.05) * (hot && seed % 7 === 0 ? 1.9 : 1);
      r[i] = -l[i] * 0.8;
    }
    const inL = l.slice();
    for (let o = 0; o < n; o += 128) lim.process(l.subarray(o, o + 128), r.subarray(o, o + 128), Math.min(128, n - o));
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    expect(peak).toBeLessThanOrEqual(0.891 + 1e-6);
    expect(lim.minGain).toBeLessThan(0.15);
    // quiet part before the burst: exact copy, `latency` frames later
    const d = lim.latency;
    expect(d).toBe(72);
    for (let i = 1000; i < 11000; i += 37) expect(l[i]).toBeCloseTo(inL[i - d], 6);
    // released again well after the burst (80 ms release)
    expect(l[n - 100] / inL[n - 100 - d]).toBeGreaterThan(0.99);
  });

  it('a single spike: the gain ramps down before it instead of stepping', () => {
    const lim = new PeakLimiter(48000);
    const l = new Float32Array(400).fill(0.5);
    l[200] = 2;
    lim.process(l, null, 400);
    const d = lim.latency;
    expect(Math.abs(l[200 + d])).toBeLessThanOrEqual(0.891 + 1e-6);
    for (let i = 1; i < 400; i++) // smooth apart from the delayed signal starting and the spike itself
       if (i !== d && i !== 200 + d && i !== 201 + d) expect(Math.abs(l[i] - l[i - 1])).toBeLessThan(0.02);
  });
});
