import { describe, expect, it } from 'vitest';
import {
  beatPhase,
  crossfaderGains,
  eqKnobToDb,
  filterKnob,
  phaseCorrection,
  quantize,
  syncTempo,
  trimKnobToGain,
  nudgeGrid,
  downbeatAt,
  tapBpm,
  syncRatio,
  followerStart,
  anchorGrid,
  beatAt,
} from '../src/audio/mixmath';
import { PlayerCore } from '../src/audio/player-core';
import { firstSound } from '../src/audio/waveform';

describe('crossfader', () => {
  it('smooth curve is constant power and hits the ends', () => {
    expect(crossfaderGains(0, 'smooth')[0]).toBeCloseTo(1);
    expect(crossfaderGains(0, 'smooth')[1]).toBeCloseTo(0);
    expect(crossfaderGains(1, 'smooth')[1]).toBeCloseTo(1);
    const [a, b] = crossfaderGains(0.5, 'smooth');
    expect(a * a + b * b).toBeCloseTo(1);
  });
  it('sharp curve keeps both decks loud in the middle', () => {
    expect(crossfaderGains(0.5, 'sharp')).toEqual([1, 1]);
    expect(crossfaderGains(0, 'sharp')[1]).toBe(0);
    expect(crossfaderGains(1, 'sharp')[0]).toBe(0);
  });
});

describe('knobs', () => {
  it('EQ centre is 0 dB, left is kill, right is boost', () => {
    expect(eqKnobToDb(0.5)).toBe(0);
    expect(eqKnobToDb(0)).toBe(-40);
    expect(eqKnobToDb(1)).toBeCloseTo(6);
    expect(eqKnobToDb(0.25)).toBeLessThan(0);
  });
  it('trim centre is unity', () => {
    expect(trimKnobToGain(0.5)).toBeCloseTo(1);
    expect(trimKnobToGain(0)).toBe(0);
    expect(trimKnobToGain(1)).toBeCloseTo(Math.pow(10, 12 / 20));
  });
  it('filter knob is off in the middle and sweeps outwards', () => {
    expect(filterKnob(0.5).type).toBe('off');
    expect(filterKnob(0.1).type).toBe('lowpass');
    expect(filterKnob(0.9).type).toBe('highpass');
    expect(filterKnob(0).frequency).toBeCloseTo(60);
    expect(filterKnob(1).frequency).toBeCloseTo(8000);
  });
});

describe('sync math', () => {
  const g128 = { bpm: 128, firstBeat: 0.1 };
  const g125 = { bpm: 125, firstBeat: 0.2 };

  it('computes tempo factor, handling double/half time', () => {
    expect(syncTempo(125, 128)).toBeCloseTo(128 / 125);
    expect(syncTempo(87, 174)).toBeCloseTo(1);
    expect(syncTempo(174, 87)).toBeCloseTo(1);
    expect(syncTempo(170, 87)).toBeCloseTo(174 / 170);
    // far apart in both octaves → play at the leader's real tempo, not double time
    expect(syncTempo(180, 124)).toBeCloseTo(124 / 180);
    expect(syncTempo(90, 128)).toBeCloseTo(128 / 90);
  });

  it('phase correction aligns follower to leader', () => {
    const leaderTime = 10.37;
    const followerTime = 33.91;
    const corr = phaseCorrection(g128, leaderTime, g125, followerTime);
    expect(Math.abs(corr)).toBeLessThanOrEqual(60 / 125 / 2 + 1e-9);
    expect(beatPhase(g125, followerTime + corr)).toBeCloseTo(beatPhase(g128, leaderTime), 6);
  });

  it('quantizes to the nearest beat', () => {
    const beat = 60 / 128;
    expect(quantize(g128, 0.1 + 4 * beat + 0.01)).toBeCloseTo(0.1 + 4 * beat);
  });
});

