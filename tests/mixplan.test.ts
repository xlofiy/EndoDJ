import { describe, expect, it, vi } from 'vitest';
import { syncTempo } from '../src/audio/mixmath';
import { aggressiveBars, blendPosition, planAggressive, planMixOut } from '../src/app/mixplan';

const grid = { bpm: 120, firstBeat: 0 }; // bar = 2 s, phrase (8 bars) = 16 s

describe('mix-out planning', () => {
  it('starts the blend where the outro starts', () => {
    const sections = [
      { start: 0, end: 160, label: 'Drop' as const },
      { start: 160, end: 200, label: 'Outro' as const },
    ];
    expect(planMixOut(200, grid, sections, 16)).toEqual({ start: 160, end: 176 });
  });

  it('otherwise starts on the last phrase boundary that leaves room for the blend', () => {
    const p = planMixOut(200, grid, [], 16); // latest start 183.5 → phrase boundary 176
    expect(p).toEqual({ start: 176, end: 192 });
    expect(p.end).toBeLessThan(200);
  });

  it('falls back to the last bar when the phrase boundary is too early', () => {
    // latest start 199.5 - 30 = 169.5 → phrase 160 is 9.5 s away (> 8): use bar 168
    expect(planMixOut(200, grid, [], 30)).toEqual({ start: 168, end: 198 });
  });

  it('ignores an outro that is too short for the blend or too early', () => {
    const late = [{ start: 0, end: 190, label: 'Drop' as const }, { start: 190, end: 200, label: 'Outro' as const }];
    expect(planMixOut(200, grid, late, 16).start).toBe(176);
    const early = [{ start: 0, end: 40, label: 'Intro' as const }, { start: 40, end: 60, label: 'Outro' as const }];
    expect(planMixOut(200, grid, early, 16).start).toBe(176);
  });

  it('works without a beat grid and on very short tracks', () => {
    expect(planMixOut(100, null, [], 12)).toEqual({ start: 87.5, end: 99.5 });
    const p = planMixOut(10, grid, [], 16);
    expect(p.start).toBeGreaterThanOrEqual(0);
    expect(p.end).toBeLessThanOrEqual(10);
  });
});

describe('blend shapes', () => {
  it('fade moves straight across; layer holds both tracks through the middle', () => {
    expect([0, 0.5, 1].map((t) => blendPosition(t, 'fade'))).toEqual([0, 0.5, 1]);
    expect([0, 0.25, 0.5, 0.75, 1].map((t) => blendPosition(t, 'layer'))).toEqual([0, 0.5, 0.5, 0.5, 1]);
  });
});

describe('Calm (the default) is pinned to the original plans', () => {
  const D = (start: number, end: number) => ({ start, end, label: 'Drop' as const });
  // outputs recorded from planMixOut before the Mixing setting existed
  const cases: [Parameters<typeof planMixOut>, { start: number; end: number }][] = [
    [[200, grid, [D(0, 160), { start: 160, end: 200, label: 'Outro' }], 32], { start: 160, end: 192 }],
    [[200, grid, [], 32], { start: 160, end: 192 }],
    [[200, grid, [], 60], { start: 138, end: 198 }],
    [[100, null, [], 12], { start: 87.5, end: 99.5 }],
    [[10, grid, [], 32], { start: 0, end: 5 }],
    [
      [300.7, { bpm: 174, firstBeat: 0.37 }, [{ start: 0, end: 22.44, label: 'Intro' }, D(22.44, 110.7), { start: 110.7, end: 300.7, label: 'Break' }], (16 * 240) / 174],
      { start: 276.23206896551727, end: 298.30103448275867 },
    ],
    [
      [412.3, { bpm: 128, firstBeat: 0.12 }, [{ start: 0, end: 30.12, label: 'Intro' }, D(30.12, 330.12), { start: 330.12, end: 412.3, label: 'Outro' }], 15],
      { start: 330.12, end: 345.12 },
    ],
    [[245.5, { bpm: 126, firstBeat: 0.05 }, [{ start: 0, end: 245.5, label: 'Main' }], 12], { start: 228.62142857142857, end: 240.62142857142857 }],
  ];
  it.each(cases)('plan %#', (args, want) => {
    const p = planMixOut(...args);
    expect(p).toEqual(want); // exactly start / end: no cue or swap point, so the bass swaps halfway as before
  });

  it('keeps the original crossfader shapes', () => {
    const ts = [0, 0.1, 0.3, 0.6, 0.8, 0.9, 1];
    expect(ts.map((t) => blendPosition(t, 'layer'))).toEqual([0, 0.2, 0.5, 0.5, 0.6000000000000001, 0.8, 1]);
    expect(ts.map((t) => blendPosition(t, 'layer', 'calm'))).toEqual(ts.map((t) => blendPosition(t, 'layer')));
    expect(ts.map((t) => blendPosition(t, 'fade', 'aggressive'))).toEqual(ts);
  });

  it('loads saved settings from before the Mixing setting as Calm', async () => {
    const store = new Map([['endodj.automix.v1', JSON.stringify({ style: 'fade', fadeSeconds: 20, blendBars: 16, harmonic: false, loopEveryMix: true })]]);
    vi.stubGlobal('window', {}); // automix imports the library module, which looks for the desktop bridge
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: () => {} });
    const { Automix } = await import('../src/app/automix');
    expect(Automix.loadSettings()).toMatchObject({ style: 'fade', fadeSeconds: 20, energy: 'calm' });
    store.clear();
    expect(Automix.loadSettings().energy).toBe('calm');
    vi.unstubAllGlobals();
  });
});

