/**
 * Loop Lab catalogue for EDM, rave, techno, eurobeat, hardstyle, Jersey club, scene/electro, breakcore and hyperpop:
 *  - CC0 (public-domain) loops and FX from OpenGameArt, cut/verified by the pipeline described
 *    in docs/THIRD_PARTY.md and shipped in public/loops/ (first in the list), and
 *  - original loops and FX synthesised from code in this repository (MIT).
 * Everything is free to use in mixes, streams and releases.
 */
import { loudnessDb } from '../audio/loudness';
import { Canvas, biquad, clap, crush, cymbal, echo, hat, highpassCoeffs, kick, midiToHz, noise, peakingCoeffs, reverb, sawBL, snare, squareBL, sweep, synth, SVF, softClip, TAU, truePeak, varispeed, type SynthNote } from './dsp';

export type Genre = 'EDM' | 'Rave' | 'Techno' | 'Eurobeat' | 'Aero' | 'Hardstyle' | 'Jersey Club' | 'Scene' | 'Breakcore' | 'Hyperpop' | 'FX' | 'DJ FX';
export const GENRES: Genre[] = ['EDM', 'Rave', 'Techno', 'Eurobeat', 'Aero', 'Hardstyle', 'Jersey Club', 'Scene', 'Breakcore', 'Hyperpop', 'FX', 'DJ FX'];

/** licences allowed for bundled audio (redistributable; CC-BY needs the visible credit) */
export type License = 'CC0' | 'PD' | 'CC-BY 3.0' | 'CC-BY 4.0';

export interface LoopDef {
  id: string;
  name: string;
  genre: Genre;
  kind: 'drums' | 'bass' | 'synth' | 'build' | 'sfx';
  /** 0 for one-shot sound effects */
  bpm: number;
  bars: number;
  /** length in seconds for one-shots */
  seconds?: number;
  /** has a steady kick/snare pulse that BPM detection can lock onto */
  steadyBeat: boolean;
  /** musical key ("Am", "F#"…); omitted for unpitched drums, FX and unclear material */
  key?: string;
  /** synthesised loops: draws the sound into the canvas */
  render?: (c: Canvas, bpm: number) => void;
  /** bundled recordings: file name in public/loops/ (starts on a downbeat, exact bar length) */
  file?: string;
  credit?: { title: string; author: string; url: string; license: License };
}

const OGA = 'https://opengameart.org/content/';

/** Bundled CC0 material (BPM / key / length verified when cut — see docs/THIRD_PARTY.md). */
const BUNDLED: LoopDef[] = [
  {
    id: 'cc0-techno-oioioi',
    name: 'OIOI Warehouse',
    genre: 'Techno',
    kind: 'drums',
    bpm: 110,
    bars: 8,
    steadyBeat: true,
    key: 'Bm',
    file: 'cc0-techno-oioioi.ogg',
    credit: { title: 'OIOIOIOIOIOI', author: 'cinameng', url: `${OGA}oioioioioioi`, license: 'CC0' },
  },
  {
    id: 'cc0-techno-tense-drums',
    name: 'Tense Bass Drums',
    genre: 'Techno',
    kind: 'drums',
    bpm: 140,
    bars: 2,
    steadyBeat: true,
    key: 'D',
    file: 'cc0-techno-tense-drums.ogg',
    credit: { title: 'Tense Bass Boost Drum Loop 140 BPM', author: 'Fupi', url: `${OGA}tense-bass-boost-drum-loop-140-bpm`, license: 'CC0' },
  },
  {
    id: 'cc0-edm-technomania',
    name: 'Technomania Drop',
    genre: 'EDM',
    kind: 'synth',
    bpm: 142,
    bars: 8,
    steadyBeat: true,
    key: 'Bm',
    file: 'cc0-edm-technomania.ogg',
    credit: { title: "Technomania101 - 2000's europop electronic dance music", author: 'Fupi', url: `${OGA}technomania101-2000s-europop-electronic-dance-music`, license: 'CC0' },
  },
  {
    id: 'cc0-eurobeat-fever-stadium',
    name: 'Fever Stadium',
    genre: 'Eurobeat',
    kind: 'synth',
    bpm: 165,
    bars: 8,
    steadyBeat: true,
    file: 'cc0-eurobeat-fever-stadium.ogg',
    credit: { title: 'Fever Stadium', author: 'MintoDog', url: `${OGA}fever-stadium`, license: 'CC0' },
  },
  {
    id: 'cc0-eurobeat-fever-climax',
    name: 'Fever Stadium Climax',
    genre: 'Eurobeat',
    kind: 'synth',
    bpm: 180,
    bars: 8,
    steadyBeat: true,
    file: 'cc0-eurobeat-fever-climax.ogg',
    credit: { title: 'Fever Stadium (climax version)', author: 'MintoDog', url: `${OGA}fever-stadium`, license: 'CC0' },
  },
  {
    id: 'cc0-eurobeat-super-santa',
    name: 'Super Santa Claus',
    genre: 'Eurobeat',
    kind: 'synth',
    bpm: 170,
    bars: 8,
    steadyBeat: true,
    key: 'Am',
    file: 'cc0-eurobeat-super-santa.ogg',
    credit: { title: 'Super Santa Claus', author: 'MintoDog', url: `${OGA}super-santa-claus`, license: 'CC0' },
  },
  {
    id: 'cc0-aero-brassy-bubbles',
    name: 'Brassy Bubbles',
    genre: 'Aero',
    kind: 'synth',
    bpm: 120,
    bars: 8,
    steadyBeat: true,
    key: 'G',
    file: 'cc0-aero-brassy-bubbles.ogg',
    credit: { title: 'Brassy Bubbles', author: 'Technodono', url: `${OGA}brassy-bubbles`, license: 'CC0' },
  },
  {
    id: 'cc0-edm-simple-drumbeat',
    name: 'Simple Drumbeat',
    genre: 'EDM',
    kind: 'drums',
    bpm: 140,
    bars: 8,
    steadyBeat: true,
    file: 'cc0-edm-simple-drumbeat.ogg',
    credit: { title: 'simple drumbeat', author: 'Turnovus', url: `${OGA}simple-drumbeat`, license: 'CC0' },
  },
  {
    id: 'cc0-rave-wuffly',
    name: 'Ravey Wuffly Land',
    genre: 'Rave',
    kind: 'synth',
    bpm: 125,
    bars: 8,
    steadyBeat: true,
    file: 'cc0-rave-wuffly.ogg',
    credit: { title: 'Things Got a Bit Ravey in Wuffly Land Tonight', author: 'Spring Spring', url: `${OGA}things-got-a-bit-ravey-in-wuffly-land-tonight`, license: 'CC0' },
  },
  ...(
    [
      ['cc0-vinyl-start-aidanwalker', 'Vinyl Spin-Up', 4.1, 'Vinyl', 'Aidan_Walker', 'vinyl'],
      ['cc0-siren-aquinn', 'Alarm Siren', 4, 'Sirens and Alarm Noise', 'aquinn', 'sirens-and-alarm-noise'],
      ['cc0-distant-boom-nenadsimic', 'Distant Boom', 4, 'Muffled Distant Explosion', 'NenadSimic', 'muffled-distant-explosion'],
      ['cc0-laser-cannon-tad', 'Laser Cannon', 3.5, 'Doomsday Laser Cannon Sound Effect', 'TAD', 'doomsday-laser-cannon-sound-effect'],
      ['cc0-laser-kenney', 'Digital Laser', 1.53, '63 Digital sound effects', 'Kenney', '63-digital-sound-effects-lasers-phasers-space-etc'],
      ['cc0-zap-up-kenney', 'Zap Up', 1.09, '63 Digital sound effects', 'Kenney', '63-digital-sound-effects-lasers-phasers-space-etc'],
      ['cc0-phaser-up-kenney', 'Phaser Up', 0.42, '63 Digital sound effects', 'Kenney', '63-digital-sound-effects-lasers-phasers-space-etc'],
      ['cc0-phaser-down-kenney', 'Phaser Down', 0.25, '63 Digital sound effects', 'Kenney', '63-digital-sound-effects-lasers-phasers-space-etc'],
      ['cc0-synth-laser-rubberduck', 'Synth Laser', 0.22, '50 CC0 retro / synth SFX', 'rubberduck', '50-cc0-retro-synth-sfx'],
      ['cc0-retro-explosion-rubberduck', 'Retro Blast', 1.05, '50 CC0 retro / synth SFX', 'rubberduck', '50-cc0-retro-synth-sfx'],
      ['cc0-power-up-rubberduck', 'Power Up', 0.54, '50 CC0 retro / synth SFX', 'rubberduck', '50-cc0-retro-synth-sfx'],
      ['cc0-swish-artisticdude', 'Swish', 0.17, 'Swishes Sound Pack', 'artisticdude', 'swishes-sound-pack'],
    ] as const
  ).map(
    ([id, name, seconds, title, author, page]): LoopDef => ({
      id,
      name,
      genre: 'FX',
      kind: 'sfx',
      bpm: 0,
      bars: 0,
      seconds,
      steadyBeat: false,
      file: `${id}.ogg`,
      credit: { title, author, url: OGA + page, license: 'CC0' },
    }),
  ),  // DJ FX: horns, sirens, crowd, rewinds, hits (OpenGameArt + Wikimedia Commons, see docs/THIRD_PARTY.md)
  ...(
    [
      ["djfx-applause", "Applause", 4.4, "applause", "Blender Foundation", "https://opengameart.org/content/applause", 'CC-BY 3.0'],
      ["djfx-record-scratch", "Record Scratch", 0.32, "record-scratch", "Raccoonanimator", "https://opengameart.org/content/scratch-speed", 'CC-BY 3.0'],
      ["djfx-gun-reload", "Gun Reload", 0.9, "gun-reload", "StarNinjas", "https://opengameart.org/content/2-gun-reloads", 'CC0'],
      ["djfx-foghorn", "Foghorn", 2.18, "foghorn", "Musheran", "https://opengameart.org/content/foghorn-kinda-gross", 'CC0'],
      ["djfx-facility-siren", "Facility Siren", 4.4, "facility-siren", "FiveBrosStopMosYT", "https://opengameart.org/content/facility-alert-siren", 'CC-BY 4.0'],
      ["djfx-laser-1", "Laser Zap", 1.43, "laser-1", "Macro", "https://opengameart.org/content/laser-1", 'CC-BY 3.0'],
      ["djfx-slide-whistle-down", "Slide Whistle", 1.17, "slide-whistle-down", "Joe DeShon", "https://opengameart.org/content/slide-whistle-down", 'CC-BY 3.0'],
      ["djfx-steam-whistle", "Steam Whistle", 2.32, "steam-whistle", "bart", "https://opengameart.org/content/steam-whistle", 'CC0'],
      ["djfx-bicycle-horn", "Bike Horn", 0.71, "bicycle-horn", "AntumDeluge", "https://opengameart.org/content/bicycle-horn", 'CC0'],
      ["djfx-alarm-siren", "Alarm", 2.0, "alarm-siren", "Frenchyboy", "https://opengameart.org/content/alarm-2", 'CC0'],
      ["djfx-bang-firework", "Firework Bang", 0.46, "bang-firework", "rubberduck", "https://opengameart.org/content/25-cc0-bang-firework-sfx", 'CC0'],
      ["djfx-laser-pew", "Pew", 0.39, "laser-pew", "sketcherskt", "https://opengameart.org/content/pew-laser-fire-sound", 'CC0'],
      ["djfx-atari-boom", "Atari Boom", 1.18, "atari-boom", "dklon", "https://opengameart.org/content/atari-booms", 'CC-BY 3.0'],
      ["djfx-gunshot", "Gunshot", 0.59, "gunshot", "hingydunyas", "https://opengameart.org/content/gunshot-sound-effect", 'CC0'],
      ["djfx-whoosh-air", "Air Whoosh", 1.3, "whoosh-air", "Almitory", "https://opengameart.org/content/air-woosh-move", 'CC0'],
      ["djfx-gravity-inverter", "Gravity Sweep", 0.84, "gravity-inverter", "fvcalderan", "https://opengameart.org/content/gravity-inverter", 'CC0'],
      ["djfx-siren-civil-defense-siren-waver", "Air-Raid Siren", 4.4, "Civil defense siren (waver)", "Techtonic", "https://commons.wikimedia.org/wiki/File:Civil-defense-siren-waver.ogg", 'PD'],
      ["djfx-siren-american-police-siren", "Police Siren", 4.4, "American police siren", "lezer", "https://commons.wikimedia.org/wiki/File:American_police_siren_i.ogg", 'PD'],
      ["djfx-horn-foghorn-blast", "Lighthouse Horn", 4.4, "Foghorn blast", "Elwood P. Dowd", "https://commons.wikimedia.org/wiki/File:Original_foghorn_at_East_Brother_Island_Lighthouse.ogg", 'CC0'],
      ["djfx-horn-car-horn", "Car Horn", 2.33, "Car horn", "15HPanska_Ruttner_Jan", "https://commons.wikimedia.org/wiki/File:Car_Horn.wav", 'CC0'],
      ["djfx-whistle-referee-whistle", "Referee Whistle", 1.29, "Referee whistle", "SpliceSound", "https://commons.wikimedia.org/wiki/File:218318_splicesound_referee-whistle-blow-gymnasium.wav", 'CC0'],
      ["djfx-crowd-applause", "Crowd Applause", 4.4, "Applause", "Sandermotions", "https://commons.wikimedia.org/wiki/File:277021_sandermotions_applause-2.wav", 'CC0'],
      ["djfx-crowd-applause-short", "Applause Burst", 4.4, "Applause (short)", "thore", "https://commons.wikimedia.org/wiki/File:Applause_i.ogg", 'PD'],
      ["djfx-bell-ship-bell", "Ship Bell", 4.4, "Ship bell", "Work With Sounds / Museum of Municipal Engineering", "https://commons.wikimedia.org/wiki/File:WWS_ShipSodekshipsbell.ogg", 'CC-BY 4.0'],
      ["djfx-gong-echo-bong", "Echo Bong", 2.12, "Echo bong", "Shawn Eary", "https://commons.wikimedia.org/wiki/File:Echo_Bong.wav", 'CC0'],
      ["djfx-rewind-rewind-retrocedendo", "Rewind", 1.15, "Rewind (Retrocedendo)", "Rafael Tavares Juliani", "https://commons.wikimedia.org/wiki/File:Retrocedendo.ogg", 'CC0'],
      ["djfx-whoosh-fuu-whoosh", "Whoosh", 0.37, "Fuu whoosh", "Rafaeljuliani", "https://commons.wikimedia.org/wiki/File:Fuu_som.ogg", 'CC0'],
      ["djfx-impact-sonic-boom", "Sonic Boom", 4.4, "Sonic boom", "AirMan", "https://commons.wikimedia.org/wiki/File:Sonic-boom-massive-sound.ogg", 'CC-BY 3.0'],
      ["djfx-horn-fog-signal-horn", "Fog Signal", 4.4, "Fog signal horn", "Tvabutzku1234", "https://commons.wikimedia.org/wiki/File:Fog_signal_Bremerhaven.ogg", 'CC0'],
      ["djfx-gunshot-gunshots", "Gunshots", 4.4, "Gunshots", "aradlaw", "https://commons.wikimedia.org/wiki/File:Gunshots_8.ogg", 'PD'],
      ["djfx-bell-church-bell", "Church Bell", 4.4, "Church bell", "milo", "https://commons.wikimedia.org/wiki/File:Cloche_de_l%27Eglise_de_Sainte-Marie-des-Batignolles.ogg", 'CC0'],
      ["djfx-rewind-rewinding", "Rewinding", 4.4, "Rewinding", "ezwa", "https://commons.wikimedia.org/wiki/File:Rewinding_an_automatic.ogg", 'PD'],
      ["djfx-horn-crowd-applause-with-air-horns", "Crowd + Air Horns", 4.4, "Crowd applause with air horns", "WebbFilmsUK", "https://commons.wikimedia.org/wiki/File:F1-Race-Crowd-Applause-Air-Horns.wav", 'CC-BY 4.0'],
    ] as const
  ).map(
    ([id, name, seconds, title, author, url, license]): LoopDef => ({
      id,
      name,
      genre: 'DJ FX',
      kind: 'sfx',
      bpm: 0,
      bars: 0,
      seconds,
      steadyBeat: false,
      file: `${id}.ogg`,
      credit: { title, author, url, license },
    }),
  ),
];