describe('PlayerCore', () => {
  const ramp = new Float32Array(1000).map((_, i) => i / 1000);

  it('plays forward at tempo 1 after the rate ramps up', () => {
    const p = new PlayerCore();
    p.load([new Float32Array(10000)], 48000, 48000);
    p.playing = true;
    const out = new Float32Array(2000);
    p.process(out, null, 2000);
    // ~2 ms ramp-up (smoothing), then exactly 1 source frame per output frame
    expect(p.position).toBeGreaterThan(1850);
    expect(p.position).toBeLessThan(2000);
    expect(p.rate).toBe(1);
  });

  it('wraps inside a loop', () => {
    const p = new PlayerCore();
    p.load([ramp], 48000, 48000);
    p.playing = true;
    p.loop = { start: 100, end: 200 };
    p.seek(150);
    const out = new Float32Array(2000);
    p.process(out, null, 2000);
    expect(p.position).toBeGreaterThanOrEqual(100);
    expect(p.position).toBeLessThan(200);
  });

  it('stops and flags end of track', () => {
    const p = new PlayerCore();
    p.load([ramp], 48000, 48000);
    p.playing = true;
    p.seek(990);
    const out = new Float32Array(2000);
    p.process(out, null, 2000);
    expect(p.playing).toBe(false);
    expect(p.ended).toBe(true);
  });

  it('can scratch backwards', () => {
    const p = new PlayerCore();
    p.load([ramp], 48000, 48000);
    p.seek(800);
    p.scratching = true;
    p.scratchRate = -1;
    const out = new Float32Array(1000);
    p.process(out, null, 1000);
    expect(p.position).toBeLessThan(800);
  });
});

describe('PlayerCore key shift', () => {
  const SR = 48000;
  const tone = new Float32Array(SR * 2).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 300 * i) / SR));
  const freqOf = (p: PlayerCore) => {
    const out = new Float32Array(SR);
    for (let i = 0; i < SR; i += 128) p.process(out.subarray(i, i + 128), null, 128);
    let first = -1;
    let last = -1;
    let n = 0;
    for (let i = SR / 2 + 1; i < SR; i++)
      if (out[i - 1] < 0 && out[i] >= 0) {
        if (first < 0) first = i;
        last = i;
        n++;
      }
    return ((n - 1) * SR) / (last - first);
  };

  it('raises the key without changing speed', () => {
    const p = new PlayerCore();
    p.load([tone], SR, SR);
    p.playing = true;
    p.keyShift = 12;
    expect(freqOf(p) / 600).toBeCloseTo(1, 1);
    expect(p.position).toBeGreaterThan(SR * 0.95); // still one second of audio per second
    expect(p.position).toBeLessThan(SR * 1.01);
  });

  it('key lock keeps the pitch when the tempo changes', () => {
    const p = new PlayerCore();
    p.load([tone], SR, SR);
    p.playing = true;
    p.tempo = 1.25;
    p.keyLock = true;
    expect(freqOf(p) / 300).toBeCloseTo(1, 1);
    expect(p.position).toBeGreaterThan(SR * 1.2); // but it plays 25 % faster
  });
});

describe('PlayerCore beat-locked key lock', () => {
  const SR = 48000;
  const tone = new Float32Array(SR * 7).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / SR));
  /** largest sample-to-sample step of the output (a 220 Hz tone at 0.5 steps at most ~0.0144) */
  const maxStep = (change: (p: PlayerCore, block: number) => void) => {
    const p = new PlayerCore();
    p.load([tone], SR, SR);
    p.grid = { first: 0, beat: 24000 };
    p.keyLock = true;
    p.tempo = 0.97;
    p.playing = true;
    let max = 0;
    let prev = 0;
    const out = new Float32Array(128);
    for (let b = 0; b < (SR * 6) / 128; b++) {
      change(p, b);
      p.process(out, null, 128, b * 128);
      for (let k = 0; k < 128; k++) {
        if (b > 20) max = Math.max(max, Math.abs(out[k] - prev));
        prev = out[k];
      }
    }
    return max;
  };

  it('a pitch-fader ride never clicks (the grain glides to its new size)', () => {
    expect(maxStep((p, b) => (p.tempo = 0.97 + Math.min(0.06, b * 0.00003)))).toBeLessThan(0.02);
  });

  it('nudges never click', () => {
    expect(maxStep((p, b) => {
      p.tempo = 1.005;
      p.bend = b % 200 < 30 ? 0.02 : 0;
    })).toBeLessThan(0.02);
  });
});

