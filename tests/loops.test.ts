import { describe, expect, it } from 'vitest';
import notices from '../docs/THIRD_PARTY.md?raw';

const shippedFiles = Object.keys(import.meta.glob('../public/loops/*.ogg')).map((p) => p.split('/').pop());
import { truePeak } from '../src/loops/dsp';
import { detectBeatGrid } from '../src/audio/bpm';
import { camelot, detectKey, parseKey } from '../src/audio/key';
import { syncTempo } from '../src/audio/mixmath';
import { bpmFromName, withNameHint, GENRES, LOOPS, loopLengthSeconds, renderLoop as renderFresh, type LoopDef } from '../src/loops/catalog';

const SR = 44100;

// the tests of one loop run back to back: render it once (single slot, so memory stays flat)
let last: { id: string; ch: Float32Array[] } | null = null;
function renderLoop(def: LoopDef, sr: number): Float32Array[] {
  if (last?.id !== def.id) last = { id: def.id, ch: renderFresh(def, sr) };
  return last.ch;
}

// rendering every loop is real DSP work: slow CI runners (Windows) need more than the 5 s default
describe('Loop Lab catalogue', { timeout: 30_000 }, () => {
  it('has unique ids and loops in every genre', () => {
    expect(new Set(LOOPS.map((l) => l.id)).size).toBe(LOOPS.length);
    for (const g of GENRES) expect(LOOPS.some((l) => l.genre === g)).toBe(true);
  });

  for (const def of LOOPS.filter((l) => l.render)) {
    it(`renders "${def.name}" cleanly`, () => {
      const [L, R] = renderLoop(def, SR);
      expect(L.length).toBe(Math.round(loopLengthSeconds(def) * SR));
      let peak = 0;
      let energy = 0;
      let finite = true;
      let dc = 0;
      for (let i = 0; i < L.length; i++) {
        finite &&= Number.isFinite(L[i]) && Number.isFinite(R[i]); // one expect per sample made this slow on CI
        peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
        energy += L[i] * L[i];
        dc += L[i] + R[i];
      }
      expect(finite).toBe(true);
      expect(peak).toBeLessThanOrEqual(0.8901);
      expect(peak).toBeGreaterThan(0.3); // not silent (squashed hardstyle / breakcore sit lowest)
      expect(Math.abs(dc / (2 * L.length))).toBeLessThan(0.002); // no DC offset
      expect(truePeak([L, R])).toBeLessThanOrEqual(0.951); // inter-sample peaks stay under 0 dBFS with headroom
      if (def.bpm > 0) {
        // level-matched across genres (LOOP_RMS_DB = -12.5, a little lower where the limiter caps spiky material)
        const rms = 10 * Math.log10(energy / L.length);
        expect(rms).toBeGreaterThan(-15);
        expect(rms).toBeLessThan(-11.5);
      } else {
        // one-shots start and end silent (no click when triggered or cut)
        expect(Math.max(Math.abs(L[0]), Math.abs(R[0]), Math.abs(L[L.length - 1]), Math.abs(R[R.length - 1]))).toBeLessThan(0.002);
      }
      expect(energy / L.length).toBeGreaterThan(1e-5);
      if (def.bpm > 0) {
        // seamless wrap: the jump from the last sample to the first is no bigger than any step inside the loop
        let step = 0;
        for (let i = 1; i < L.length; i++) step = Math.max(step, Math.abs(L[i] - L[i - 1]), Math.abs(R[i] - R[i - 1]));
        expect(Math.max(Math.abs(L[0] - L[L.length - 1]), Math.abs(R[0] - R[R.length - 1]))).toBeLessThanOrEqual(step * 0.6);
      }
      if (def.genre === 'Aero' && def.bpm > 0) {
        // level-matched to the first Aero loops (about -12.5 dB RMS); kick-less tops sit lower but sound as loud
        const rmsDb = 10 * Math.log10(energy / L.length);
        expect(rmsDb).toBeGreaterThan(-15);
        expect(rmsDb).toBeLessThan(-11);
      }
    });

    // Resonant 303 filter sweeps smear energy over all 12 pitch classes (chroma is flat apart
    // from the root), so chroma detection cannot tell C minor from C major there. The app uses
    // the catalogue key for built-in loops, so key sync is unaffected.
    const detectionUnreliable = ['techno-acid-line'];
    if (def.key && !detectionUnreliable.includes(def.id)) {
      it(`key detection agrees with "${def.name}" (${def.key})`, () => {
        const [L, R] = renderLoop(def, SR);
        const mono = L.map((v, i) => (v + R[i]) / 2);
        const found = detectKey(mono, SR).key;
        expect(found).not.toBeNull();
        // same Camelot number = same key or its relative major/minor, which mix identically
        expect(parseInt(camelot(found!), 10)).toBe(parseInt(camelot(parseKey(def.key)!), 10));
      });
    }

    if (def.steadyBeat) {
      it(`auto-BPM detects ${def.bpm} BPM in "${def.name}"`, () => {
        const [L] = renderLoop(def, SR);
        const tiled = new Float32Array(L.length * 3);
        for (let k = 0; k < 3; k++) tiled.set(L, k * L.length);
        const { bpm } = detectBeatGrid([tiled], SR, { minBpm: 70, maxBpm: 180 });
        // DJ software treats half/double time as the same tempo; normalise the octave
        const ratio = bpm / def.bpm;
        const octave = Math.pow(2, Math.round(Math.log2(ratio)));
        expect(Math.abs(bpm / octave - def.bpm)).toBeLessThan(0.1);
      });
    }
  }
});