describe('Aggressive mixing', () => {
  const g128 = { bpm: 128, firstBeat: 0.2 };
  const bar = 240 / 128;
  const at = (b: number) => g128.firstBeat + b * bar; // time of bar b
  // intro 16 bars, drop 32, break 16, drop 32, outro 32 (128 bars ≈ 4 min)
  const song = {
    duration: at(128) + 1.3,
    grid: g128,
    sections: [
      { start: 0, end: at(16), label: 'Intro' as const },
      { start: at(16), end: at(48), label: 'Drop' as const },
      { start: at(48), end: at(64), label: 'Break' as const },
      { start: at(64), end: at(96), label: 'Drop' as const },
      { start: at(96), end: at(128) + 1.3, label: 'Outro' as const },
    ],
  };
  const calm16 = 16 * bar;
  const isBar = (t: number, gr: { bpm: number; firstBeat: number }) => {
    const b = ((t - gr.firstBeat) * gr.bpm) / 240;
    return Math.abs(b - Math.round(b)) < 1e-6;
  };

  it('halves the blend into 4, 8 or 16 whole bars', () => {
    expect([8, 16, 32, 6.4, 3].map(aggressiveBars)).toEqual([4, 8, 16, 4, 4]);
  });

  it('leaves after the first drop, with the incoming drop landing on the bass swap', () => {
    const p = planAggressive(song, song, calm16, song.grid.firstBeat);
    expect(p.end).toBeCloseTo(at(48), 9); // end of the first drop
    expect(p.start).toBeCloseTo(at(40), 9); // 8 bars (half of 16) before it
    expect(p.swapAt).toBe(p.end);
    expect(p.cueIn).toBeCloseTo(at(8), 9); // 8 bars before the incoming drop at bar 16
    // the incoming plays (end - start) of beat-matched time from cueIn: its drop is exactly at the swap
    expect(p.cueIn! + (p.end - p.start)).toBeCloseTo(song.sections[1].start, 9);
    expect(p.start).toBeLessThan(planMixOut(song.duration, song.grid, song.sections, 8 * bar).start);
  });

  it('plays at least 8 bars alone after coming in on a drop, then takes the next drop', () => {
    // came in at bar 16 (its drop): the first drop ends at 48 → blend 40…48 is ≥ 8 bars away: taken
    expect(planAggressive(song, song, calm16, at(16) + 0.5).end).toBeCloseTo(at(48), 9);
    // came in at bar 36: 36 + 8 > 40, so it waits for the second drop (ends at bar 96)
    expect(planAggressive(song, song, calm16, at(36)).end).toBeCloseTo(at(96), 9);
  });

  it('leaves a 16-bar drop it came in on, although planning starts a few seconds late (loading)', () => {
    const short = { ...song, sections: [song.sections[0], { start: at(16), end: at(32), label: 'Drop' as const }, { start: at(32), end: song.duration, label: 'Outro' as const }] };
    const p = planAggressive(short, song, calm16, at(16) + 3);
    expect(p.start).toBeCloseTo(at(24), 9);
    expect(p.end).toBeCloseTo(at(32), 9);
  });

  it('falls back to the Calm plan, without cue or swap point, on a track too short for the blend', () => {
    const tiny = { duration: 20, grid: g128, sections: [] };
    const p = planAggressive(tiny, song, calm16, 0.2);
    expect(p).toEqual(planMixOut(20, g128, [], 8 * bar));
    expect(p.end).toBeLessThan(20);
  });

  it('without a drop, leaves on a phrase boundary 4 phrases on, never later than Calm', () => {
    const flat = { duration: at(128) + 1.3, grid: g128, sections: [{ start: 0, end: at(128) + 1.3, label: 'Main' as const }] };
    const p = planAggressive(flat, flat, calm16, at(3));
    expect(p.end).toBeCloseTo(at(40), 9); // first phrase line ≥ bar 35
    expect(p.cueIn).toBe(g128.firstBeat); // no drop to land: from the first beat, like Calm
    const late = planAggressive(flat, flat, calm16, at(110));
    const calm = planMixOut(flat.duration, flat.grid, flat.sections, 8 * bar);
    expect(late.start).toBeCloseTo(calm.start, 9);
    expect(late.end).toBeLessThan(flat.duration);
  });

  it('keeps every point on the beat grid for odd tempos and offsets, also at half / double time', () => {
    for (const [bpmIn, leader] of [
      [128, 128],
      [87, 174],
      [174, 87],
      [140, 132],
    ] as const) {
      const gOut = { bpm: leader, firstBeat: 0.37 };
      const bo = 240 / leader;
      const out = {
        duration: 400,
        grid: gOut,
        sections: [
          { start: 0, end: 0.37 + 32 * bo, label: 'Intro' as const },
          { start: 0.37 + 32 * bo, end: 0.37 + 64 * bo, label: 'Drop' as const },
          { start: 0.37 + 64 * bo, end: 400, label: 'Outro' as const },
        ],
      };
      const gIn = { bpm: bpmIn, firstBeat: 0.11 };
      const bi = 240 / bpmIn;
      const inc = {
        duration: 300,
        grid: gIn,
        sections: [
          { start: 0, end: 0.11 + 32 * bi, label: 'Intro' as const },
          { start: 0.11 + 32 * bi, end: 300, label: 'Drop' as const },
        ],
      };
      const p = planAggressive(out, inc, 16 * bo, 0.37, leader);
      for (const t of [p.start, p.end, p.swapAt!]) expect(isBar(t, gOut)).toBe(true);
      expect(isBar(p.cueIn!, gIn)).toBe(true);
      expect(p.end).toBeLessThan(out.duration);
      // beats the incoming plays during the blend = blend beats × its sync ratio (1, or 2 / 0.5 at half / double time)
      const outBeats = ((p.end - p.start) * leader) / 60;
      const ratio = (syncTempo(bpmIn, leader) * bpmIn) / leader;
      expect(p.cueIn! + (outBeats * ratio * 60) / bpmIn).toBeCloseTo(inc.sections[1].start, 9);
    }
  });

  it('ignores a drop in the incoming second half or too early for the blend', () => {
    const early = { ...song, sections: [{ start: 0, end: at(2), label: 'Intro' as const }, { start: at(2), end: song.duration, label: 'Drop' as const }] };
    expect(planAggressive(song, early, calm16, at(0)).cueIn).toBe(g128.firstBeat);
    const late = { ...song, sections: [{ start: 0, end: at(100), label: 'Intro' as const }, { start: at(100), end: song.duration, label: 'Drop' as const }] };
    expect(planAggressive(song, late, calm16, at(0)).cueIn).toBe(g128.firstBeat);
  });

  it('brings the incoming track in and the outgoing one out faster', () => {
    expect([0, 0.0625, 0.125, 0.5, 0.875, 0.9375, 1].map((t) => blendPosition(t, 'layer', 'aggressive'))).toEqual([0, 0.25, 0.5, 0.5, 0.5, 0.75, 1]);
  });
});