describe('beat-grid editing', () => {
  it('nudges the grid and keeps the first downbeat inside the first bar', () => {
    expect(nudgeGrid({ bpm: 120, firstBeat: 0.1 }, 0.01).firstBeat).toBeCloseTo(0.11);
    expect(nudgeGrid({ bpm: 120, firstBeat: 0.005 }, -0.01).firstBeat).toBeCloseTo(1.995); // wraps within the 2 s bar
  });

  it('puts a downbeat at the playhead, so bar numbers follow it', () => {
    const g = downbeatAt(120, 33.3); // bar = 2 s
    expect(g.firstBeat).toBeCloseTo(1.3);
    expect(((33.3 - g.firstBeat) / 2) % 1).toBeCloseTo(0); // 33.3 s is on a bar line
  });

  it('tap tempo needs 4 taps and ignores a stray gap', () => {
    expect(tapBpm([0, 0.5, 1])).toBe(0);
    expect(tapBpm([0, 0.5, 1, 1.5, 2])).toBe(120);
    expect(tapBpm([0, 0.469, 0.938, 1.406, 5, 5.469])).toBeCloseTo(128, 0); // the 3.6 s pause is skipped
  });
});

describe('mix-in alignment', () => {
  const lead = { bpm: 128, firstBeat: 0.05 };
  const inc = { bpm: 124, firstBeat: 1.0 };

  it('syncRatio: incoming beats per leader beat', () => {
    expect(syncRatio(124, 128)).toBe(1);
    expect(syncRatio(87, 174)).toBe(0.5); // 87 plays at 87 under a 174 leader: one beat per two
    expect(syncRatio(174, 87)).toBe(2);
    expect(syncRatio(70, 172)).toBe(0.5); // sped up to 86, half time
    expect(syncRatio(172, 70)).toBe(2);
  });

  it('phaseCorrection lines up half / double time', () => {
    // follower plays 2 beats per leader beat: leader at beat 10.5 → follower must sit on a beat
    const f = { bpm: 256, firstBeat: 0 };
    const lt = 0.05 + 10.5 * (60 / 128);
    const c = phaseCorrection(lead, lt, f, 0.1 * (60 / 256), 2);
    expect(c).toBeCloseTo(-0.1 * (60 / 256), 6);
  });

  it('on time: the cue meets the mix point', () => {
    const start = 0.05 + 64 * (60 / 128);
    expect(followerStart(lead, start, start, inc, 1.0)).toBeCloseTo(1.0, 9);
  });

  for (const ratio of [1, 2, 0.5]) {
    it(`late by 2.25 leader beats: the incoming starts 2.25 × ${ratio} of its beats in, on the leader's phase`, () => {
      const f = { bpm: 124, firstBeat: 1.0 };
      const start = 0.05 + 64 * (60 / 128);
      const at = start + 2.25 * (60 / 128);
      const cue = 1.0 + 32 * (60 / 124); // Aggressive cueIn: a beat of its own grid
      const t = followerStart(lead, start, at, f, cue, ratio);
      expect(beatAt(f, t) - beatAt(f, cue)).toBeCloseTo(2.25 * ratio, 6);
    });
  }

  it('snaps an off-grid cue onto the beat', () => {
    const start = 0.05 + 64 * (60 / 128);
    const t = followerStart(lead, start, start, inc, 1.013);
    expect(t).toBeCloseTo(1.0, 6);
  });

  it('anchorGrid counts bars from where the sound starts', () => {
    const g = { bpm: 124, firstBeat: 0.032 }; // detected phase only: 1 s of silence is 2 beats + 32 ms
    expect(anchorGrid(g, 1.0).firstBeat).toBeCloseTo(0.032 + 2 * (60 / 124), 9);
    expect(anchorGrid(g, 0.01)).toEqual(g); // music from the start: unchanged
  });

  it('firstSound finds the first bin above -30 dB of the peak', () => {
    const peaks = new Float32Array(300);
    peaks[150] = 0.01; // below 3 % of the peak: noise
    peaks[200] = 0.5;
    peaks[250] = 1;
    expect(firstSound({ binsPerSec: 100, peaks, lows: new Float32Array(300) })).toBeCloseTo(2.0);
    expect(firstSound({ binsPerSec: 100, peaks: new Float32Array(10), lows: new Float32Array(10) })).toBe(0);
  });
});