/** Call fn for every step of a pattern string ('x' = hit, 'o' = accent, '.' = rest). */
function pattern(p: string, stepSec: number, bars: number, fn: (t: number, accent: boolean, i: number) => void): void {
  const steps = p.replace(/\s/g, '');
  const total = Math.round(bars * 16);
  for (let i = 0; i < total; i++) {
    const ch = steps[i % steps.length];
    if (ch === 'x' || ch === 'o') fn(i * stepSec, ch === 'o', i);
  }
}

const s16 = (bpm: number) => 60 / bpm / 4;

/** Soft-clip the noise spikes of a kick-less tops loop so, once peak-normalised, it is as loud as a full groove (per sample, so the wrap stays seamless). */
function tame(c: Canvas, drive = 2): void {
  for (let i = 0; i < c.length; i++) {
    c.L[i] = softClip(c.L[i], drive);
    c.R[i] = softClip(c.R[i], drive);
  }
}

const MINOR = [0, 12, 15, 19];
const MAJOR = [0, 12, 16, 19];

/** Chords (root + intervals, one chord per bar) → notes on the given 16th-step positions. */
function chordStabs(chords: [number, number[]][], steps: number[], bpm: number, len16 = 1.5): SynthNote[] {
  const st = s16(bpm);
  const out: SynthNote[] = [];
  chords.forEach(([root, intervals], bar) => {
    for (const s of steps) for (const iv of intervals) out.push({ t: (bar * 16 + s) * st, dur: st * len16, note: root + iv });
  });
  return out;
}

/** Add a part rendered on its own canvas (so an effect such as reverb touches that part only). */
function mixIn(c: Canvas, part: Canvas, gain = 1): void {
  for (let i = 0; i < c.length; i++) {
    c.L[i] += part.L[i] * gain;
    c.R[i] += part.R[i] * gain;
  }
}

/** Render a part with reverb / echo on it alone and add it to the canvas. */
function wetPart(c: Canvas, draw: (p: Canvas) => void, fx: (p: Canvas) => void): void {
  const p = new Canvas(c.sr, c.length, c.wrap);
  draw(p);
  fx(p);
  mixIn(c, p);
}

/** Under a snare-roll build: a softer noise sweep and a detuned saw rising an octave, both swelling to the drop. */
function buildBed(c: Canvas, dur: number, seed: number): void {
  sweep(c, 0, dur, seed, { from: 300, to: 7000, gainFrom: 0.02, gainTo: 0.4, res: 1.8 });
  const n = Math.round(dur * c.sr);
  const f = new SVF(c.sr);
  const ph = [0, 0.5];
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const hz = midiToHz(48 + 12 * p * p);
    let tone = 0;
    for (let k = 0; k < 2; k++) {
      const dt = (hz * (1 + (k ? 0.01 : -0.01))) / c.sr;
      ph[k] += dt;
      tone += sawBL(ph[k], dt) / 2;
    }
    f.set(400 + 5000 * p * p, 0.9);
    const v = f.process(tone)[0] * 0.3 * p;
    c.add(i, v * (1 - 0.3 * p), v * (1 + 0.3 * p) * 0.8);
  }
}

/** Tempo-free riser: band-pass noise sweeping up, a detuned saw rising two octaves, swelling to the end, into a hall. */
function riser(c: Canvas, dur: number, seed: number): void {
  const n = Math.round(dur * c.sr);
  const rnd = noise(seed);
  const f = new SVF(c.sr);
  const tf = new SVF(c.sr);
  const ph = [0, 0.37, 0.71];
  let fph = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    f.set(250 * Math.pow(11000 / 250, p * p), 1.6);
    const [, band] = f.process(rnd());
    const hz = midiToHz(45 + 24 * Math.pow(p, 1.3));
    let tone = 0;
    for (let k = 0; k < 3; k++) {
      const dt = (hz * (1 + (k - 1) * 0.008)) / c.sr;
      ph[k] += dt;
      tone += sawBL(ph[k], dt) / 3;
    }
    tf.set(300 + 7000 * p * p, 0.9);
    const g = Math.pow(p, 1.4);
    // tremolo speeding up 8 → 16 Hz over the last quarter, depth fading in: the classic "it's coming" flutter
    const q = Math.max(0, (p - 0.75) * 4);
    fph += (8 + 8 * q) / c.sr;
    const flutter = 1 - 0.35 * q * (0.5 - 0.5 * Math.cos(TAU * fph));
    const v = (band * 0.8 + tf.process(tone)[0] * 0.35) * g * flutter;
    c.add(i, v, v * 0.94);
  }
  reverb(c, { size: 0.8, mix: 0.28 });
}

/**
 * Source for the turntable FX: two bars of kick, bass and chord stabs at 128 BPM. Band-limited to
 * about 5 kHz so reading it at 3.5x speed (backspin) does not alias.
 */
function turntablePhrase(sr: number): Canvas {
  const bpm = 128;
  const st = s16(bpm);
  const p = new Canvas(sr, Math.round(32 * st * sr), false);
  pattern('x...x...x...x...', st, 2, (t) => kick(p, t, { f0: 150, f1: 50, decay: 0.2, drive: 1.8, click: 0, gain: 0.9 }));
  const bass: SynthNote[] = [];
  for (let k = 0; k < 8; k++) bass.push({ t: (4 * k + 2) * st, dur: st * 1.5, note: [45, 45, 43, 41][k >> 1] });
  synth(p, bass, { wave: 'saw', cutoff: 700, envMod: 1200, envDecay: 0.08, gain: 0.5 });
  synth(p, chordStabs([[69, MINOR], [65, MAJOR]], [0, 3, 6, 10, 12], bpm, 1.2), { wave: 'saw', cutoff: 2500, envMod: 1500, envDecay: 0.1, gain: 0.25, width: 0.6 });
  return p;
}

/** Play `src` through a moving playhead (see varispeed) into the canvas; fades as the platter slows (no held DC at a stop), stylus noise when backwards. */
function turntable(c: Canvas, src: Canvas, rate: (i: number) => number, start: number, friction = 0): void {
  const l = new Float32Array(c.length);
  const r = new Float32Array(c.length);
  varispeed(src.L, l, rate, start);
  varispeed(src.R, r, rate, start);
  const rnd = noise(77);
  const f = new SVF(c.sr);
  for (let i = 0; i < c.length; i++) {
    const sp = Math.abs(rate(i));
    let fr = 0;
    if (friction && rate(i) < 0) {
      f.set(500 + 900 * sp, 1.5);
      fr = f.process(rnd())[1] * Math.min(1, sp) * 0.12 * friction;
    }
    const g = Math.sqrt(Math.min(1, sp));
    c.add(i, (l[i] + fr) * g, (r[i] + fr) * g);
  }
}