describe('late start', async () => {
  const { lateCue } = await import('../src/app/mixplan');
  it('counts from the plan when less than a phrase late', () => {
    expect(lateCue(grid, 100, 110)).toBe(100); // 20 beats late
  });
  it('moves on by whole phrases, so the next track starts at most a phrase in', () => {
    expect(lateCue(grid, 100, 150)).toBe(148); // 100 beats late: 3 phrases on, 4 beats left
    expect(lateCue(grid, 100, 116.5)).toBe(116); // 33 beats late
  });
});

describe('hand-edited grids count phrases from the music, not the first bar', async () => {
  const { anchorBars, downbeatAt, nudgeGrid, beatAt, followerStart, syncRatio } = await import('../src/audio/mixmath');
  const { lateCue } = await import('../src/app/mixplan');
  const { detectSections } = await import('../src/audio/sections');
  const sound = 9.93; // music starts after ~10 s of silence
  const fresh = { bpm: 128, firstBeat: sound }; // a fresh analysis: anchored at the first sound
  const bar = 240 / 128;

  it('nudging by 10 ms moves the mix point by 10 ms, not by whole bars', () => {
    const before = planMixOut(300, fresh, [], 16 * bar);
    for (const d of [0.01, -0.01]) {
      const edited = anchorBars(nudgeGrid(fresh, d), sound); // what App.setGrid stores
      expect(edited.firstBeat).toBeCloseTo(sound + d, 9);
      expect(planMixOut(300, edited, [], 16 * bar).start - before.start).toBeCloseTo(d, 9);
      // without anchoring, the wrapped first beat (within the first bar) shifts the phrases by whole bars
      const wrapped = nudgeGrid(fresh, d);
      expect(Math.abs(planMixOut(300, wrapped, [], 16 * bar).start - before.start - d)).toBeGreaterThan(bar - 0.02);
    }
  });

  it('a downbeat set at the playhead keeps that bar line, phrases still start where the music does', () => {
    const g = anchorBars(downbeatAt(128, 61.2), sound);
    expect(((61.2 - g.firstBeat) / bar) % 1).toBeCloseTo(0, 9); // 61.2 s is a bar line
    expect(Math.abs(g.firstBeat - sound)).toBeLessThanOrEqual(bar / 2);
    expect(anchorBars(g, sound)).toBe(g); // idempotent: stored again, unchanged
  });

  it('a nudge across 0 keeps the first phrase at the start (slightly negative first beat, not a bar later)', () => {
    const g = anchorBars(nudgeGrid({ bpm: 128, firstBeat: 0.004 }, -0.01), 0);
    expect(g.firstBeat).toBeCloseTo(-0.006, 9);
    const wf = { binsPerSec: 100, peaks: new Float32Array(30000).fill(0.5), lows: new Float32Array(30000).fill(0.5) };
    for (const s of detectSections(wf, g, 300)) expect(Number.isFinite(s.start) && Number.isFinite(s.end)).toBe(true);
  });

  it('never cues more than 50 ms before the track starts', () => {
    const g = anchorBars({ bpm: 128, firstBeat: 1.0 }, 0); // nearest bar line would be at -0.875 s
    expect(g.firstBeat).toBeCloseTo(1.0, 9);
  });

  // a late start at half / double time keeps the incoming phrases on the leader's (plan start = a leader phrase boundary)
  for (const [inBpm, leadBpm] of [[124, 126], [87, 174], [174, 87]]) {
    it(`late start ${inBpm} under ${leadBpm}: incoming phrase position follows the leader's, at most one leader step in`, () => {
      const lead = { bpm: leadBpm, firstBeat: 0.37 };
      const inc = { bpm: inBpm, firstBeat: 2.11 };
      const ratio = syncRatio(inBpm, leadBpm);
      const planStart = lead.firstBeat + 32 * 5 * (60 / leadBpm); // phrase 5
      for (const lateBeats of [3, 37, 70, 101.5]) {
        const at = planStart + lateBeats * (60 / leadBpm);
        const t = followerStart(lead, lateCue(lead, planStart, at, ratio), at, inc, inc.firstBeat, ratio);
        const inBeats = beatAt(inc, t) - beatAt(inc, inc.firstBeat);
        const want = lateBeats * ratio;
        const off = (((inBeats - want) % 32) + 32) % 32; // whole incoming phrases apart
        expect(Math.min(off, 32 - off)).toBeCloseTo(0, 6);
        expect(inBeats).toBeLessThan(32 * Math.max(1, ratio) + 1e-6); // within one leader step of its intro
        expect(inBeats).toBeGreaterThanOrEqual(-1e-6);
      }
    });
  }
});