describe('PlayerCore scheduled start', () => {
  const SR = 48000;
  /** source with an impulse every 24000 frames (a 120 BPM beat at 48 kHz) */
  const clicks = () => {
    const x = new Float32Array(SR * 6);
    for (let i = 0; i < x.length; i += 24000) x[i] = 1;
    return x;
  };
  /** renders from output frame `from`; output frames where impulses are heard */
  const heard = (p: PlayerCore, from: number, frames = SR * 2) => {
    const at: number[] = [];
    for (let i = 0; i < frames; i += 128) {
      const out = new Float32Array(128);
      p.process(out, null, 128, from + i);
      for (let k = 0; k < 128; k++) if (Math.abs(out[k]) > 0.3) at.push(from + i + k);
    }
    return at;
  };
  // the first sample is faded in (64 frames against a click), so the next beat is checked: it lands one beat later
  const firstClick = (p: PlayerCore, from: number, tempo = 1) => (heard(p, from)[0] ?? NaN) - 24000 / tempo;

  it('a beat cued at a source frame is heard exactly at the scheduled frame', () => {
    const p = new PlayerCore();
    p.load([clicks()], SR, SR);
    p.playAt(24000, 10000);
    expect(p.playing).toBe(true); // reports playing while it waits
    expect(Math.abs(firstClick(p, 0) - 10000)).toBeLessThanOrEqual(1);
  });

  it('includes the key shifter delay (beat-locked) when the key is shifted', () => {
    const p = new PlayerCore();
    p.load([clicks()], SR, SR);
    p.grid = { first: 0, beat: 24000 };
    p.keyShift = -2;
    p.tempo = 1.03;
    p.keyLock = true;
    expect(p.latency).toBeGreaterThan(100);
    p.playAt(48000, 20000);
    expect(Math.abs(firstClick(p, 0, 1.03) - 20000)).toBeLessThanOrEqual(2);
  });

  it('started late, it catches up instead of shifting the beat', () => {
    const p = new PlayerCore();
    p.load([clicks()], SR, SR);
    p.playAt(24000, 1000); // already past when rendering starts at frame 5000
    // source frame 48000 is heard where it would have been: 1000 + 24000
    expect(Math.abs(heard(p, 5000)[0] - 25000)).toBeLessThanOrEqual(1);
  });

  it('after a seek the key shifter is back on the beat at once', () => {
    const p = new PlayerCore();
    p.load([clicks()], SR, SR);
    p.grid = { first: 0, beat: 24000 };
    p.keyShift = -2;
    p.tempo = 1.03;
    p.keyLock = true;
    p.playAt(0, 0);
    heard(p, 0, SR); // play a second
    p.seek(3 * 24000 + 7000); // 0.29 beats before beat 4, at the start of the next block (frame SR)
    const lat = p.latency;
    const at = heard(p, SR, SR)[0];
    expect(Math.abs(at - (SR + 17000 / 1.03 + lat))).toBeLessThanOrEqual(2);
  });

  it('pause cancels a pending start', () => {
    const p = new PlayerCore();
    p.load([clicks()], SR, SR);
    p.playAt(24000, 10000);
    p.stop();
    expect(heard(p, 0)).toEqual([]);
  });
});