export const LOOPS: LoopDef[] = [
  ...BUNDLED,
  // ---------------------------------------------------------------- EDM
  {
    id: 'edm-festival-drums',
    name: 'Festival Drums',
    genre: 'EDM',
    kind: 'drums',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 180, f1: 50, decay: 0.25, drive: 2.2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 100 + i, 0.75));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 200 + i, { decay: 0.09, gain: 0.3 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 300 + i, { decay: 0.015, gain: 0.12, pan: i % 2 ? 0.4 : -0.4 }));
    },
  },
  {
    id: 'edm-supersaw-drop',
    key: 'Am',
    name: 'Supersaw Drop Chords',
    genre: 'EDM',
    kind: 'synth',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // Am – F – C – G
      const notes = chordStabs([[57, MINOR], [53, MAJOR], [48, MAJOR], [55, MAJOR]], [2, 6, 10, 14], bpm, 1.6);
      synth(c, notes, { wave: 'supersaw', cutoff: 2500, envMod: 4000, envDecay: 0.12, res: 0.9, detune: 22, gain: 0.55, width: 0.8, release: 0.06 });
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 52, decay: 0.2, drive: 2, gain: 0.8 }));
    },
  },
  {
    id: 'edm-pump-bass',
    key: 'Am',
    name: 'Sidechain Pump Bass',
    genre: 'EDM',
    kind: 'bass',
    bpm: 128,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const beat = 60 / bpm;
      const roots = [33, 29, 36, 31];
      const notes: SynthNote[] = [];
      roots.forEach((r, bar) => {
        for (let b = 0; b < 4; b++) notes.push({ t: (bar * 4 + b + 0.5) * beat, dur: beat * 0.45, note: r + 12 });
      });
      synth(c, notes, { wave: 'saw', cutoff: 400, envMod: 1500, envDecay: 0.08, res: 1.2, gain: 0.8, drive: 1.5 });
      for (let b = 0; b < 16; b++) kick(c, b * beat, { f0: 160, f1: 48, decay: 0.22, drive: 1.8, gain: 0.9 });
    },
  },

  // ---------------------------------------------------------------- Rave
  {
    id: 'rave-hoover-rush',
    key: 'Dm',
    name: 'Hoover Rush',
    genre: 'Rave',
    kind: 'synth',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      const notes: SynthNote[] = [
        { t: 0, dur: beat * 3.5, note: 50, slide: 62 },
        { t: beat * 4, dur: beat * 3.5, note: 48, slide: 55 },
        { t: beat * 8, dur: beat * 3.5, note: 53, slide: 65 },
        { t: beat * 12, dur: beat * 3.5, note: 45, slide: 57 },
      ];
      synth(c, notes, { wave: 'pulse', cutoff: 1800, envMod: 1200, envDecay: 0.4, res: 0.7, detune: 35, gain: 0.5, glide: 0.25, vibrato: 0.15, drive: 1.3, release: 0.15, width: 0.9 });
      synth(
        c,
        notes.map((n) => ({ ...n, note: n.note + 12, slide: n.slide !== undefined ? n.slide + 12 : undefined })),
        { wave: 'saw', cutoff: 2200, res: 0.6, detune: 18, gain: 0.25, glide: 0.25, vibrato: 0.12, release: 0.15 },
      );
      for (let b = 0; b < 16; b++) kick(c, b * beat, { f0: 150, f1: 50, decay: 0.18, drive: 1.6, gain: 0.85 });
    },
  },
  {
    id: 'rave-breakbeat',
    name: 'Old-Skool Rave Break',
    genre: 'Rave',
    kind: 'drums',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.........x.....x.........x..x..', st, 4, (t) => kick(c, t, { f0: 140, f1: 55, decay: 0.16, drive: 1.4 }));
      pattern('....x..x.x..x.......x..x.x..x..x', st, 4, (t, _a, i) => snare(c, t, 400 + i, { gain: i % 3 ? 0.55 : 0.8, tone: 210 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 500 + i, { decay: 0.035, gain: 0.25 }));
      cymbal(c, 0, 9, 1.2, 0.18);
    },
  },
  {
    id: 'rave-organ-stabs',
    key: 'Dm',
    name: 'Rave Organ Stabs',
    genre: 'Rave',
    kind: 'synth',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // Dm – Dm – C – F
      const notes = chordStabs([[62, [0, 3, 7, 12]], [62, [0, 3, 7, 12]], [60, [0, 4, 7, 12]], [65, [0, 4, 7, 12]]], [0, 3, 6, 10, 12], bpm, 1.2);
      synth(c, notes, { wave: 'square', cutoff: 3000, envMod: 2500, envDecay: 0.08, res: 0.8, gain: 0.32, width: 0.4, release: 0.04 });
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 150, f1: 50, decay: 0.18, drive: 1.6, gain: 0.85 }));
    },
  },

  // ---------------------------------------------------------------- Techno
  {
    id: 'techno-warehouse-rumble',
    name: 'Warehouse Rumble',
    genre: 'Techno',
    kind: 'drums',
    bpm: 132,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      for (let b = 0; b < 16; b++) {
        kick(c, b * beat, { f0: 130, f1: 45, decay: 0.22, drive: 2.5 });
        // rumble: dark, distorted, delayed kick tails between the kicks
        kick(c, b * beat + beat * 0.5, { f0: 70, f1: 42, decay: 0.12, drive: 3, gain: 0.25, click: 0 });
        kick(c, b * beat + beat * 0.75, { f0: 60, f1: 40, decay: 0.08, drive: 3, gain: 0.15, click: 0 });
        hat(c, b * beat + beat / 2, 600 + b, { decay: 0.05, gain: 0.3 });
      }
      cymbal(c, beat * 15.5, 7, 0.4, 0.12);
    },
  },
  {
    id: 'techno-acid-line',
    key: 'Cm',
    name: 'Acid Line 303',
    genre: 'Techno',
    kind: 'bass',
    bpm: 132,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const st = s16(bpm);
      // C minor: the Eb (39/51) carries the minor colour
      const seq = [36, 36, 48, 39, 36, 43, 46, 36, 39, 36, 48, 51, 36, 43, 39, 36];
      const accents = [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];
      const slides = [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) {
        const k = i % 16;
        const prev = seq[(k + 15) % 16];
        notes.push({ t: i * st, dur: st * (slides[k] ? 1.05 : 0.6), note: seq[k], accent: !!accents[k], slide: slides[(k + 15) % 16] ? prev : undefined });
      }
      synth(c, notes, { wave: 'saw', cutoff: 380, envMod: 2600, envDecay: 0.1, res: 7, gain: 0.55, drive: 1.6, glide: 0.03, release: 0.01 });
    },
  },
  {
    id: 'techno-hypnotic-perc',
    name: 'Hypnotic Perc',
    genre: 'Techno',
    kind: 'drums',
    bpm: 132,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 140, f1: 48, decay: 0.2, drive: 2 }));
      pattern('o.x.o.xxo.x.o.x.', st, 4, (t, a, i) => hat(c, t, 700 + i, { decay: a ? 0.05 : 0.02, gain: a ? 0.3 : 0.15, pan: Math.sin(i) * 0.6 }));
      pattern('......x.....x..x', st, 4, (t, _a, i) => snare(c, t, 800 + i, { tone: 420, decay: 0.03, gain: 0.35, bright: 4000 }));
    },
  },

  // ---------------------------------------------------------------- Scene / electro
  {
    id: 'scene-electro-fidget',
    key: 'Em',
    name: 'Electro Fidget Bass',
    genre: 'Scene',
    kind: 'bass',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      const st = s16(bpm);
      const roots = [40, 40, 43, 38];
      const notes: SynthNote[] = [];
      roots.forEach((r, bar) => {
        for (let k = 0; k < 16; k += 2) notes.push({ t: (bar * 16 + k) * st, dur: st * 1.8, note: r + (k === 10 ? 12 : 0), accent: k % 8 === 0 });
      });
      synth(c, notes, { wave: 'saw', cutoff: 300, envMod: 3500, envDecay: 0.06, res: 2.5, gain: 0.6, drive: 4, detune: 12, voices: 3, bits: 7, release: 0.02 });
      for (let b = 0; b < 16; b++) kick(c, b * beat, { f0: 170, f1: 50, decay: 0.2, drive: 2.5, gain: 0.9 });
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 900 + i, 0.7));
    },
  },
  {
    id: 'scene-bitcrush-drums',
    name: 'Bitcrush Club Drums',
    genre: 'Scene',
    kind: 'drums',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x..x', st, 4, (t) => kick(c, t, { f0: 200, f1: 52, decay: 0.2, drive: 3 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 1000 + i, { gain: 0.8, tone: 230 }));
      pattern('x.xxx.xxx.xxx.xo', st, 4, (t, a, i) => hat(c, t, 1100 + i, { decay: a ? 0.08 : 0.02, gain: 0.22 }));
      for (let i = 0; i < c.length; i++) {
        c.L[i] = crush(c.L[i], 8);
        c.R[i] = crush(c.R[i], 8);
      }
    },
  },
  {
    id: 'scene-snare-build',
    name: 'Snare Roll Build',
    genre: 'Scene',
    kind: 'build',
    bpm: 128,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const beat = 60 / bpm;
      const bar = beat * 4;
      // 1 bar of quarters, 1 of 8ths, 1 of 16ths, 1 of 32nds — rising in pitch and level
      const divs = [1, 2, 4, 8];
      divs.forEach((d, b) => {
        for (let k = 0; k < 4 * d; k++) {
          const t = b * bar + (k * beat) / d;
          const p = (b * bar + (k * beat) / d) / (4 * bar);
          snare(c, t, 1200 + b * 64 + k, { tone: 180 + 260 * p, gain: 0.35 + 0.55 * p, decay: 0.08 });
        }
      });
      buildBed(c, 4 * bar, 77);
    },
  },

  // ---------------------------------------------------------------- Breakcore
  {
    id: 'breakcore-choppy-break',
    name: 'Choppy Break 180',
    genre: 'Breakcore',
    kind: 'drums',
    bpm: 180,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.x.......x.....x.........xx....x.x...x...x.x.....x.x...x.....xx', st, 4, (t) => kick(c, t, { f0: 160, f1: 55, decay: 0.12, drive: 2.4 }));
      pattern('....x..x.x..x.x.....x.xx..x.x..x....x..x.x.xx.x.....x.x..xxxxxxx', st, 4, (t, _a, i) =>
        snare(c, t, 1300 + i, { gain: i % 4 === 0 ? 0.95 : 0.6, tone: 200 + (i % 5) * 25, decay: 0.09 }),
      );
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 1400 + i, { decay: 0.02, gain: 0.2, pan: i % 2 ? 0.5 : -0.5 }));
      cymbal(c, 0, 13, 0.9, 0.2);
      // stutter: repeat the first 1/32 of the last beat 4 times
      const len = Math.round((st / 2) * c.sr);
      const from = Math.round(st * 60 * c.sr);
      for (let k = 1; k < 4; k++)
        for (let i = 0; i < len; i++) {
          const j = from + k * len + i;
          if (j < c.length) {
            c.L[j] = c.L[from + i];
            c.R[j] = c.R[from + i];
          }
        }
    },
  },
  {
    id: 'breakcore-gabber-run',
    name: 'Gabber Kick Run',
    genre: 'Breakcore',
    kind: 'drums',
    bpm: 180,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      for (let b = 0; b < 16; b++) {
        if (b === 15) {
          for (let k = 0; k < 3; k++) kick(c, (b + k / 3) * beat, { f0: 220, f1: 60, decay: 0.08, drive: 8, gain: 0.85 });
        } else kick(c, b * beat, { f0: 240, f1: 58, decay: 0.16, drive: 9 });
        hat(c, (b + 0.5) * beat, 1500 + b, { decay: 0.04, gain: 0.25 });
      }
    },
  },
  {
    id: 'breakcore-reese',
    key: 'Gm',
    name: 'Reese Pressure',
    genre: 'Breakcore',
    kind: 'bass',
    bpm: 180,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const beat = 60 / bpm;
      // G minor: G – Bb – Eb – D
      const notes: SynthNote[] = [
        { t: 0, dur: beat * 3.6, note: 31 },
        { t: beat * 4, dur: beat * 3.6, note: 34 },
        { t: beat * 8, dur: beat * 5.6, note: 27 },
        { t: beat * 14, dur: beat * 1.8, note: 26 },
      ];
      synth(c, notes, { wave: 'supersaw', voices: 2, detune: 28, cutoff: 600, envMod: 300, envDecay: 1, res: 1.2, gain: 0.8, drive: 2, width: 0.7, attack: 0.02, release: 0.1 });
    },
  },

  // ---------------------------------------------------------------- Hyperpop
  {
    id: 'hyperpop-glitter-808',
    key: 'Db',
    name: 'Glitter 808',
    genre: 'Hyperpop',
    kind: 'bass',
    bpm: 160,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const notes: SynthNote[] = [
        { t: 0, dur: st * 6, note: 37 },
        { t: st * 6, dur: st * 4, note: 44, slide: 37 },
        { t: st * 12, dur: st * 4, note: 41 },
        { t: st * 16, dur: st * 6, note: 37 },
        { t: st * 22, dur: st * 2, note: 49, slide: 37 },
        { t: st * 26, dur: st * 6, note: 39 },
      ];
      const all = [...notes, ...notes.map((n) => ({ ...n, t: n.t + st * 32 }))];
      synth(c, all, { wave: 'sine', cutoff: 8000, gain: 1, drive: 3.5, glide: 0.05, bits: 6, release: 0.08 });
      pattern('x.....x.....x...', st, 4, (t) => kick(c, t, { f0: 200, f1: 60, decay: 0.08, drive: 2, gain: 0.7 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1600 + i, 0.7));
    },
  },
  {
    id: 'hyperpop-bubblegum-arp',
    key: 'Db',
    name: 'Bubblegum Arp',
    genre: 'Hyperpop',
    kind: 'synth',
    bpm: 160,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const st = s16(bpm);
      const chords = [
        [73, 77, 80, 85],
        [70, 73, 77, 82],
        [66, 70, 73, 78],
        [68, 72, 75, 80],
      ];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) {
        const ch = chords[Math.floor(i / 16)];
        const up = [0, 1, 2, 3, 2, 1][i % 6];
        notes.push({ t: i * st, dur: st * 0.7, note: ch[up] + (i % 8 === 7 ? 12 : 0), vel: i % 4 === 0 ? 1 : 0.7 });
      }
      synth(c, notes, { wave: 'square', cutoff: 2500, envMod: 5000, envDecay: 0.05, res: 1, gain: 0.3, width: 0.9, bits: 9, release: 0.03 });
      // ping-pong echo
      const d = Math.round(st * 3 * c.sr);
      for (let i = c.length - 1; i >= d; i--) {
        c.L[i] += c.R[i - d] * 0.35;
        c.R[i] += c.L[i - d] * 0.3;
      }
    },
  },
  {
    id: 'hyperpop-crushed-drums',
    name: 'Crushed Pop Drums',
    genre: 'Hyperpop',
    kind: 'drums',
    bpm: 160,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.........x.....x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 220, f1: 55, decay: 0.15, drive: 3 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1700 + i, 0.9));
      pattern('x.x.x.x.xxx.x.x.x.x.x.x.xxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 1800 + i, { decay: 0.018, gain: 0.2, pan: ((i % 4) - 1.5) / 2 }));
      for (let i = 0; i < c.length; i++) {
        c.L[i] = crush(softClip(c.L[i], 1.5), 6);
        c.R[i] = crush(softClip(c.R[i], 1.5), 6);
      }
    },
  },

  // ---------------------------------------------------------------- more loops per genre
  {
    id: 'edm-house-groove',
    name: 'House Groove',
    genre: 'EDM',
    kind: 'drums',
    bpm: 124,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 150, f1: 48, decay: 0.24, drive: 1.6 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 700 + i, 0.6));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 710 + i, { decay: 0.16, gain: 0.28 }));
      pattern('x.xxx.xxx.xxx.xx', st, 4, (t, _a, i) => hat(c, t, 720 + i, { decay: 0.02, gain: 0.1, pan: Math.sin(i) * 0.5 }));
    },
  },
  {
    id: 'edm-big-room-lead',
    key: 'Em',
    name: 'Big Room Lead',
    genre: 'EDM',
    kind: 'synth',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // E minor off-beat hook (E G B G / E G D B)
      const riff = [52, 55, 59, 55, 52, 55, 62, 59];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 32; i++) notes.push({ t: (4 * i + 2) * st, dur: st * 1.6, note: riff[i % 8] });
      // no reverb here: a washed off-beat lead pulls auto-BPM off the kick
      synth(c, notes, { wave: 'square', cutoff: 2600, envMod: 3000, envDecay: 0.08, res: 0.8, gain: 0.42, drive: 1.6, width: 0.5 });
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 690 + i, { decay: 0.06, gain: 0.3 }));
      synth(c, [0, 4, 8, 12].map((b) => ({ t: b * 4 * st, dur: st * 15, note: 40 })), { wave: 'saw', cutoff: 300, gain: 0.45 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 200, f1: 50, decay: 0.3, drive: 2.5, gain: 0.9 }));
    },
  },
  {
    id: 'rave-jungle-break',
    name: 'Jungle Break',
    genre: 'Rave',
    kind: 'drums',
    bpm: 170,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.x.......xx....x.x.......x.....', st, 4, (t) => kick(c, t, { f0: 130, f1: 52, decay: 0.15, drive: 1.3 }));
      pattern('....o..x.x..o.......o..x.x..o..x', st, 4, (t, a, i) => snare(c, t, 730 + i, { gain: a ? 0.85 : 0.45, tone: 230 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 740 + i, { decay: 0.03, gain: 0.22 }));
    },
  },
  {
    id: 'rave-trance-gate',
    key: 'Am',
    name: 'Trance Gate Chords',
    genre: 'Rave',
    kind: 'synth',
    bpm: 138,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // Am – Am – F – G, gated on 16ths
      const steps = [0, 2, 4, 6, 8, 10, 12, 14];
      const notes = chordStabs([[57, MINOR], [57, MINOR], [53, MAJOR], [55, MAJOR]], steps, bpm, 0.8);
      wetPart(c, (p) => synth(p, notes, { wave: 'supersaw', cutoff: 3600, envMod: 2000, envDecay: 0.06, res: 0.6, detune: 18, gain: 0.65, width: 0.9 }), (p) => reverb(p, { size: 0.8, mix: 0.3 }));
      synth(c, [0, 1, 2, 3].map((b) => ({ t: (b * 16 * 60) / bpm / 4, dur: (15 * 60) / bpm / 4, note: [33, 33, 29, 31][b] })), { wave: 'saw', cutoff: 350, gain: 0.5 });
      for (let b = 0; b < 16; b++) kick(c, (b * 60) / bpm, { f0: 160, f1: 50, decay: 0.2, drive: 1.8, gain: 0.85 });
    },
  },
  {
    id: 'techno-peak-time',
    name: 'Peak-Time Drums',
    genre: 'Techno',
    kind: 'drums',
    bpm: 132,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 140, f1: 45, decay: 0.3, drive: 3, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 750 + i, 0.5));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => cymbal(c, t, 760 + i, 0.25, 0.12));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 770 + i, { decay: 0.012, gain: i % 4 === 2 ? 0.2 : 0.08 }));
    },
  },
  {
    id: 'techno-dark-stab',
    key: 'Fm',
    name: 'Dark Stab',
    genre: 'Techno',
    kind: 'synth',
    bpm: 130,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const notes = chordStabs([[53, MINOR], [53, MINOR], [53, MINOR], [56, MAJOR]], [2, 6, 10, 13], bpm, 1);
      synth(c, notes, { wave: 'saw', cutoff: 900, envMod: 2200, envDecay: 0.07, res: 1.4, gain: 0.5, drive: 1.4, width: 0.6 });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: (b * 16 * 60) / bpm / 4, dur: (15 * 60) / bpm / 4, note: 29 })), { wave: 'sine', cutoff: 200, gain: 0.5 });
      for (let b = 0; b < 16; b++) kick(c, (b * 60) / bpm, { f0: 140, f1: 45, decay: 0.25, drive: 2.5, gain: 0.85 });
    },
  },
  {
    id: 'scene-crunk-bounce',
    name: 'Crunk Bounce',
    genre: 'Scene',
    kind: 'drums',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.....x...x.....x.....x.x.x.....', st, 4, (t) => kick(c, t, { f0: 120, f1: 42, decay: 0.4, drive: 2.2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 780 + i, 0.8));
      pattern('x.x.x.x.x.x.x.xx', st, 4, (t, _a, i) => hat(c, t, 790 + i, { decay: 0.025, gain: 0.25 }));
    },
  },
  {
    id: 'scene-electro-bass',
    key: 'Gm',
    name: 'Electro Octave Bass',
    genre: 'Scene',
    kind: 'bass',
    bpm: 130,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const line = [43, 55, 43, 55, 43, 55, 46, 58, 43, 55, 43, 55, 50, 62, 46, 58];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) notes.push({ t: i * st, dur: st * 0.7, note: line[i % 16] - 12 });
      synth(c, notes, { wave: 'square', cutoff: 700, envMod: 1800, envDecay: 0.05, res: 1.1, gain: 0.55, drive: 2.2, bits: 7 });
      // a square bass's 3rd harmonic is the fifth (D): a soft G minor chord keeps the key clear
      synth(c, chordStabs([[55, MINOR], [55, MINOR], [55, MINOR], [55, MINOR]], [0, 8], bpm, 6), { wave: 'tri', cutoff: 2000, gain: 0.4 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.2, drive: 2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 800 + i, { gain: 0.6, bright: 0.8 }));
    },
  },
  {
    id: 'breakcore-amen-shred',
    name: 'Amen Shred',
    genre: 'Breakcore',
    kind: 'drums',
    bpm: 180,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.x.......x.x...x.x.......x.....', st, 4, (t) => kick(c, t, { f0: 150, f1: 50, decay: 0.12, drive: 2.5 }));
      pattern('....o..x.x.xo.x.....o..xx.xxo.xx', st, 4, (t, a, i) => snare(c, t, 810 + i, { gain: a ? 0.9 : 0.5, tone: 250, decay: 0.08 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 820 + i, { decay: 0.02, gain: 0.2 }));
      for (let i = 0; i < c.L.length; i++) {
        c.L[i] = softClip(c.L[i], 1.8);
        c.R[i] = softClip(c.R[i], 1.8);
      }
    },
  },
  {
    id: 'breakcore-sad-pad',
    key: 'Dm',
    name: 'Sad Pad Break',
    genre: 'Breakcore',
    kind: 'synth',
    bpm: 170,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const bar = (4 * 60) / bpm;
      // Dm – Bb – Dm – A (root-weighted pad)
      const chords: [number, number[]][] = [[50, MINOR], [46, MAJOR], [50, MINOR], [45, MAJOR]];
      const notes: SynthNote[] = [];
      chords.forEach(([r, iv], b) => iv.forEach((x) => notes.push({ t: b * bar, dur: bar * 0.95, note: r + x })));
      synth(c, notes, { wave: 'supersaw', cutoff: 1400, res: 0.5, detune: 14, gain: 0.4, attack: 0.08, release: 0.1, width: 0.9 });
      synth(c, chords.map(([r], b) => ({ t: b * bar, dur: bar * 0.95, note: r - 12 })), { wave: 'sine', cutoff: 300, gain: 0.5 });
      const st = s16(bpm);
      pattern('x.........x.....x.x.......x.....', st, 4, (t) => kick(c, t, { f0: 140, f1: 50, decay: 0.12, drive: 1.6, gain: 0.7 }));
      pattern('....x.......x.xx....x..x....x...', st, 4, (t, _a, i) => snare(c, t, 830 + i, { gain: 0.45, tone: 240 }));
    },
  },
  {
    id: 'hyperpop-sparkle-chords',
    key: 'C',
    name: 'Sparkle Chords',
    genre: 'Hyperpop',
    kind: 'synth',
    bpm: 160,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // C – G – Am – F, bright and detuned
      const notes = chordStabs([[60, MAJOR], [55, MAJOR], [57, MINOR], [53, MAJOR]], [0, 3, 6, 8, 11, 14], bpm, 1.4);
      synth(c, notes, { wave: 'supersaw', cutoff: 5000, envMod: 3000, envDecay: 0.1, res: 0.5, detune: 30, gain: 0.45, width: 1 });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: (b * 16 * 60) / bpm / 4, dur: (14 * 60) / bpm / 4, note: [36, 31, 33, 29][b] })), { wave: 'sine', cutoff: 400, gain: 0.55, drive: 1.5 });
      const st = s16(bpm);
      pattern('x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 180, f1: 55, decay: 0.15, drive: 2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 840 + i, 0.6));
    },
  },
  {
    id: 'hyperpop-blown-808',
    key: 'Em',
    name: 'Blown-Out 808',
    genre: 'Hyperpop',
    kind: 'bass',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const notes: SynthNote[] = [];
      [0, 6, 10, 16, 22, 26, 32, 38, 42, 48, 54, 58].forEach((s, i) => notes.push({ t: s * st, dur: st * 5, note: i % 3 === 2 ? 43 : 40, slide: i % 3 === 2 ? 40 : undefined }));
      synth(c, notes, { wave: 'sine', cutoff: 2000, gain: 0.8, drive: 4, glide: 0.05 });
      pattern('x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 200, f1: 60, decay: 0.08, drive: 2, gain: 0.7 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 850 + i, { gain: 0.6, bright: 1 }));
      pattern('xxx.x.xxx.x.xx.x', st, 4, (t, _a, i) => hat(c, t, 860 + i, { decay: 0.015, gain: 0.18 }));
    },
  },

  // ---------------------------------------------------------------- Eurobeat (155 BPM)
  {
    id: 'eurobeat-drums',
    name: 'Eurobeat Drums',
    genre: 'Eurobeat',
    kind: 'drums',
    bpm: 155,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 52, decay: 0.2, drive: 1.8 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 940 + i, { gain: 0.7, tone: 200, bright: 0.7 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 950 + i, { decay: 0.1, gain: 0.32 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 960 + i, { decay: 0.012, gain: 0.1, pan: i % 2 ? 0.3 : -0.3 }));
    },
  },
  {
    id: 'eurobeat-octave-bass',
    key: 'Am',
    name: 'Eurobeat Octave Bass',
    genre: 'Eurobeat',
    kind: 'bass',
    bpm: 155,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // the classic off-beat octave bass: low on the beat-and, high on the 16th after
      const roots = [45, 41, 43, 45]; // Am – F – G – Am
      const notes: SynthNote[] = [];
      for (let bar = 0; bar < 4; bar++)
        for (let b = 0; b < 4; b++) {
          notes.push({ t: (bar * 16 + b * 4 + 2) * st, dur: st * 0.8, note: roots[bar] - 12 });
          notes.push({ t: (bar * 16 + b * 4 + 3) * st, dur: st * 0.8, note: roots[bar] });
        }
      synth(c, notes, { wave: 'saw', cutoff: 700, envMod: 1600, envDecay: 0.06, res: 0.9, gain: 0.6, drive: 1.4 });
      synth(c, chordStabs(roots.map((r) => [r + 12, r === 45 ? MINOR : MAJOR]), [0, 8], bpm, 6), { wave: 'supersaw', cutoff: 2500, detune: 15, gain: 0.25, width: 0.9 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 52, decay: 0.18, drive: 1.8, gain: 0.85 }));
    },
  },

  // ---------------------------------------------------------------- Hardstyle (150 BPM)
  {
    id: 'hardstyle-kick-drums',
    name: 'Hardstyle Kick',
    genre: 'Hardstyle',
    kind: 'drums',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // punchy, heavily driven kick with a pitched tail
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 300, f1: 55, sweep: 0.02, decay: 0.32, drive: 6, click: 0.6, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 870 + i, 0.55));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 880 + i, { decay: 0.08, gain: 0.3 }));
    },
  },
  {
    id: 'hardstyle-reverse-bass',
    key: 'Am',
    name: 'Reverse Bass',
    genre: 'Hardstyle',
    kind: 'bass',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      // kick on the beat, a swelling ("reversed") bass note in between: the classic tok-woooh
      const roots = [45, 45, 41, 43];
      const notes: SynthNote[] = [];
      for (let b = 0; b < 16; b++) notes.push({ t: (b + 0.25) * beat, dur: beat * 0.72, note: roots[b >> 2] - 12 });
      synth(c, notes, { wave: 'saw', cutoff: 500, envMod: 0, res: 0.9, gain: 0.7, drive: 2.5, attack: beat * 0.6, release: 0.01 });
      for (let b = 0; b < 16; b++) kick(c, b * beat, { f0: 300, f1: 55, sweep: 0.02, decay: 0.18, drive: 6, click: 0.6, gain: 0.9 });
    },
  },
  {
    id: 'hardstyle-screech-lead',
    key: 'Am',
    name: 'Euphoric Lead',
    genre: 'Hardstyle',
    kind: 'synth',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      // A minor melody, held notes with glides
      const mel: [number, number, number][] = [
        [0, 2, 69], [2, 1, 72], [3, 1, 71], [4, 3, 69], [7, 1, 64], [8, 2, 65], [10, 2, 64], [12, 3, 69], [15, 1, 72],
      ];
      const notes = mel.map(([t, d, n], i) => ({ t: t * beat, dur: d * beat * 0.95, note: n, slide: i ? mel[i - 1][2] : undefined }));
      wetPart(
        c,
        (p) => {
          synth(p, notes, { wave: 'supersaw', cutoff: 5000, res: 0.6, detune: 25, gain: 0.7, glide: 0.04, vibrato: 0.12, width: 1 });
          synth(p, notes.map((n) => ({ ...n, note: n.note + 12, slide: n.slide !== undefined ? n.slide + 12 : undefined })), { wave: 'saw', cutoff: 6000, gain: 0.2, glide: 0.04, vibrato: 0.12 });
        },
        (p) => reverb(p, { size: 0.85, mix: 0.35 }),
      );
      synth(c, [0, 4, 8, 12].map((b, i) => ({ t: b * beat, dur: 4 * beat * 0.95, note: [45, 45, 41, 45][i] - 12 })), { wave: 'saw', cutoff: 250, gain: 0.5 });
      for (let b = 0; b < 16; b++) kick(c, b * beat, { f0: 300, f1: 55, sweep: 0.02, decay: 0.2, drive: 6, click: 0.6, gain: 0.8 });
    },
  },
  {
    id: 'hardstyle-build',
    name: 'Hardstyle Build',
    genre: 'Hardstyle',
    kind: 'build',
    bpm: 150,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const st = s16(bpm);
      // snare roll: quarters → eighths → sixteenths, rising
      pattern('x...x...x...x...x.x.x.x.x.x.x.x.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', st, 4, (t, _a, i) =>
        snare(c, t, 890 + i, { gain: 0.3 + (i / 64) * 0.6, tone: 200 + i * 3 }),
      );
      buildBed(c, 16 * 4 * st, 78);
    },
  },

  // ---------------------------------------------------------------- Jersey Club (140 BPM)
  {
    id: 'jersey-club-kicks',
    name: 'Jersey Club Kicks',
    genre: 'Jersey Club',
    kind: 'drums',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // the signature bounce: two quarter kicks, then a quick 3-kick run
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.18, drive: 2.2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 900 + i, 0.75));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 910 + i, { decay: 0.02, gain: 0.18 }));
    },
  },
  {
    id: 'jersey-club-squeak',
    name: 'Bed Squeak Bounce',
    genre: 'Jersey Club',
    kind: 'drums',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.18, drive: 2.2 }));
      // squeaks: short falling chirps on the off-steps
      pattern('..x...x...x.x..x', st, 4, (t, _a, i) => {
        const start = Math.round(t * c.sr);
        const n = Math.round(0.07 * c.sr);
        let ph = 0;
        for (let k = 0; k < n; k++) {
          ph += (2600 - 1400 * (k / n) + (i % 2) * 300) / c.sr;
          const v = Math.sin(TAU * ph) * Math.sin((Math.PI * k) / n) * 0.35;
          c.add(start + k, v * (i % 2 ? 0.7 : 1), v * (i % 2 ? 1 : 0.7));
        }
      });
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 920 + i, { gain: 0.55, bright: 0.9 }));
    },
  },
  {
    id: 'jersey-club-bass',
    key: 'Gm',
    name: 'Jersey Club 808',
    genre: 'Jersey Club',
    kind: 'bass',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // the 808 follows the kick bounce
      const roots = [43, 43, 46, 43];
      const notes: SynthNote[] = [];
      for (let bar = 0; bar < 4; bar++) for (const s of [0, 4, 8, 11, 14]) notes.push({ t: (bar * 16 + s) * st, dur: st * 2.6, note: roots[bar] - 12 });
      synth(c, notes, { wave: 'sine', cutoff: 1500, gain: 0.85, drive: 2.5 });
      // a driven 808's 3rd harmonic is the fifth (D): a soft G minor chord keeps the key clear
      synth(c, chordStabs(roots.map((r) => [r + 12, r === 46 ? MAJOR : MINOR]), [0, 8], bpm, 6), { wave: 'tri', cutoff: 2000, gain: 0.25 });
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 180, f1: 60, decay: 0.06, drive: 1.5, gain: 0.6 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 930 + i, 0.7));
    },
  },
  {
    id: 'jersey-club-chords',
    key: 'Cm',
    name: 'Jersey Club Plucks',
    genre: 'Jersey Club',
    kind: 'synth',
    bpm: 140,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      // Cm – Cm – Ab – Bb, plucked on the bounce
      const notes = chordStabs([[60, MINOR], [60, MINOR], [56, MAJOR], [58, MAJOR]], [2, 6, 10, 14], bpm, 1.2);
      synth(c, notes, { wave: 'saw', cutoff: 1200, envMod: 3000, envDecay: 0.06, res: 0.7, gain: 0.45, width: 0.7 });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: (b * 16 * 60) / bpm / 4, dur: (15 * 60) / bpm / 4, note: [36, 36, 32, 34][b] })), { wave: 'sine', cutoff: 300, gain: 0.5 });
      const st = s16(bpm);
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.15, drive: 2, gain: 0.85 }));
    },
  },

  // ---------------------------------------------------------------- more loops (set 3)
  {
    id: 'edm-future-bass',
    key: 'F',
    name: 'Future Bass Chords',
    genre: 'EDM',
    kind: 'synth',
    bpm: 150,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      // F – C – Dm – Bb, wobbly sidechained supersaws (half-time feel)
      const beat = 60 / bpm;
      const chords: [number, number[]][] = [[53, MAJOR], [48, MAJOR], [50, MINOR], [46, MAJOR]];
      const notes: SynthNote[] = [];
      chords.forEach(([r, iv], bar) => iv.forEach((x) => notes.push({ t: bar * 4 * beat, dur: 4 * beat * 0.95, note: r + 12 + x })));
      synth(c, notes, { wave: 'supersaw', cutoff: 3500, res: 0.6, detune: 28, gain: 0.45, width: 1, pump: { beat, depth: 0.85 } });
      synth(c, chords.map(([r], bar) => ({ t: bar * 4 * beat, dur: 4 * beat * 0.95, note: r - 12 })), { wave: 'sine', cutoff: 300, gain: 0.55, pump: { beat, depth: 0.8 } });
      const st = s16(bpm);
      pattern('x.........x.....', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.25, drive: 2 }));
      pattern('........x.......', st, 4, (t, _a, i) => clap(c, t, 1000 + i, 0.8));
    },
  },
  {
    id: 'edm-progressive-arp',
    key: 'Am',
    name: 'Progressive Arp',
    genre: 'EDM',
    kind: 'synth',
    bpm: 126,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const arp = [57, 60, 64, 69, 64, 60, 57, 64];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) notes.push({ t: i * st, dur: st * 0.6, note: arp[i % 8] + ((i >> 4) % 2 ? -4 : 0) });
      synth(c, notes, { wave: 'saw', cutoff: 1500, envMod: 2500, envDecay: 0.05, res: 0.9, gain: 0.35, width: 0.7 });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: b * 16 * st, dur: 15 * st, note: b % 2 ? 41 : 45 })), { wave: 'saw', cutoff: 280, gain: 0.5 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 150, f1: 48, decay: 0.24, drive: 1.6 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1010 + i, { decay: 0.08, gain: 0.25 }));
    },
  },
  {
    id: 'rave-piano-stabs',
    key: 'Gm',
    name: 'Rave Piano Stabs',
    genre: 'Rave',
    kind: 'synth',
    bpm: 135,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // Gm – Gm – Eb – F, bright piano-like stabs on the off-beats
      const notes = chordStabs([[55, MINOR], [55, MINOR], [51, MAJOR], [53, MAJOR]], [2, 6, 10, 14], bpm, 0.9);
      synth(c, notes, { wave: 'tri', cutoff: 6000, envMod: 3000, envDecay: 0.08, gain: 0.5, width: 0.5, release: 0.12 });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: (b * 16 * 60) / bpm / 4, dur: (15 * 60) / bpm / 4, note: [43, 43, 39, 41][b] })), { wave: 'sine', cutoff: 300, gain: 0.5 });
      for (let b = 0; b < 16; b++) kick(c, (b * 60) / bpm, { f0: 150, f1: 50, decay: 0.18, drive: 1.6, gain: 0.85 });
    },
  },
  {
    id: 'techno-rolling-bass',
    key: 'Am',
    name: 'Rolling Bass',
    genre: 'Techno',
    kind: 'bass',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const notes: SynthNote[] = [];
      // three 16ths after every kick, the classic rolling bass
      for (let i = 0; i < 64; i++) if (i % 4) notes.push({ t: i * st, dur: st * 0.7, note: 33 + (i % 16 === 14 ? 7 : 0) });
      synth(c, notes, { wave: 'saw', cutoff: 350, envMod: 900, envDecay: 0.04, res: 1.2, gain: 0.6, drive: 1.6 });
      synth(c, chordStabs([[57, MINOR], [57, MINOR], [57, MINOR], [57, MINOR]], [0], bpm, 4), { wave: 'tri', cutoff: 1500, gain: 0.2 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 140, f1: 45, decay: 0.22, drive: 2.5 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1020 + i, { decay: 0.05, gain: 0.25 }));
    },
  },
  {
    id: 'techno-minimal-groove',
    name: 'Minimal Groove',
    genre: 'Techno',
    kind: 'drums',
    bpm: 126,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 130, f1: 48, decay: 0.2, drive: 1.4 }));
      pattern('......x.......x.', st, 4, (t, _a, i) => clap(c, t, 1030 + i, 0.35));
      pattern('.x.x..x..x.x..x.', st, 4, (t, _a, i) => hat(c, t, 1040 + i, { decay: 0.015, gain: 0.25, pan: Math.sin(i * 1.7) * 0.6 }));
      pattern('...x.......x....', st, 4, (t, _a, i) => snare(c, t, 1050 + i, { gain: 0.25, tone: 400, decay: 0.03 }));
    },
  },
  {
    id: 'eurobeat-brass-stabs',
    key: 'Dm',
    name: 'Eurobeat Brass Stabs',
    genre: 'Eurobeat',
    kind: 'synth',
    bpm: 158,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // Dm – Bb – C – Dm, punchy detuned brass on the classic syncopation
      const notes = chordStabs([[62, MINOR], [58, MAJOR], [60, MAJOR], [62, MINOR]], [0, 3, 6, 10, 12], bpm, 1.2);
      wetPart(c, (p) => synth(p, notes, { wave: 'supersaw', cutoff: 2800, envMod: 3500, envDecay: 0.09, res: 0.7, detune: 20, gain: 0.65, width: 0.8 }), (p) => reverb(p, { size: 0.5, mix: 0.2 }));
      const st = s16(bpm);
      const roots = [38, 34, 36, 38];
      const bass: SynthNote[] = [];
      for (let bar = 0; bar < 4; bar++) for (let b = 0; b < 4; b++) bass.push({ t: (bar * 16 + b * 4 + 2) * st, dur: st, note: roots[bar] });
      synth(c, bass, { wave: 'saw', cutoff: 600, gain: 0.45 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 52, decay: 0.18, drive: 1.8, gain: 0.75 }));
    },
  },
  {
    id: 'hardstyle-raw-kick',
    name: 'Rawstyle Kick',
    genre: 'Hardstyle',
    kind: 'drums',
    bpm: 155,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 400, f1: 60, sweep: 0.015, decay: 0.2, drive: 8, click: 0.8, gain: 0.9 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1060 + i, { decay: 0.05, gain: 0.3 }));
    },
  },
  {
    id: 'jersey-club-triplets',
    name: 'Jersey Triplet Hats',
    genre: 'Jersey Club',
    kind: 'drums',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.16, drive: 2.2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1070 + i, 0.7));
      // hi-hat triplets on every beat
      const beat = 60 / bpm;
      for (let b = 0; b < 16; b++) for (let k = 0; k < 3; k++) hat(c, (b + k / 3) * beat, 1080 + b * 3 + k, { decay: 0.02, gain: k ? 0.12 : 0.2 });
    },
  },
  {
    id: 'scene-blog-house',
    key: 'Em',
    name: 'Blog House Stabs',
    genre: 'Scene',
    kind: 'synth',
    bpm: 128,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const notes = chordStabs([[52, MINOR], [52, MINOR], [48, MAJOR], [50, MAJOR]], [2, 6, 10, 14], bpm, 1.3);
      synth(c, notes, { wave: 'square', cutoff: 1600, envMod: 2500, envDecay: 0.07, res: 1, gain: 0.45, drive: 2, bits: 8 });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: (b * 16 * 60) / bpm / 4, dur: (15 * 60) / bpm / 4, note: [40, 40, 36, 38][b] })), { wave: 'square', cutoff: 400, gain: 0.4 });
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 180, f1: 50, decay: 0.16, drive: 2.2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1090 + i, 0.7));
    },
  },
  {
    id: 'breakcore-glitch-break',
    name: 'Glitch Break',
    genre: 'Breakcore',
    kind: 'drums',
    bpm: 175,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.x.....x.x.x...x.....x...x.x...', st, 4, (t) => kick(c, t, { f0: 160, f1: 50, decay: 0.1, drive: 3 }));
      pattern('....o..xx..xo..x....o.xxx..o.xxx', st, 4, (t, a, i) => snare(c, t, 1100 + i, { gain: a ? 0.9 : 0.45, tone: 260, decay: 0.06 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 1110 + i, { decay: 0.015, gain: 0.18 }));
      for (let i = 0; i < c.L.length; i++) {
        c.L[i] = crush(softClip(c.L[i], 2), 6);
        c.R[i] = crush(softClip(c.R[i], 2), 6);
      }
    },
  },
  {
    id: 'hyperpop-pluck-lead',
    key: 'D',
    name: 'Hyper Pluck Lead',
    genre: 'Hyperpop',
    kind: 'synth',
    bpm: 155,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // D – A – Bm – G, bright plucks with an octave-up sparkle
      const roots = [62, 57, 59, 55];
      const notes: SynthNote[] = [];
      for (let bar = 0; bar < 4; bar++)
        for (const s of [0, 2, 3, 6, 8, 11, 12, 14]) {
          const r = roots[bar];
          notes.push({ t: (bar * 16 + s) * st, dur: st * 1.2, note: r + [0, 4, 7, 12][s % 4] - (bar === 2 && s % 4 === 1 ? 1 : 0) });
        }
      synth(c, notes, { wave: 'pulse', cutoff: 3000, envMod: 5000, envDecay: 0.05, gain: 0.4, width: 0.9 });
      synth(c, roots.map((r, bar) => ({ t: bar * 16 * st, dur: 15 * st, note: r - 24 })), { wave: 'sine', cutoff: 400, gain: 0.55, drive: 2 });
      pattern('x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 190, f1: 55, decay: 0.12, drive: 2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1120 + i, 0.6));
    },
  },

  // ---------------------------------------------------------------- Aero (Frutiger Aero: glossy, airy, bright)
  {
    id: 'aero-bubble-pluck',
    key: 'C',
    name: 'Bubble Plucks',
    genre: 'Aero',
    kind: 'synth',
    bpm: 110,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // C – G – Am – F, glassy sine/triangle plucks in a rolling arpeggio
      const chords = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) notes.push({ t: i * st, dur: st * 0.9, note: chords[i >> 4][[0, 2, 1, 3][i % 4]] + 12, vel: i % 2 ? 0.6 : 1 });
      synth(c, notes, { wave: 'tri', cutoff: 7000, envMod: 4000, envDecay: 0.04, gain: 0.35, width: 1, release: 0.25 });
      synth(c, chords.map((ch, bar) => ({ t: bar * 16 * st, dur: 15 * st, note: ch[0] - 24 })), { wave: 'sine', cutoff: 400, gain: 0.5 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 140, f1: 50, decay: 0.2, drive: 1.6, gain: 1 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 1200 + i, { decay: 0.02, gain: i % 2 ? 0.06 : 0.12, pan: i % 2 ? 0.5 : -0.5 }));
    },
  },
  {
    id: 'aero-glass-pad',
    key: 'G',
    name: 'Glass Sky Pad',
    genre: 'Aero',
    kind: 'synth',
    bpm: 100,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const bar = (4 * 60) / bpm;
      // G – Em – G – D, wide airy pad with soft chimes on top
      const chords: [number, number[]][] = [[55, MAJOR], [52, MINOR], [55, MAJOR], [50, MAJOR]];
      const notes: SynthNote[] = [];
      chords.forEach(([r, iv], b) => iv.forEach((x) => notes.push({ t: b * bar, dur: bar * 0.96, note: r + 12 + x })));
      synth(c, notes, { wave: 'supersaw', cutoff: 2600, res: 0.4, detune: 12, gain: 0.22, attack: 0.05, release: 0.3, width: 1 });
      synth(c, chords.map(([r], b) => ({ t: b * bar, dur: bar * 0.96, note: r - 12 })), { wave: 'sine', cutoff: 300, gain: 0.5 });
      const chime: SynthNote[] = [79, 83, 86, 91, 86, 83, 79, 74].map((n, i) => ({ t: i * bar * 0.5, dur: 0.2, note: n, vel: 0.5 }));
      synth(c, chime, { wave: 'sine', cutoff: 9000, gain: 0.12, release: 0.8 });
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 140, f1: 48, decay: 0.22, drive: 1.6, gain: 1 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1270 + i, { decay: 0.06, gain: 0.18 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1280 + i, 0.45));
    },
  },
  {
    id: 'aero-chill-beat',
    name: 'Chill Aero Beat',
    genre: 'Aero',
    kind: 'drums',
    bpm: 100,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 110, f1: 48, decay: 0.25, drive: 1.2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 1210 + i, { gain: 0.5, tone: 330, decay: 0.08, bright: 0.4 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 1220 + i, { decay: 0.04, gain: 0.15, pan: Math.sin(i) * 0.6 }));
      pattern('.......x.......x', st, 4, (t, _a, i) => hat(c, t, 1240 + i, { decay: 0.12, gain: 0.12 }));
    },
  },
  {
    id: 'aero-water-arp',
    key: 'D',
    name: 'Water Arp',
    genre: 'Aero',
    kind: 'synth',
    bpm: 120,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // D – A – Bm – G, droplet-like bells in two octaves
      const roots = [62, 57, 59, 55];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) {
        const r = roots[i >> 4];
        const minor = (i >> 4) === 2;
        notes.push({ t: i * st, dur: st * 0.5, note: r + [0, minor ? 3 : 4, 7, 12, 19, 12, 7, minor ? 3 : 4][i % 8] + 12, vel: 0.7 });
      }
      synth(c, notes, { wave: 'sine', cutoff: 9000, gain: 0.35, release: 0.35, width: 0.9 });
      synth(c, roots.map((r, bar) => ({ t: bar * 16 * st, dur: 15 * st, note: r - 24 })), { wave: 'sine', cutoff: 300, gain: 0.55 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 130, f1: 50, decay: 0.2, drive: 1.2, gain: 0.75 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1250 + i, 0.4));
    },
  },
  {
    id: 'aero-sunrise-house',
    key: 'A',
    name: 'Sunrise House',
    genre: 'Aero',
    kind: 'synth',
    bpm: 122,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // A – F#m – D – E, soft major-key house chords, sidechained
      const beat = 60 / bpm;
      const notes = chordStabs([[57, MAJOR], [54, MINOR], [50, MAJOR], [52, MAJOR]], [2, 6, 10, 14], bpm, 1.6);
      synth(c, notes, { wave: 'saw', cutoff: 2200, envMod: 1500, envDecay: 0.1, res: 0.5, gain: 0.4, width: 0.8, pump: { beat, depth: 0.6 } });
      synth(c, [0, 1, 2, 3].map((b) => ({ t: b * 4 * beat, dur: 3.9 * beat, note: [45, 42, 38, 40][b] - 12 })), { wave: 'sine', cutoff: 300, gain: 0.55, pump: { beat, depth: 0.7 } });
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 140, f1: 48, decay: 0.24, drive: 1.4 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1260 + i, { decay: 0.09, gain: 0.25 }));
    },
  },
  // Aero set 2: grooves to play over chill / future-funk / city-pop / vapor / Y2K-pop / hyperpop songs.
  // Kick and snare sit exactly on the grid (decks load loops with firstBeat 0); only hats and percussion swing.
  {
    id: 'aero-downtempo-break',
    name: 'Downtempo Break',
    genre: 'Aero',
    kind: 'drums',
    bpm: 88,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const sw = st * 0.16;
      pattern('x.........x.....x.x.......x..x..', st, 4, (t) => kick(c, t, { f0: 120, f1: 50, decay: 0.2, drive: 1.3 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 1400 + i, { gain: 0.7, tone: 200, decay: 0.1 }));
      pattern('.......x.........x.....x...x....', st, 4, (t, _a, i) => snare(c, t, 1420 + i, { gain: 0.18, tone: 220, decay: 0.05 }));
      pattern('x.xxx.x.x.xxx.x.', st, 4, (t, _a, i) => hat(c, t + (i % 2 ? sw : 0), 1440 + i, { decay: 0.03, gain: i % 4 ? 0.12 : 0.2, pan: 0.3 }));
    },
  },
  {
    id: 'aero-mallsoft-tops',
    name: 'Mallsoft Tops (no kick)',
    genre: 'Aero',
    kind: 'drums',
    bpm: 96,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      // tops only, so it layers over a song's own kick and bass
      const st = s16(bpm);
      const sw = st * 0.18;
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1460 + i, 0.3));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => snare(c, t, 1480 + i, { gain: 0.15, tone: 1700, decay: 0.012, bright: 5000 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t + (i % 2 ? sw : 0), 1500 + i, { decay: 0.045, gain: i % 2 ? 0.3 : 0.45, pan: i % 2 ? 0.5 : -0.5 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1540 + i, { decay: 0.14, gain: 0.35 }));
      tame(c, 3);
    },
  },
  {
    id: 'aero-citypop-groove',
    name: 'City Pop Groove',
    genre: 'Aero',
    kind: 'drums',
    bpm: 104,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const sw = st * 0.1;
      pattern('x......x..x.....x.....x...x..x..', st, 4, (t) => kick(c, t, { f0: 130, f1: 52, decay: 0.16, drive: 1.3 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 1560 + i, { gain: 0.75, tone: 230, decay: 0.09 }));
      pattern('......x.........', st, 4, (t, _a, i) => snare(c, t, 1580 + i, { gain: 0.15, tone: 240, decay: 0.04 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t + (i % 2 ? sw : 0), 1600 + i, { decay: 0.025, gain: i % 4 === 2 ? 0.22 : 0.1 }));
      pattern('..............x.', st, 4, (t, _a, i) => hat(c, t, 1670 + i, { decay: 0.09, gain: 0.14, pan: -0.3 }));
    },
  },
  {
    id: 'aero-shaker-tops',
    name: 'Glossy Shaker Tops (no kick)',
    genre: 'Aero',
    kind: 'drums',
    bpm: 112,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const sw = st * 0.12;
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1680 + i, 0.3));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t + (i % 2 ? sw : 0), 1700 + i, { decay: 0.05, gain: i % 4 === 2 ? 0.5 : 0.3, pan: 0.4 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1770 + i, { decay: 0.09, gain: 0.45, pan: -0.4 }));
      pattern('x...............', st, 4, (t, _a, i) => snare(c, t, 1790 + i, { gain: 0.15, tone: 1500, decay: 0.015, bright: 5000 }));
      tame(c, 3);
    },
  },
  {
    id: 'aero-future-funk-drums',
    name: 'Future Funk Disco',
    genre: 'Aero',
    kind: 'drums',
    bpm: 118,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 150, f1: 52, decay: 0.15, drive: 1.5 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1800 + i, 0.6));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 1820 + i, { gain: 0.35, tone: 240, decay: 0.07 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 1840 + i, { decay: 0.1, gain: 0.22 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 1860 + i, { decay: 0.015, gain: 0.07, pan: i % 2 ? 0.5 : -0.5 }));
    },
  },
  {
    id: 'aero-y2k-pop-beat',
    name: 'Y2K Pop Beat',
    genre: 'Aero',
    kind: 'drums',
    bpm: 126,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...x...x...x...x.x.', st, 4, (t) => kick(c, t, { f0: 160, f1: 50, decay: 0.17, drive: 1.8 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 1930 + i, 0.55));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 1950 + i, { gain: 0.4, tone: 200, decay: 0.1 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 1970 + i, { decay: 0.03, gain: 0.14, pan: -0.3 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 2000 + i, { decay: 0.05, gain: 0.18, pan: 0.4 }));
    },
  },
  {
    id: 'aero-hyperpop-drums',
    name: 'Hyperpop Glitter Drums',
    genre: 'Aero',
    kind: 'drums',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x.....x...x.....x.....x...x..x..', st, 4, (t) => kick(c, t, { f0: 190, f1: 50, decay: 0.14, drive: 2 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 2020 + i, 0.7));
      pattern('x.x.x.x.x.x.x.x.x.x.x.x.x.x.xxxx', st, 4, (t, _a, i) => hat(c, t, 2040 + i, { decay: 0.02, gain: 0.16, pan: Math.sin(i * 0.7) * 0.6 }));
      // 32nd-note glitter rolls into every second bar
      for (let bar = 1; bar < 4; bar += 2) for (let k = 0; k < 8; k++) hat(c, (bar * 16 + 12 + k / 2) * st, 2100 + bar * 8 + k, { decay: 0.012, gain: 0.06 + k * 0.012 });
    },
  },
  {
    id: 'aero-bubblegum-bounce',
    name: 'Bubblegum Bounce',
    genre: 'Aero',
    kind: 'drums',
    bpm: 160,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 55, decay: 0.12, drive: 1.8 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 2140 + i, 0.6));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 2160 + i, { decay: 0.05, gain: 0.2 }));
      pattern('.x.x.x.x.x.x.x.x', st, 4, (t, _a, i) => snare(c, t, 2180 + i, { gain: 0.12, tone: 1800, decay: 0.01, bright: 6000 }));
    },
  },
  {
    id: 'aero-vapor-pad',
    key: 'Fm',
    name: 'Vapor Glass Pad',
    genre: 'Aero',
    kind: 'synth',
    bpm: 90,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const bar = (4 * 60) / bpm;
      // Fm – Db – Ab – Eb, soft beatless pad with a chime per bar (no drums: sits on any groove)
      const chords: [number, number[]][] = [[53, [0, 3, 7]], [49, [0, 4, 7]], [56, [0, 4, 7]], [51, [0, 4, 7]]];
      const notes: SynthNote[] = [];
      chords.forEach(([r, iv], b) => iv.forEach((x) => notes.push({ t: b * bar, dur: bar * 0.9, note: r + 12 + x })));
      synth(c, notes, { wave: 'supersaw', voices: 3, cutoff: 1800, res: 0.4, detune: 10, gain: 0.25, attack: 0.4, release: 0.5, width: 1 });
      synth(c, chords.map(([r], b) => ({ t: b * bar, dur: bar * 0.9, note: r - 12 })), { wave: 'sine', cutoff: 300, gain: 0.35, attack: 0.2, release: 0.5 });
      const chime: SynthNote[] = chords.map(([r, iv], b) => ({ t: b * bar + bar / 2, dur: 0.1, note: r + 24 + iv[2], vel: 0.5 }));
      synth(c, chime, { wave: 'sine', cutoff: 9000, gain: 0.2, release: 1.2 });
    },
  },
  {
    id: 'aero-citypop-keys',
    key: 'Dm',
    name: 'City Pop Keys',
    genre: 'Aero',
    kind: 'synth',
    bpm: 108,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // Dm – Bb – F – C, e-piano-like stabs on the off-beats with a bouncing bass
      const chords: [number, number[]][] = [[62, [0, 3, 7]], [58, [0, 4, 7]], [65, [-5, 0, 4]], [60, [0, 4, 7]]];
      synth(c, chordStabs(chords, [3, 6, 10, 14], bpm, 1.4), { wave: 'tri', cutoff: 3500, envMod: 2500, envDecay: 0.08, gain: 0.3, width: 0.8, release: 0.12 });
      const bass: SynthNote[] = [];
      chords.forEach(([r], b) => [0, 7, 10].forEach((s, k) => bass.push({ t: (b * 16 + s) * st, dur: st * 2.5, note: r - 24 + (k === 1 ? 12 : 0) })));
      synth(c, bass, { wave: 'sine', cutoff: 400, gain: 0.45, drive: 1.3 });
      pattern('x.......x.......', st, 4, (t) => kick(c, t, { f0: 120, f1: 50, decay: 0.14, drive: 1.2, gain: 0.7 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 2200 + i, 0.4));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 2220 + i, { decay: 0.03, gain: 0.1 }));
    },
  },
  {
    id: 'aero-water-drop-rhythm',
    key: 'Eb',
    name: 'Water Drop Rhythm',
    genre: 'Aero',
    kind: 'synth',
    bpm: 100,
    bars: 4,
    steadyBeat: false,
    render(c, bpm) {
      const st = s16(bpm);
      // Eb-major-pentatonic droplets on a 16th grid over a held Eb / Bb bed, soft four-to-the-floor
      const scale = [63, 65, 67, 70, 72, 75, 77, 79];
      const steps = [0, 3, 6, 8, 10, 13];
      const drops: SynthNote[] = [];
      for (let bar = 0; bar < 4; bar++) steps.forEach((s, k) => drops.push({ t: (bar * 16 + s) * st, dur: st * 0.3, note: scale[(k * 3 + bar * 2) % scale.length] + 12, vel: k % 2 ? 0.6 : 1 }));
      synth(c, drops, { wave: 'sine', cutoff: 9000, gain: 0.35, release: 0.2, width: 1 });
      synth(c, [0, 2].map((b) => ({ t: b * 16 * st, dur: 31 * st, note: b ? 46 : 39 })), { wave: 'sine', cutoff: 300, gain: 0.35, attack: 0.1, release: 0.4 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 130, f1: 50, decay: 0.16, drive: 1.3, gain: 0.9 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 2230 + i, 0.35));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 2240 + i, { decay: 0.04, gain: 0.12 }));
    },
  },
  {
    id: 'aero-bubble-hyper-arp',
    key: 'Bb',
    name: 'Bubbly Hyper Arp',
    genre: 'Aero',
    kind: 'synth',
    bpm: 155,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // Bb – F – Gm – Eb, bubbly square-ish 16th arp, two octaves up, with a light kick
      const chords = [[70, 74, 77, 82], [65, 69, 72, 77], [67, 70, 74, 79], [63, 67, 70, 75]];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) notes.push({ t: i * st, dur: st * 0.7, note: chords[i >> 4][[0, 1, 2, 3, 2, 1][i % 6]] + (i % 8 === 7 ? 12 : 0), vel: i % 4 ? 0.6 : 1 });
      synth(c, notes, { wave: 'pulse', cutoff: 2500, envMod: 3000, envDecay: 0.03, gain: 0.25, width: 1, release: 0.06 });
      synth(c, chords.map((ch, b) => ({ t: b * 16 * st, dur: 15 * st, note: ch[0] - 36 })), { wave: 'sine', cutoff: 300, gain: 0.4 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 160, f1: 55, decay: 0.12, drive: 1.6, gain: 0.8 }));
    },
  },
  ...(
    [
      ['aero-water-drops', 'Water Drops', 2.5, (c: Canvas) => {
        // droplets: short sine blips with a fast upward pitch bend
        const rnd = noise(1301);
        for (let k = 0; k < 9; k++) {
          const t = k * 0.24 + (rnd() + 1) * 0.04;
          const f0 = 700 + ((k * 397) % 900);
          let ph = 0;
          for (let i = 0; i < 0.12 * c.sr; i++) {
            const s = i / c.sr;
            ph += (f0 * (1 + 2.5 * s / 0.12)) / c.sr;
            const v = Math.sin(TAU * ph) * Math.exp(-s / 0.03) * 0.6;
            c.add(Math.round(t * c.sr) + i, v * (k % 2 ? 0.6 : 1), v * (k % 2 ? 1 : 0.6));
          }
        }
      }],
      ['aero-bubbles', 'Bubbles', 2, (c: Canvas) => {
        const rnd = noise(1311);
        for (let k = 0; k < 16; k++) {
          const t = k * 0.11 + (rnd() + 1) * 0.02;
          const f0 = 400 + k * 60;
          let ph = 0;
          for (let i = 0; i < 0.06 * c.sr; i++) {
            const s = i / c.sr;
            ph += (f0 * (1 + 4 * s / 0.06)) / c.sr;
            c.add(Math.round(t * c.sr) + i, Math.sin(TAU * ph) * Math.sin((Math.PI * s) / 0.06) * 0.4, Math.sin(TAU * ph * 1.01) * Math.sin((Math.PI * s) / 0.06) * 0.4);
          }
        }
      }],
      ['aero-wind-chimes', 'Wind Chimes', 4, (c: Canvas) => {
        const notes = [84, 88, 91, 96, 93, 89, 86, 91, 98, 84];
        notes.forEach((n, k) => synth(c, [{ t: k * 0.27 + (k % 3) * 0.05, dur: 0.05, note: n, vel: 0.5 + (k % 3) * 0.2 }], { wave: 'sine', cutoff: 12000, gain: 0.35, release: 1.6, width: 1 }, 1320 + k));
      }],
      ['aero-glass-chime', 'Glass Chime', 3, (c: Canvas) => {
        // a bright major-ninth arpeggio, bell-like
        [72, 76, 79, 83, 86].forEach((n, k) => synth(c, [{ t: k * 0.09, dur: 0.1, note: n, vel: 0.8 }], { wave: 'tri', cutoff: 9000, gain: 0.35, release: 2, width: 0.8 }, 1330 + k));
        sweep(c, 0, 1.5, 1340, { from: 3000, to: 12000, gainFrom: 0.15, gainTo: 0.0, res: 1 });
      }],
    ] as [string, string, number, (c: Canvas) => void][]
  ).map(
    ([id, name, seconds, render]): LoopDef => ({ id, name, genre: 'Aero', kind: 'sfx', bpm: 0, bars: 0, seconds, steadyBeat: false, render }),
  ),

  // ---------------------------------------------------------------- FX one-shots
  {
    id: 'fx-laser',
    name: 'Laser Zaps',
    genre: 'FX',
    kind: 'sfx',
    bpm: 0,
    bars: 0,
    seconds: 1.2,
    steadyBeat: false,
    render(c) {
      for (const t0 of [0, 0.22, 0.44]) {
        let ph = 0;
        const n = Math.round(0.2 * c.sr);
        for (let i = 0; i < n; i++) {
          const s = i / c.sr;
          ph += (3200 * Math.exp(-s / 0.04) + 180) / c.sr;
          const v = Math.sin(TAU * ph) * Math.exp(-s / 0.08) * 0.6;
          c.add(Math.round(t0 * c.sr) + i, v, v * 0.7);
        }
      }
    },
  },
  {
    id: 'fx-siren',
    name: 'Rave Siren',
    genre: 'FX',
    kind: 'sfx',
    bpm: 0,
    bars: 0,
    seconds: 3,
    steadyBeat: false,
    render(c) {
      let ph = 0;
      const n = Math.round(2.9 * c.sr);
      for (let i = 0; i < n; i++) {
        const s = i / c.sr;
        ph += (700 + 350 * Math.sin(TAU * 1.5 * s)) / c.sr;
        const env = Math.min(1, s / 0.05) * Math.min(1, (2.9 - s) / 0.2);
        const v = softClip(Math.sin(TAU * ph) * 2, 1.5) * 0.4 * env;
        c.add(i, v, v);
      }
    },
  },
  {
    id: 'fx-glitch',
    name: 'Glitch Stutter',
    genre: 'FX',
    kind: 'sfx',
    bpm: 0,
    bars: 0,
    seconds: 1,
    steadyBeat: false,
    render(c) {
      const rnd = noise(99);
      const grain = Math.round(0.03 * c.sr);
      for (let g = 0; g < 24; g++) {
        const f0 = 200 + ((g * 7919) % 2400);
        let ph = 0;
        const start = Math.round(g * grain * 1.35);
        for (let i = 0; i < grain; i++) {
          ph += f0 / c.sr;
          const v = crush(Math.sign(Math.sin(TAU * ph)) * 0.3 + rnd() * 0.1, 4) * (1 - i / grain);
          c.add(start + i, v * (g % 2 ? 1 : 0.4), v * (g % 2 ? 0.4 : 1));
        }
      }
    },
  },
  // ---------------------------------------------------------------- set 4: two more per genre (drums + tonal)
  {
    id: 'edm-tech-house-groove',
    name: 'Tech House Groove',
    genre: 'EDM',
    kind: 'drums',
    bpm: 125,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const sw = st * 0.12;
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 150, f1: 47, decay: 0.24, drive: 2, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 3000 + i, 0.6));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 3020 + i, { decay: 0.07, gain: 0.3 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t + (i % 2 ? sw : 0), 3080 + i, { decay: 0.012, gain: i % 2 ? 0.14 : 0.07, pan: 0.3 }));
      // rim shots on the off-16ths: the shuffle tech house lives on
      pattern('...x..x....x.x.....x..x...x..x..', st, 4, (t, _a, i) => snare(c, t + sw, 3160 + i, { tone: 900, decay: 0.015, gain: 0.25, bright: 4000 }));
    },
  },
  {
    id: 'edm-future-rave-lead',
    key: 'Fm',
    name: 'Future Rave Lead',
    genre: 'EDM',
    kind: 'synth',
    bpm: 126,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // Fm – Fm – Db – Eb, a dark detuned 16th riff over a sidechained sub
      const chords = [[65, 68, 72], [65, 68, 77], [61, 65, 68], [63, 67, 70]];
      const shape = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 0, 1, 0];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) if ('x.xxx.xxx.xxx.xx'[i % 16] === 'x') notes.push({ t: i * st, dur: st * 0.8, note: chords[i >> 4][shape[i % 16]], vel: i % 4 ? 0.75 : 1 });
      synth(c, notes, { wave: 'supersaw', voices: 5, detune: 30, cutoff: 2000, envMod: 3500, envDecay: 0.07, res: 1.1, gain: 0.6, width: 0.9 });
      synth(c, [41, 41, 37, 39].map((n, b) => ({ t: b * 16 * st, dur: 16 * st, note: n })), { wave: 'sine', cutoff: 400, gain: 0.3, release: 0.01, pump: { beat: 4 * st, depth: 0.9 } });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 180, f1: 50, decay: 0.24, drive: 2.2, gain: 0.9 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 3200 + i, { decay: 0.06, gain: 0.22 }));
    },
  },
  {
    id: 'rave-bleep-bass',
    key: 'Em',
    name: 'Bleep & Bass',
    genre: 'Rave',
    kind: 'bass',
    bpm: 135,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // early-90s Sheffield bleeps: pure sine blips over a huge sub, E minor
      const sub: SynthNote[] = [
        { t: 0, dur: st * 5, note: 40 }, { t: st * 6, dur: st * 2, note: 43 }, { t: st * 10, dur: st * 5, note: 40 },
        { t: st * 16, dur: st * 5, note: 40 }, { t: st * 22, dur: st * 2, note: 47 }, { t: st * 26, dur: st * 4, note: 38, slide: 40 },
      ];
      synth(c, [...sub, ...sub.map((n) => ({ ...n, t: n.t + 32 * st }))], { wave: 'sine', cutoff: 2000, gain: 0.9, drive: 1.8, glide: 0.04, release: 0.03 });
      const bleeps = [76, 79, 83, 79, 76, 71, 74, 76];
      const bl: SynthNote[] = [];
      pattern('x..x..x...x.x...', st, 4, (t, _a, i) => bl.push({ t, dur: st * 0.6, note: bleeps[(i >> 1) % 8], vel: 0.8 }));
      synth(c, bl, { wave: 'sine', cutoff: 9000, gain: 0.3, release: 0.02, width: 0.5 });
      pattern('x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 140, f1: 50, decay: 0.14, drive: 1.6, gain: 0.8 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 3300 + i, { tone: 200, gain: 0.6, decay: 0.1 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 3340 + i, { decay: 0.025, gain: 0.16 }));
    },
  },
  {
    id: 'rave-hardcore-kicks',
    name: 'Hardcore Rave Drums',
    genre: 'Rave',
    kind: 'drums',
    bpm: 145,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 220, f1: 52, sweep: 0.03, decay: 0.2, drive: 3.2, click: 0.5, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 3400 + i, 0.6));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 3420 + i, { decay: 0.08, gain: 0.3 }));
      // snare fills at the ends of bars 2 (short) and 4 (long)
      pattern('............................xxxx........................x.xxxxxx', st, 4, (t, _a, i) => snare(c, t, 3460 + i, { tone: 230, gain: 0.45, decay: 0.06 }));
      cymbal(c, 0, 3499, 0.9, 0.22);
    },
  },
  {
    id: 'techno-hard-groove',
    name: 'Hard Techno Groove',
    genre: 'Techno',
    kind: 'drums',
    bpm: 145,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // driven kick with a rumble tail (a low, filtered echo of itself on the off-16ths)
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 160, f1: 44, sweep: 0.03, decay: 0.22, drive: 4, click: 0.4, gain: 0.95 }));
      pattern('..x...x...x...x.', st, 4, (t) => kick(c, t, { f0: 60, f1: 42, decay: 0.12, drive: 2, click: 0, gain: 0.25 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 3500 + i, { decay: 0.06, gain: 0.32 }));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => cymbal(c, t, 3560 + i, 0.08, i % 2 ? 0.05 : 0.09));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 3630 + i, 0.4));
    },
  },
  {
    id: 'techno-dub-chord',
    key: 'Cm',
    name: 'Dub Techno Chords',
    genre: 'Techno',
    kind: 'synth',
    bpm: 126,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // Cm7 stabs drowned in dotted-8th echoes and a hall, Fm7 on the last bar
      const notes = chordStabs([[60, [0, 3, 7, 10]], [60, [0, 3, 7, 10]], [60, [0, 3, 7, 10]], [53, [0, 3, 7, 10, 15]]], [2, 10], bpm, 1);
      wetPart(
        c,
        (p) => synth(p, notes, { wave: 'saw', cutoff: 700, envMod: 1400, envDecay: 0.12, res: 1.1, gain: 0.5, width: 0.6, release: 0.08 }),
        (p) => {
          echo(p, 3 * st, 0.45, 0.7);
          reverb(p, { size: 0.85, damp: 0.5, mix: 0.4 });
        },
      );
      synth(c, [36, 36, 36, 29].map((n, b) => ({ t: b * 16 * st, dur: 15 * st, note: n })), { wave: 'sine', cutoff: 300, gain: 0.4 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 150, f1: 46, decay: 0.26, drive: 2.4, gain: 1 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 3700 + i, { decay: 0.04, gain: 0.18 }));
    },
  },
  {
    id: 'eurobeat-disco-drums',
    name: 'Eurobeat Disco Drums',
    genre: 'Eurobeat',
    kind: 'drums',
    bpm: 160,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 52, decay: 0.17, drive: 1.9, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => {
        snare(c, t, 3800 + i, { tone: 210, gain: 0.55, decay: 0.12 });
        clap(c, t, 3840 + i, 0.45);
      });
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 3880 + i, { decay: 0.09, gain: 0.32 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 3940 + i, { decay: 0.015, gain: 0.12, pan: 0.4 }));
      cymbal(c, 0, 3999, 1.1, 0.25);
    },
  },
  {
    id: 'eurobeat-lead-arp',
    key: 'Bm',
    name: 'Eurobeat Octave Lead',
    genre: 'Eurobeat',
    kind: 'synth',
    bpm: 156,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // Bm – G – A – F#m: the 16th lead that jumps octaves, over the off-beat octave bass
      const chords = [[71, 74, 78], [67, 71, 74], [69, 73, 76], [66, 69, 73]];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) {
        const ch = chords[i >> 4];
        notes.push({ t: i * st, dur: st * 0.85, note: ch[[0, 1, 2, 1][i % 4]] + (i % 8 >= 4 ? 12 : 0), vel: i % 2 ? 0.7 : 1 });
      }
      wetPart(c, (p) => synth(p, notes, { wave: 'supersaw', voices: 5, detune: 18, cutoff: 2800, envMod: 2500, envDecay: 0.05, gain: 0.45, width: 0.8 }), (p) => reverb(p, { size: 0.5, mix: 0.15 }));
      const roots = [47, 43, 45, 42];
      const bass: SynthNote[] = [];
      for (let i = 0; i < 32; i++) bass.push({ t: i * 2 * st, dur: st * 0.9, note: roots[i >> 3] - (i % 2 ? 0 : 12) });
      synth(c, bass, { wave: 'saw', cutoff: 900, envMod: 1200, envDecay: 0.05, gain: 0.5 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 170, f1: 52, decay: 0.16, drive: 1.8, gain: 0.85 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 4000 + i, 0.5));
    },
  },
  {
    id: 'aero-glossy-2step',
    name: 'Glossy 2-Step',
    genre: 'Aero',
    kind: 'drums',
    bpm: 132,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      const sw = st * 0.2;
      // UK garage skip: kick on 1 and the "and" of 3, crisp snare on 2 and 4, swung shaker
      pattern('x.........x.....x.........x..x..', st, 4, (t) => kick(c, t, { f0: 150, f1: 50, decay: 0.2, drive: 1.6, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => {
        snare(c, t, 4100 + i, { tone: 230, gain: 0.55, decay: 0.09, bright: 3500 });
        clap(c, t, 4140 + i, 0.35);
      });
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t + (i % 2 ? sw : 0), 4180 + i, { decay: 0.02, gain: i % 2 ? 0.16 : 0.08, pan: i % 4 < 2 ? -0.3 : 0.3 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t + sw, 4260 + i, { decay: 0.06, gain: 0.18 }));
    },
  },
  {
    id: 'aero-marimba-groove',
    key: 'C',
    name: 'Marimba Groove',
    genre: 'Aero',
    kind: 'synth',
    bpm: 112,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // C – Am – F – G, sunny mallet pattern (sine body + quiet 4th-partial "tock")
      const chords = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]];
      const notes: SynthNote[] = [];
      pattern('x.xx.x.xx.x.x.x.', st, 4, (t, _a, i) => notes.push({ t, dur: st * 0.3, note: chords[i >> 4][[0, 2, 1, 3, 2, 1, 3, 0][(i >> 1) % 8]] + 12, vel: i % 4 ? 0.7 : 1 }));
      wetPart(
        c,
        (p) => {
          synth(p, notes, { wave: 'sine', cutoff: 8000, gain: 0.5, release: 0.25, width: 0.7 }, 4300);
          synth(p, notes.map((n) => ({ ...n, note: n.note + 24, dur: 0.01, vel: (n.vel ?? 1) * 0.35 })), { wave: 'sine', cutoff: 12000, gain: 0.5, release: 0.04 }, 4301);
        },
        (p) => reverb(p, { size: 0.6, mix: 0.25 }),
      );
      synth(c, chords.map((ch, b) => ({ t: b * 16 * st, dur: 15 * st, note: ch[0] - 24 })), { wave: 'tri', cutoff: 600, gain: 0.45 });
      pattern('x.......x.......', st, 4, (t) => kick(c, t, { f0: 140, f1: 50, decay: 0.18, drive: 1.4, gain: 0.85 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 4320 + i, 0.45));
      pattern('xxxxxxxxxxxxxxxx', st, 4, (t, _a, i) => hat(c, t, 4340 + i, { decay: 0.02, gain: i % 2 ? 0.1 : 0.05 }));
    },
  },
  {
    id: 'hardstyle-groove-drums',
    name: 'Hardstyle Groove',
    genre: 'Hardstyle',
    kind: 'drums',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // distorted "punch" kick with its tok click, off-beat hats and a clap, the rhythm under every hardstyle drop
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 320, f1: 52, sweep: 0.018, decay: 0.22, drive: 7, click: 0.7, gain: 0.85 }));
      pattern('..x...x...x...x.', st, 4, (t, _a, i) => hat(c, t, 4400 + i, { decay: 0.07, gain: 0.35 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 4460 + i, 0.55));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 4500 + i, { decay: 0.015, gain: 0.1, pan: -0.4 }));
    },
  },
  {
    id: 'hardstyle-anthem-chords',
    key: 'Gm',
    name: 'Anthem Chords',
    genre: 'Hardstyle',
    kind: 'synth',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const beat = 60 / bpm;
      // Gm – Eb – Bb – F, huge sidechained supersaw chords held for the bar
      const chords: [number, number[]][] = [[55, [0, 3, 7, 12, 15]], [51, [0, 4, 7, 12, 16]], [58, [0, 4, 7, 12]], [53, [0, 4, 7, 12, 16]]];
      const notes: SynthNote[] = [];
      chords.forEach(([r, iv], b) => iv.forEach((x) => notes.push({ t: b * 4 * beat, dur: 4 * beat * 0.97, note: r + x })));
      wetPart(c, (p) => synth(p, notes, { wave: 'supersaw', detune: 28, cutoff: 3500, res: 0.6, gain: 0.55, attack: 0.01, release: 0.1, width: 1, pump: { beat, depth: 0.85 } }), (p) => reverb(p, { size: 0.85, mix: 0.3 }));
      // kick tuned to G (49 Hz): a distorted hardstyle kick is a bass note
      for (let b = 0; b < 16; b++) kick(c, b * beat, { f0: 300, f1: 49, sweep: 0.02, decay: 0.2, drive: 6, click: 0.6, gain: 0.8 });
    },
  },
  {
    id: 'jersey-club-pluck',
    key: 'Gm',
    name: 'Jersey Club Pluck',
    genre: 'Jersey Club',
    kind: 'synth',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // bouncy G minor pluck hook (Gm – Eb – Bb – F) over the signature kick run
      const hook = [67, 70, 74, 79, 67, 63, 70, 67, 70, 74, 67, 74, 65, 69, 72, 67];
      const notes: SynthNote[] = [];
      pattern('x..x..x.x..x..x.', st, 4, (t, _a, i) => notes.push({ t, dur: st * 0.5, note: hook[((i >> 4) * 4 + ((i % 16) >> 2)) % 16], vel: i % 16 ? 0.8 : 1 }));
      wetPart(c, (p) => synth(p, notes, { wave: 'square', cutoff: 1500, envMod: 4000, envDecay: 0.05, res: 0.9, gain: 0.4, release: 0.05, width: 0.6 }), (p) => reverb(p, { size: 0.5, mix: 0.2 }));
      synth(c, [43, 39, 46, 41].map((n, b) => ({ t: b * 16 * st, dur: 15 * st, note: n })), { wave: 'saw', cutoff: 500, gain: 0.4 });
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 170, f1: 49, decay: 0.16, drive: 2.2, gain: 0.85 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 4600 + i, 0.6));
    },
  },
  {
    id: 'jersey-club-sliding-808',
    key: 'Fm',
    name: 'Jersey Sliding 808',
    genre: 'Jersey Club',
    kind: 'bass',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // F minor 808 riding the kick run, sliding up to Ab and C
      const line: SynthNote[] = [
        { t: 0, dur: st * 3.5, note: 41 }, { t: st * 4, dur: st * 3.5, note: 41 }, { t: st * 8, dur: st * 2.5, note: 44, slide: 41 },
        { t: st * 11, dur: st * 2.5, note: 48, slide: 44 }, { t: st * 14, dur: st * 2, note: 41 },
        { t: st * 16, dur: st * 3.5, note: 41 }, { t: st * 20, dur: st * 3.5, note: 39 }, { t: st * 24, dur: st * 2.5, note: 44 },
        { t: st * 27, dur: st * 2.5, note: 46, slide: 44 }, { t: st * 30, dur: st * 2, note: 48, slide: 41 },
      ];
      synth(c, [...line, ...line.map((n) => ({ ...n, t: n.t + 32 * st }))], { wave: 'sine', cutoff: 6000, gain: 0.9, drive: 3, glide: 0.05, release: 0.03 });
      pattern('x...x...x..x..x.', st, 4, (t) => kick(c, t, { f0: 180, f1: 60, decay: 0.07, drive: 2, gain: 0.75 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 4700 + i, 0.7));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 4720 + i, { decay: 0.02, gain: 0.15 }));
    },
  },
  {
    id: 'scene-electro-drums',
    name: 'Electro House Drums',
    genre: 'Scene',
    kind: 'drums',
    bpm: 130,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // blog-era electro: fat clipped kick, snare + clap stack, 8th hats, a 9-bit crushed bus
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 190, f1: 50, decay: 0.22, drive: 3, click: 0.5, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => {
        snare(c, t, 4800 + i, { tone: 190, gain: 0.6, decay: 0.12, bright: 2200 });
        clap(c, t, 4840 + i, 0.55);
      });
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 4880 + i, { decay: i % 2 ? 0.05 : 0.02, gain: 0.22 }));
      pattern('..........x.....', st, 4, (t, _a, i) => snare(c, t, 4940 + i, { tone: 260, gain: 0.25, decay: 0.05 }));
      for (let i = 0; i < c.length; i++) {
        c.L[i] = crush(c.L[i], 9);
        c.R[i] = crush(c.R[i], 9);
      }
    },
  },
  {
    id: 'scene-crunkcore-lead',
    key: 'C#m',
    name: 'Crunkcore Trance Lead',
    genre: 'Scene',
    kind: 'synth',
    bpm: 140,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // C#m – C#m – A – B, a cheesy trancey saw lead in 8ths, MySpace 2008
      const mel = [73, 76, 80, 76, 73, 76, 80, 85, 80, 76, 73, 76, 80, 85, 80, 73, 69, 73, 76, 73, 69, 73, 76, 81, 71, 75, 78, 75, 71, 75, 78, 83];
      const notes = mel.map((n, i) => ({ t: i * 2 * st, dur: st * 1.6, note: n, vel: i % 2 ? 0.8 : 1 }));
      wetPart(c, (p) => synth(p, notes, { wave: 'supersaw', voices: 5, detune: 22, cutoff: 3200, envMod: 2000, envDecay: 0.08, gain: 0.45, width: 0.8 }), (p) => reverb(p, { size: 0.6, mix: 0.2 }));
      synth(c, [37, 37, 33, 35].map((n, b) => ({ t: b * 16 * st, dur: 15 * st, note: n })), { wave: 'saw', cutoff: 350, gain: 0.45 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 190, f1: 50, decay: 0.2, drive: 2.6, gain: 0.85 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 5000 + i, 0.6));
    },
  },
  {
    id: 'breakcore-ragga-break',
    name: 'Ragga Jungle Break',
    genre: 'Breakcore',
    kind: 'drums',
    bpm: 170,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // two bars of a chopped think-style break, then a stuttered, rolling variation
      pattern('x.........x.....x.x.......x.....x.x.....x.x..x..xx..x...x.....x.', st, 4, (t) => kick(c, t, { f0: 160, f1: 50, decay: 0.12, drive: 2.4, gain: 0.95 }));
      pattern('....o..x.x..o..x....o..x.x..o.x.....o..x.xxxo.x.....o.xxx.xooxxx', st, 4, (t, a, i) => snare(c, t, 5100 + i, { gain: a ? 0.85 : 0.4, tone: 230, decay: 0.07 }));
      pattern('x.x.x.x.x.x.x.x.', st, 4, (t, _a, i) => hat(c, t, 5200 + i, { decay: 0.025, gain: 0.2 }));
      cymbal(c, 0, 5299, 0.7, 0.2);
      for (let i = 0; i < c.length; i++) {
        c.L[i] = softClip(c.L[i], 1.7);
        c.R[i] = softClip(c.R[i], 1.7);
      }
    },
  },
  {
    id: 'breakcore-chip-lead',
    key: 'Am',
    name: 'Chiptune Shred',
    genre: 'Breakcore',
    kind: 'synth',
    bpm: 180,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // Am – F – C – G 8-bit arpeggios (crushed pulse) over a straight breakcore kick/snare
      const chords = [[69, 72, 76], [65, 69, 72], [72, 76, 79], [67, 71, 74]];
      const notes: SynthNote[] = [];
      for (let i = 0; i < 64; i++) notes.push({ t: i * st, dur: st * 0.9, note: chords[i >> 4][i % 3] + (i % 6 >= 3 ? 12 : 0), vel: i % 4 ? 0.7 : 1 });
      synth(c, notes, { wave: 'square', cutoff: 5000, gain: 0.35, bits: 5, release: 0.01, width: 0.4 });
      synth(c, chords.map((ch, b) => ({ t: b * 16 * st, dur: 15 * st, note: ch[0] - 24 })), { wave: 'tri', cutoff: 2000, gain: 0.5, bits: 6 });
      pattern('x.....x...x.....', st, 4, (t) => kick(c, t, { f0: 170, f1: 50, decay: 0.1, drive: 2.5, gain: 0.85 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => snare(c, t, 5300 + i, { tone: 240, gain: 0.7, decay: 0.08 }));
    },
  },
  {
    id: 'hyperpop-digicore-drums',
    name: 'Digicore Drums',
    genre: 'Hyperpop',
    kind: 'drums',
    bpm: 150,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // trap pocket: syncopated kick, snare + clap on 2 and 4, hats that roll into triplets and 32nds
      pattern('x.....x...x.....x.....x.x.......', st, 4, (t) => kick(c, t, { f0: 190, f1: 52, decay: 0.16, drive: 2.4, gain: 0.95 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => {
        snare(c, t, 5400 + i, { tone: 220, gain: 0.5, decay: 0.09, bright: 3500 });
        clap(c, t, 5440 + i, 0.5);
      });
      const bar = 16 * st;
      for (let b = 0; b < 4; b++) {
        for (let k = 0; k < 12; k++) hat(c, b * bar + k * 2 * st, 5480 + b * 40 + k, { decay: 0.015, gain: k % 2 ? 0.12 : 0.18 });
        // beat 4: a triplet roll (bars 1, 3) or a 32nd roll (bars 2, 4)
        const n = b % 2 ? 8 : 6;
        for (let k = 0; k < n; k++) hat(c, b * bar + 12 * st + (k * 4 * st) / n, 5500 + b * 40 + k, { decay: 0.01, gain: 0.1 + 0.02 * k, pan: k % 2 ? 0.4 : -0.4 });
      }
    },
  },
  {
    id: 'hyperpop-nightcore-lead',
    key: 'E',
    name: 'Nightcore Supersaw',
    genre: 'Hyperpop',
    kind: 'synth',
    bpm: 165,
    bars: 4,
    steadyBeat: true,
    render(c, bpm) {
      const st = s16(bpm);
      // E – B – C#m – A, sped-up euphoric plucks with a sparkle octave on top
      const chords = [[64, 68, 71, 76], [59, 63, 66, 71], [61, 64, 68, 73], [57, 61, 64, 69]];
      const notes: SynthNote[] = [];
      pattern('x.xx.x.xx.x.x.xx', st, 4, (t, _a, i) => notes.push({ t, dur: st * 0.7, note: chords[i >> 4][(i >> 1) % 4] + 12, vel: i % 4 ? 0.75 : 1 }));
      wetPart(
        c,
        (p) => {
          synth(p, notes, { wave: 'supersaw', voices: 5, detune: 20, cutoff: 2500, envMod: 5000, envDecay: 0.06, gain: 0.45, width: 1 });
          synth(p, notes.map((n) => ({ ...n, note: n.note + 12, vel: (n.vel ?? 1) * 0.5 })), { wave: 'square', cutoff: 7000, gain: 0.18, release: 0.03 });
        },
        (p) => reverb(p, { size: 0.6, mix: 0.22 }),
      );
      synth(c, chords.map((ch, b) => ({ t: b * 16 * st, dur: 15 * st, note: ch[0] - 24 })), { wave: 'sine', cutoff: 500, gain: 0.5, drive: 2 });
      pattern('x...x...x...x...', st, 4, (t) => kick(c, t, { f0: 180, f1: 52, decay: 0.14, drive: 2, gain: 0.85 }));
      pattern('....x.......x...', st, 4, (t, _a, i) => clap(c, t, 5600 + i, 0.55));
    },
  },
  // ---------------------------------------------------------------- DJ one-shots (horn, risers, impacts, turntable moves)
  ...(
    [
      ['fx-air-horn', 'Air Horn', 2.2, (c: Canvas) => {
        // classic 3-blast (short, short, long): buzzy detuned horns a fifth apart, scooping up into pitch, honky formant
        const horn = new Canvas(c.sr, c.length, false);
        for (const [t, d] of [[0, 0.13], [0.22, 0.13], [0.44, 1.0]]) {
          const notes = [70, 77].map((n, k) => ({ t, dur: d, note: n, slide: n - 2.5, vel: k ? 0.55 : 1 }));
          synth(horn, notes, { wave: 'supersaw', voices: 3, detune: 14, cutoff: 4200, res: 0.7, gain: 0.5, drive: 2.8, glide: 0.025, attack: 0.012, release: 0.03, vibrato: 0.08, width: 0.5 }, 7);
        }
        for (const x of [horn.L, horn.R]) {
          biquad(x, peakingCoeffs(c.sr, 1700, 1.4, 7));
          biquad(x, peakingCoeffs(c.sr, 350, 1, -4));
        }
        reverb(horn, { size: 0.55, mix: 0.18 });
        mixIn(c, horn);
      }],
      // shortcut: fixed 7.5 / 15 s (4 / 8 bars at 128 only), make them tempo-synced builds when one-shots can follow the deck
      ['fx-riser', 'Riser (4 bars @ 128)', 7.5, (c: Canvas) => riser(c, 7.45, 21)],
      ['fx-uplifter', 'Riser (8 bars @ 128)', 15, (c: Canvas) => riser(c, 14.95, 61)],
      ['fx-downlifter', 'Downlifter', 3.5, (c: Canvas) => {
        const n = Math.round(3.2 * c.sr);
        const rnd = noise(31);
        const f = new SVF(c.sr);
        const ph = [0, 0.33, 0.66];
        for (let i = 0; i < n; i++) {
          const p = i / n;
          const amp = Math.pow(1 - p, 1.6);
          f.set(9000 * Math.pow(180 / 9000, Math.sqrt(p)), 1.4);
          const [, band] = f.process(rnd());
          // falling detuned saw, two octaves down
          const hz = midiToHz(79 - 30 * Math.sqrt(p));
          let tone = 0;
          for (let k = 0; k < 3; k++) {
            const dt = (hz * (1 + (k - 1) * 0.006)) / c.sr;
            ph[k] += dt;
            tone += sawBL(ph[k], dt) / 3;
          }
          const v = (band * 0.7 + tone * 0.25) * amp * Math.min(1, i / (0.004 * c.sr));
          c.add(i, v, v * 0.92);
        }
        reverb(c, { size: 0.85, mix: 0.3 });
      }],
      ['fx-impact', 'Impact', 4, (c: Canvas) => {
        // boom (sub kick) + noise thump + crash, all into a big hall; the sub stays dry so it hits hard
        kick(c, 0, { f0: 120, f1: 32, sweep: 0.09, decay: 0.9, drive: 2.4, click: 0.5, gain: 1 });
        const top = new Canvas(c.sr, c.length, false);
        const rnd = noise(41);
        const f = new SVF(c.sr);
        f.set(900, 0.8);
        for (let i = 0; i < 0.5 * c.sr; i++) {
          const v = f.process(rnd())[0] * Math.exp(-i / (0.09 * c.sr)) * 1.2;
          top.add(i, v, v);
        }
        cymbal(top, 0, 43, 1.3, 0.45);
        reverb(top, { size: 0.9, damp: 0.25, mix: 0.6 });
        mixIn(c, top);
      }],
      ['fx-sub-drop', 'Sub Drop', 3, (c: Canvas) => {
        // 70 → 28 Hz sine with a little 2nd/3rd harmonic so it still reads on small speakers
        const n = Math.round(2.9 * c.sr);
        let ph = 0;
        for (let i = 0; i < n; i++) {
          const s = i / c.sr;
          ph += (28 + 42 * Math.exp(-s / 0.7)) / c.sr;
          const v = softClip(Math.sin(TAU * ph) * 1.6, 1.4) * Math.exp(-s / 1.1) * Math.min(1, s / 0.003);
          c.add(i, v);
        }
      }],
      ['fx-reverse-cymbal', 'Reverse Cymbal', 3, (c: Canvas) => {
        // crash plus its room, flipped: swells into the downbeat at the end
        const tmp = new Canvas(c.sr, c.length, false);
        cymbal(tmp, 0.004, 51, 0.8, 0.6);
        reverb(tmp, { size: 0.8, mix: 0.45 });
        for (let i = 0; i < c.length; i++) c.add(i, tmp.L[c.length - 1 - i], tmp.R[c.length - 1 - i]);
      }],
      ['fx-tape-stop', 'Tape Stop', 1.6, (c: Canvas) => {
        // a bar of music whose playhead slows from full speed to a halt
        const src = turntablePhrase(c.sr);
        const run = 0.2 * c.sr;
        const stop = 1.1 * c.sr;
        const rate = (i: number) => (i < run ? 1 : Math.pow(Math.max(0, 1 - (i - run) / stop), 1.7));
        turntable(c, src, rate, 0);
      }],
      ['fx-rewind', 'Rewind', 1.6, (c: Canvas) => {
        // the DJ drags the record back by hand: backwards at a wobbling 1.5–3.5x, then lets go
        const src = turntablePhrase(c.sr);
        const run = 0.25 * c.sr;
        const back = 1.1 * c.sr;
        const rate = (i: number) => {
          if (i < run) return 1;
          const p = (i - run) / back;
          return p >= 1 ? 0 : -(2.5 + Math.sin(TAU * 3.5 * p)) * Math.min(1, p * 12) * (1 - p * p);
        };
        turntable(c, src, rate, 2 * c.sr, 1);
      }],
      ['fx-backspin', 'Backspin', 2, (c: Canvas) => {
        // the platter is flung backwards (about 3.5x) and spins down to a stop
        const src = turntablePhrase(c.sr);
        const run = 0.3 * c.sr;
        const rate = (i: number) => (i < run ? 1 : -3.5 * Math.min(1, (i - run) / (0.03 * c.sr)) * Math.exp(-(i - run) / (0.42 * c.sr)));
        turntable(c, src, rate, 2 * c.sr, 1);
      }],
    ] as [string, string, number, (c: Canvas) => void][]
  ).map(
    ([id, name, seconds, render]): LoopDef => ({ id, name, genre: 'FX', kind: 'sfx', bpm: 0, bars: 0, seconds, steadyBeat: false, render }),
  ),
  // ---------------------------------------------------------------- more FX one-shots (set 3)
  ...(
    [
      ['fx-808-slide', '808 Slide Down', 2, (c: Canvas) => synth(c, [{ t: 0, dur: 1.6, note: 31, slide: 43 }], { wave: 'sine', cutoff: 2000, gain: 0.9, drive: 3, glide: 0.4 })],
      ['fx-whoosh', 'Whoosh', 1.5, (c: Canvas) => {
        sweep(c, 0, 0.7, 71, { from: 400, to: 6000, gainFrom: 0.05, gainTo: 0.9, res: 1.5 });
        sweep(c, 0.7, 0.7, 72, { from: 6000, to: 300, gainFrom: 0.9, gainTo: 0.0, res: 1.5 });
      }],
      ['fx-crash', 'Crash', 3, (c: Canvas) => cymbal(c, 0, 81, 1.6, 0.8)],
      ['fx-snare-roll', 'Snare Roll Build', 2, (c: Canvas) => {
        // accelerating roll: gaps shrink from 1/8 to 1/32 at 128 BPM
        let t = 0;
        for (let i = 0; t < 1.9; i++) {
          snare(c, t, 90 + i, { gain: 0.3 + 0.7 * (t / 1.9), tone: 190 + t * 60 });
          t += 0.234 * Math.pow(0.25, t / 1.9);
        }
      }],
      ['fx-scratch', 'Scratch', 1, (c: Canvas) => {
        // back-and-forth "baby scratch": a band-passed noise / tone burst that sweeps up and down
        const rnd = noise(101);
        let ph = 0;
        for (let i = 0; i < 0.9 * c.sr; i++) {
          const s = i / c.sr;
          const rate = Math.sin(TAU * 3.3 * s);
          ph += (300 + 900 * Math.abs(rate)) / c.sr;
          const v = (Math.sin(TAU * ph) * 0.6 + rnd() * 0.25) * Math.abs(rate);
          c.add(i, v * 0.7);
        }
      }],
      ['fx-bell', 'Bell Hit', 3, (c: Canvas) => {
        // inharmonic partials of a struck bell
        for (const [ratio, amp, dec] of [[1, 0.6, 1.4], [2.76, 0.3, 0.9], [5.4, 0.2, 0.5], [8.93, 0.1, 0.3]]) {
          for (let i = 0; i < 2.9 * c.sr; i++) {
            const s = i / c.sr;
            c.add(i, Math.sin(TAU * 523 * ratio * s) * amp * Math.exp(-s / dec));
          }
        }
      }],
      ['fx-reverse-snare', 'Reverse Snare', 1, (c: Canvas) => {
        const tmp = new Canvas(c.sr, c.length, false);
        snare(tmp, 0, 111, { gain: 1, decay: 0.5 });
        for (let i = 0; i < c.length; i++) c.add(i, tmp.L[c.length - 1 - i], tmp.R[c.length - 1 - i]);
      }],
      ['fx-stutter', 'Stutter Zap', 1, (c: Canvas) => {
        for (let k = 0; k < 8; k++) {
          const t = k * 0.11;
          for (let i = 0; i < 0.05 * c.sr; i++) {
            const s = i / c.sr;
            const dt = (1200 - k * 100) / c.sr;
            c.add(Math.round(t * c.sr) + i, squareBL(i * dt, dt) * 0.4 * (1 - s / 0.05));
          }
        }
      }],
    ] as [string, string, number, (c: Canvas) => void][]
  ).map(
    ([id, name, seconds, render]): LoopDef => ({ id, name, genre: 'FX', kind: 'sfx', bpm: 0, bars: 0, seconds, steadyBeat: false, render }),
  ),
];

export function loopLengthSeconds(def: LoopDef): number {
  return def.bpm > 0 ? (def.bars * 4 * 60) / def.bpm : (def.seconds ?? 2);
}

/** Loop loudness target (RMS dBFS) so every genre sits at the same level in the mix; matches the Aero loops. */
export const LOOP_RMS_DB = -12.5;
/** One-shot loudness target (gated 400 ms block loudness, the deck auto-gain's measure) so FX pads land evenly over a loop. */
export const SFX_LOUDNESS_DB = -14;
const CEILING = 0.89;

/**
 * Shared master path: DC block, gentle mud / presence cuts, soft saturation, RMS level match (loops) or
 * loudness match (one-shots), soft limiter, true-peak trim. Wrapping loops run each filter twice so its
 * state carries across the seam and the loop stays click-free.
 */
export function masterBus(c: Canvas, def: Pick<LoopDef, 'bpm' | 'kind'>): void {
  c.normalize(0.9); // saturate the same amount whatever the recipe's raw level
  const loop = def.bpm > 0;
  const passes = loop ? 2 : 1;
  const hp = highpassCoeffs(c.sr, 22);
  const mud = peakingCoeffs(c.sr, 300, 0.8, def.kind === 'drums' ? -1 : -2);
  const presence = peakingCoeffs(c.sr, 3300, 0.9, def.kind === 'drums' || def.kind === 'sfx' ? -0.7 : -1.5);
  for (const x of [c.L, c.R]) {
    biquad(x, hp, passes);
    if (def.kind !== 'sfx') biquad(x, mud, passes);
    biquad(x, presence, passes);
    let sum = 0;
    for (let i = 0; i < x.length; i++) {
      x[i] = Math.tanh(x[i] * 1.15) / 1.15; // gentle glue saturation
      sum += x[i];
    }
    const mean = sum / x.length; // saturation of asymmetric waves re-introduces a little DC
    for (let i = 0; i < x.length; i++) x[i] -= mean;
  }
  const n = c.length;
  let e = 0;
  let m = 0;
  for (let i = 0; i < n; i++) {
    e += c.L[i] * c.L[i] + c.R[i] * c.R[i];
    m = Math.max(m, Math.abs(c.L[i]), Math.abs(c.R[i]));
  }
  if (m < 1e-9) return;
  // RMS (loops) or gated loudness (one-shots) target, but never boost more than the soft limiter can hold (about +5 dB over the ceiling)
  const rms = Math.sqrt(e / (2 * n)) || 1e-9;
  const lu = loop ? null : loudnessDb([c.L, c.R], c.sr); // null when shorter than one 400 ms block: peak normalise
  const level = loop ? rms : lu === null ? 0 : Math.pow(10, lu / 20);
  const target = Math.pow(10, (loop ? LOOP_RMS_DB : SFX_LOUDNESS_DB) / 20);
  const k = level > 0 ? Math.min(target / level, (CEILING * 1.6) / m) : CEILING / m;
  const knee = CEILING * 0.8;
  const lim = (v: number): number => {
    v *= k;
    const a = Math.abs(v);
    return a <= knee ? v : Math.sign(v) * (knee + (CEILING - knee) * Math.tanh((a - knee) / (CEILING - knee)));
  };
  for (let i = 0; i < n; i++) {
    c.L[i] = lim(c.L[i]);
    c.R[i] = lim(c.R[i]);
  }
  const tp = truePeak([c.L, c.R]);
  if (tp > 0.95) {
    const g = 0.95 / tp;
    for (let i = 0; i < n; i++) {
      c.L[i] *= g;
      c.R[i] *= g;
    }
  }
  if (!loop) {
    // one-shots start and end silent: 1 ms in, 6 ms out
    const fi = Math.round(c.sr * 0.001);
    const fo = Math.round(c.sr * 0.006);
    for (let i = 0; i < fi; i++) {
      c.L[i] *= i / fi;
      c.R[i] *= i / fi;
    }
    for (let i = 0; i < fo; i++) {
      c.L[n - 1 - i] *= i / fo;
      c.R[n - 1 - i] *= i / fo;
    }
  }
}

/**
 * Bundled one-shot recordings keep their encoded level; this only pulls the wildly loud ones (more than
 * 6 dB over SFX_LOUDNESS_DB: Power Up, Foghorn) down to the target after decoding. Cut-only, so it never clips.
 */
export function bundledSfxGain(channels: Float32Array[], sampleRate: number): number {
  const lu = loudnessDb(channels, sampleRate);
  return lu === null || lu <= SFX_LOUDNESS_DB + 6 ? 1 : Math.pow(10, (SFX_LOUDNESS_DB - lu) / 20);
}

/** Render a synthesised loop to stereo channels. Beat loops wrap their tails so they repeat seamlessly. */
export function renderLoop(def: LoopDef, sampleRate: number): Float32Array[] {
  if (!def.render) throw new Error(`${def.id} is a bundled file, not a synthesised loop`);
  const len = Math.round(loopLengthSeconds(def) * sampleRate);
  const c = new Canvas(sampleRate, len, def.bpm > 0);
  def.render(c, def.bpm);
  masterBus(c, def);
  return [c.L, c.R];
}

export function findLoop(id: string): LoopDef | undefined {
  return LOOPS.find((l) => l.id === id);
}

/** "Big Kick 128bpm.wav" / "loop_174_BPM" → 128 / 174 (common in loop pack file names). */
export function bpmFromName(name: string): number {
  const m = name.match(/(?:^|[^\d])(\d{2,3}(?:\.\d+)?)\s*-?_?bpm/i) ?? name.match(/bpm\s*-?_?(\d{2,3}(?:\.\d+)?)/i);
  if (!m) return 0;
  const v = parseFloat(m[1]);
  return v >= 50 && v <= 250 ? v : 0;
}

/**
 * Loop packs usually put the tempo in the file name ("Kick 128bpm.wav"). When the detected
 * tempo is the same tempo in another octave (64 / 256), use the octave the name says.
 */
export function withNameHint(detected: number, fileName: string): number {
  const hint = bpmFromName(fileName);
  if (!(hint > 0) || !(detected > 0)) return detected;
  const octave = Math.pow(2, Math.round(Math.log2(hint / detected)));
  const adjusted = detected * octave;
  return Math.abs(adjusted - hint) <= 1 ? Math.round(adjusted * 100) / 100 : detected;
}
