import { describe, expect, it } from 'vitest';
import notices from '../docs/THIRD_PARTY.md?raw';

const shippedFiles = Object.keys(import.meta.glob('../public/loops/*.ogg')).map((p) => p.split('/').pop());
import { Canvas, echo, reverb, saw, sawBL, square, squareBL, truePeak, varispeed } from '../src/loops/dsp';
import { detectBeatGrid } from '../src/audio/bpm';
import { camelot, detectKey, parseKey } from '../src/audio/key';
import { syncTempo } from '../src/audio/mixmath';
import { loudnessDb } from '../src/audio/loudness';
import { bpmFromName, bundledSfxGain, SFX_LOUDNESS_DB, withNameHint, GENRES, LOOPS, loopLengthSeconds, renderLoop as renderFresh, type LoopDef } from '../src/loops/catalog';

const SR = 44100;

// the tests of one loop run back to back: render it once (single slot, so memory stays flat)
let last: { id: string; ch: Float32Array[] } | null = null;
function renderLoop(def: LoopDef, sr: number): Float32Array[] {
  if (last?.id !== def.id) last = { id: def.id, ch: renderFresh(def, sr) };
  return last.ch;
}

// rendering every loop is real DSP work: slow CI runners (Windows) need more than the 5 s default
describe('Loop Lab catalogue', { timeout: 30_000 }, () => {
  it('pulls only wildly loud bundled one-shots down to the loudness target', () => {
    const tone = (amp: number) => Float32Array.from({ length: SR }, (_, i) => amp * Math.sin(i * 0.05));
    expect(bundledSfxGain([tone(0.1)], SR)).toBe(1); // about -23 dB: quiet files are left alone
    expect(bundledSfxGain([tone(0.4)], SR)).toBe(1); // about -11 dB: a little loud, left alone
    const loud = tone(0.9); // about -4 dB
    const g = bundledSfxGain([loud], SR);
    expect(loudnessDb([loud.map((v) => v * g)], SR)).toBeCloseTo(SFX_LOUDNESS_DB, 1);
    expect(bundledSfxGain([tone(0.9).subarray(0, SR / 4)], SR)).toBe(1); // under one 400 ms block: unmeasured
  });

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
      if (def.bpm > 0) expect(peak).toBeGreaterThan(0.3); // not silent (squashed hardstyle / breakcore sit lowest)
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
        // loudness-matched FX pads: every synthesised one-shot within 3 dB of the target (was -19 … -2.4 when peak-normalised)
        expect(Math.abs(loudnessDb([L, R], SR)! - SFX_LOUDNESS_DB)).toBeLessThanOrEqual(3);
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
  it('has 12 to 20 beat loops, tonal ones labelled with a key', () => {
    const aero = LOOPS.filter((l) => l.genre === 'Aero' && l.bpm > 0);
    expect(aero.length).toBeGreaterThanOrEqual(12);
    expect(aero.length).toBeLessThanOrEqual(20);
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

describe('band-limited oscillators', () => {
  // 3100 Hz at 48 kHz over exactly 1 s: harmonics land on whole bins, aliases between them
  const sr = 48000;
  const f = 3100;
  function inharmonic(osc: (phase: number, dt: number) => number): number {
    const x = new Float64Array(sr);
    for (let i = 0; i < sr; i++) x[i] = osc((i * f) / sr, f / sr);
    let total = 0;
    for (const v of x) total += v * v;
    let harm = 0;
    for (let k = f; k < sr / 2; k += f) {
      let re = 0;
      let im = 0;
      for (let i = 0; i < sr; i++) {
        re += x[i] * Math.cos((2 * Math.PI * k * i) / sr);
        im -= x[i] * Math.sin((2 * Math.PI * k * i) / sr);
      }
      harm += (2 * (re * re + im * im)) / sr;
    }
    return 1 - harm / total;
  }
  it('PolyBLEP saw / pulse alias at least 10 dB less than the naive waves', () => {
    const naiveSaw = inharmonic((p) => saw(p));
    const blSaw = inharmonic(sawBL);
    expect(blSaw).toBeLessThan(naiveSaw / 10);
    const naiveSq = inharmonic((p) => square(p));
    const blSq = inharmonic((p, dt) => squareBL(p, dt));
    expect(blSq).toBeLessThan(naiveSq / 10);
  });
});

describe('varispeed', () => {
  const src = Float32Array.from({ length: 100 }, (_, i) => Math.sin(i / 7));
  it('copies at rate 1, reverses at rate -1, stretches at rate 0.5', () => {
    const out = new Float32Array(50);
    varispeed(src, out, () => 1, 10);
    for (let i = 0; i < 50; i++) expect(out[i]).toBeCloseTo(src[10 + i], 6);
    varispeed(src, out, () => -1, 80);
    for (let i = 0; i < 50; i++) expect(out[i]).toBeCloseTo(src[80 - i], 6);
    varispeed(src, out, () => 0.5, 0);
    for (let i = 0; i < 50; i += 2) expect(out[i]).toBeCloseTo(src[i / 2], 6);
    expect(out[3]).toBeCloseTo(Math.sin(1.5 / 7), 3); // interpolated between samples
  });
  it('reads silence outside the source', () => {
    const out = new Float32Array(10);
    varispeed(src, out, () => -1, 3);
    expect(out[9]).toBe(0);
  });
});

/** 10 ms RMS frames and a brightness proxy (RMS of the first difference over RMS, rises with spectral centroid). */
function frames(x: Float32Array, sr: number): { rms: number[]; bright: (a: number, b: number) => number } {
  const hop = Math.round(sr * 0.01);
  const rms: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let e = 0;
    for (let k = i; k < i + hop; k++) e += x[k] * x[k];
    rms.push(Math.sqrt(e / hop));
  }
  const bright = (a: number, b: number): number => {
    let d = 0;
    let e = 0;
    for (let i = Math.max(1, Math.round(a * sr)); i < Math.round(b * sr); i++) {
      d += (x[i] - x[i - 1]) ** 2;
      e += x[i] * x[i];
    }
    return Math.sqrt(d / (e || 1e-12));
  };
  return { rms, bright };
}

describe('DJ one-shots (FX)', { timeout: 30_000 }, () => {
  const fx = (id: string) => {
    const def = LOOPS.find((l) => l.id === id);
    expect(def?.genre, id).toBe('FX');
    expect(def?.render, id).toBeTruthy();
    const [L] = renderFresh(def!, SR);
    return frames(L, SR);
  };
  it('include the DJ staples', () => {
    for (const id of ['fx-air-horn', 'fx-tape-stop', 'fx-rewind', 'fx-backspin', 'fx-riser', 'fx-uplifter', 'fx-downlifter', 'fx-impact', 'fx-sub-drop', 'fx-reverse-cymbal'])
      expect(LOOPS.find((l) => l.id === id)?.genre, id).toBe('FX');
  });
  it('risers last exactly 4 and 8 bars at 128 BPM', () => {
    expect(loopLengthSeconds(LOOPS.find((l) => l.id === 'fx-riser')!)).toBe((4 * 4 * 60) / 128);
    expect(loopLengthSeconds(LOOPS.find((l) => l.id === 'fx-uplifter')!)).toBe((8 * 4 * 60) / 128);
  });
  it('air horn blasts three times', () => {
    const { rms } = fx('fx-air-horn');
    const th = Math.max(...rms) * 0.3;
    let bursts = 0;
    for (let i = 1; i < rms.length; i++) if (rms[i] >= th && rms[i - 1] < th) bursts++;
    expect(bursts).toBe(3);
  });
  it('riser gets louder and brighter, downlifter darker and quieter', () => {
    const up = fx('fx-riser');
    const n = up.rms.length;
    expect(up.rms[Math.round(n * 0.9)]).toBeGreaterThan(up.rms[Math.round(n * 0.2)] * 4);
    expect(up.bright(6, 7.2)).toBeGreaterThan(up.bright(0.5, 2) * 1.5);
    const down = fx('fx-downlifter');
    expect(down.bright(0.1, 0.6)).toBeGreaterThan(down.bright(2, 2.8) * 1.5);
    expect(down.rms[20]).toBeGreaterThan(down.rms[280] * 4);
  });
  it('tape stop and backspin slow down to silence', () => {
    for (const id of ['fx-tape-stop', 'fx-backspin']) {
      const { rms, bright } = fx(id);
      expect(bright(0.35, 0.65), id).toBeGreaterThan(bright(0.9, 1.25) * 1.3);
      expect(Math.max(...rms.slice(-10)), id).toBeLessThan(Math.max(...rms) * 0.1);
    }
  });
  it('reverse cymbal swells into the end', () => {
    const { rms } = fx('fx-reverse-cymbal');
    expect(rms[rms.length - 5]).toBeGreaterThan(rms[20] * 10);
  });
});

describe('genre tempos and variety', () => {
  // typical tempo of each scene (Breakcore and Rave span jungle tempos)
  const RANGE: Partial<Record<(typeof GENRES)[number], [number, number]>> = {
    EDM: [120, 150], Rave: [125, 175], Techno: [105, 150], Eurobeat: [150, 185], Aero: [85, 160],
    Hardstyle: [145, 160], 'Jersey Club': [130, 145], Scene: [125, 145], Breakcore: [160, 200], Hyperpop: [140, 170],
  };
  for (const [genre, [lo, hi]] of Object.entries(RANGE)) {
    it(`${genre} loops sit at ${lo}–${hi} BPM and include key-neutral drums and a keyed tonal loop`, () => {
      const loops = LOOPS.filter((l) => l.genre === genre && l.bpm > 0);
      for (const l of loops) {
        expect(l.bpm, l.id).toBeGreaterThanOrEqual(lo);
        expect(l.bpm, l.id).toBeLessThanOrEqual(hi);
      }
      const synthesised = loops.filter((l) => l.render);
      expect(synthesised.some((l) => l.kind === 'drums' && !l.key)).toBe(true);
      expect(synthesised.some((l) => l.kind !== 'drums' && l.kind !== 'build' && l.key)).toBe(true);
    });
  }
});

describe('reverb and echo tails', () => {
  const energy = (c: Canvas, from: number, to: number) => {
    let e = 0;
    for (let i = from; i < to; i++) e += c.L[i] ** 2 + c.R[i] ** 2;
    return e;
  };
  for (const [name, fx] of [['reverb', (c: Canvas) => reverb(c, { size: 0.8, mix: 0.5 })], ['echo', (c: Canvas) => echo(c, 0.3, 0.5, 0.8)]] as const) {
    it(`${name} wraps its tail over a loop seam, and not over a one-shot's start`, () => {
      for (const wrap of [true, false]) {
        const c = new Canvas(SR, SR, wrap);
        c.add(Math.round(SR * 0.9), 1);
        fx(c);
        const head = energy(c, 0, SR / 4); // the first echo repeat lands at 0.2 s
        if (wrap) expect(head).toBeGreaterThan(1e-3);
        else expect(head).toBe(0);
      }
    });
  }
});