describe('bars / phrases and stored grids', () => {
  it('phaseCorrection lines up bars and phrases, not only beats', async () => {
    const { phaseCorrection: pc } = await import('../src/audio/mixmath');
    const g = { bpm: 120, firstBeat: 0 }; // beat 0.5 s, bar 2 s
    // leader on beat 5 (2nd beat of bar 2), follower on beat 2: beats already in phase
    expect(pc(g, 2.5, g, 1, 1, 1)).toBeCloseTo(0);
    expect(pc(g, 2.5, g, 1, 1, 4)).toBeCloseTo(-0.5); // to beat 1 (= 5 mod 4)
    expect(pc(g, 2.5 + 0.1, g, 1, 1, 4)).toBeCloseTo(-0.4); // phase too
    expect(pc(g, 13 * 0.5, g, 1, 1, 32)).toBeCloseTo(5.5); // beat 13 of the phrase: 11 beats on
    expect(pc(g, 2.5, g, 0.5, 2, 4)).toBeCloseTo(0.5); // half time: leader beat 5 = follower beat 10 ≡ 2 (mod 4), follower on 1
  });

  it('re-anchors a legacy grid only when its first beat lies in silence', async () => {
    const { reanchorStored } = await import('../src/audio/mixmath');
    const legacy = { bpm: 120, firstBeat: 0.2 }; // phase only; the music starts at 1.2 s (beat 2)
    expect(reanchorStored(legacy, 1.2, false, false)).toEqual({ bpm: 120, firstBeat: 1.2 });
    expect(reanchorStored(legacy, 0.25, false, false)).toBeNull(); // first beat on the first sound
    expect(reanchorStored(legacy, 1.2, true, false)).toBeNull(); // hand-edited: never
    expect(reanchorStored({ bpm: 0, firstBeat: 0 }, 3, false, false)).toBeNull();
  });

  it('moves a possibly hand-set grid by whole bars only, keeping its downbeat', async () => {
    const { reanchorStored } = await import('../src/audio/mixmath');
    // downbeat set by hand on a 5 s lead-in, stored wrapped into the first bar (1 s); the first sound is a pickup at 4.5 s
    const g = { bpm: 120, firstBeat: 1 };
    expect(reanchorStored(g, 4.5, false, true)).toEqual({ bpm: 120, firstBeat: 3 }); // bar line before the pickup
    expect(reanchorStored(g, 1.5, false, true)).toBeNull(); // less than a bar of silence
  });
});

describe('filter knob node settings (no clicks)', () => {
  it('centre is a pass-through of the current type; switching sides starts the new type from its pass-through end', async () => {
    const { filterNodeSetting } = await import('../src/audio/mixmath');
    expect(filterNodeSetting(0.5, 'lowpass', 24000)).toEqual({ type: 'lowpass', frequency: 24000, q: 0.707 });
    expect(filterNodeSetting(0.5, 'highpass', 24000)).toEqual({ type: 'highpass', frequency: 0, q: 0.707 });
    const lp = filterNodeSetting(0.3, 'lowpass', 24000);
    expect(lp.type).toBe('lowpass');
    expect(lp.from).toBeUndefined(); // same type: just glide
    expect(filterNodeSetting(0.7, 'lowpass', 24000)).toMatchObject({ type: 'highpass', from: 0 });
    expect(filterNodeSetting(0.3, 'highpass', 24000)).toMatchObject({ type: 'lowpass', from: 24000 });
  });
});