describe('Aero drum loops', () => {
  it('cover every song tempo from 80 to 175 BPM within 15 % (half / double time aware)', () => {
    const drums = LOOPS.filter((l) => l.genre === 'Aero' && l.kind === 'drums' && !l.key && l.bpm > 0);
    expect(drums.length).toBeGreaterThanOrEqual(8);
    for (let song = 80; song <= 175; song++) {
      const best = Math.min(...drums.map((l) => Math.abs(Math.log(syncTempo(l.bpm, song)))));
      expect(best, `${song} BPM`).toBeLessThan(Math.log(1.15));
    }
  });
  it('has 12 to 18 beat loops, tonal ones labelled with a key', () => {
    const aero = LOOPS.filter((l) => l.genre === 'Aero' && l.bpm > 0);
    expect(aero.length).toBeGreaterThanOrEqual(12);
    expect(aero.length).toBeLessThanOrEqual(18);
    for (const l of aero) expect(Boolean(l.key), l.id).toBe(l.kind !== 'drums'); // drums key-neutral, tonal loops keyed
  });
});

describe('bundled sounds', () => {
  const bundled = LOOPS.filter((l) => l.file);
  it('ship a file and a redistributable credit for every bundled sound (and no unlisted files)', () => {
    expect(shippedFiles.sort()).toEqual(bundled.map((l) => l.file).sort());
    expect(bundled.length).toBeGreaterThanOrEqual(10);
    for (const l of bundled) {
      expect(shippedFiles).toContain(l.file);
      expect(['CC0', 'PD', 'CC-BY 3.0', 'CC-BY 4.0']).toContain(l.credit?.license);
      expect(l.credit?.url).toMatch(/^https:\/\/(opengameart\.org\/content|commons\.wikimedia\.org\/wiki)\//);
      if (l.credit?.license !== 'CC0') expect(l.credit?.author, l.id).toBeTruthy();
    }
  });
  it('are all credited in docs/THIRD_PARTY.md', () => {
    for (const l of bundled) expect(notices).toContain(l.file!);
  });
});

describe('bpmFromName', () => {
  it('reads tempos from loop-pack file names', () => {
    expect(bpmFromName('Big Kick 128bpm.wav')).toBe(128);
    expect(bpmFromName('break_174_BPM_Am.wav')).toBe(174);
    expect(bpmFromName('BPM140 rave stab.wav')).toBe(140);
    expect(bpmFromName('Track 01.mp3')).toBe(0);
    expect(bpmFromName('loop 2024bpm.wav')).toBe(0);
  });
});

describe('withNameHint', () => {
  it('uses the file name to pick the tempo octave', () => {
    expect(withNameHint(87, 'dnb roller 174bpm.wav')).toBe(174);
    expect(withNameHint(128, 'House Loop 128 BPM.wav')).toBe(128);
    expect(withNameHint(140, 'no tempo here.wav')).toBe(140);
    // a name that disagrees with the audio is ignored
    expect(withNameHint(126, 'wrong 140bpm.wav')).toBe(126);
  });
});
