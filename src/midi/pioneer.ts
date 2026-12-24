/**
 * Presets for Pioneer DJ / AlphaTheta controllers, built from each board's official
 * "List of MIDI messages" (AlphaTheta, downloads.support.alphatheta.com). Every number in a spec
 * comes from that board's own list; the family looks alike but differs in details (SHIFT notes,
 * jog CCs, pad channels), so nothing is inherited between boards.
 *
 * The lists give MIDI numbers and the UI name only; what a button does is EndoDJ's choice, made
 * the way the DDJ-FLX2 preset already does it (SHIFT+CUE = back to start, SHIFT+pad in hot-cue
 * mode = clear, SHIFT+pad in sampler mode = stop). Controls with no clear EndoDJ counterpart are
 * left unbound (assign them with Learn): fader-start notes, FX sections, pad-mode buttons,
 * SHIFT+jog side, deck 3/4 layers, level/headphone knobs, LEDs.
 *
 * Channels are 0-based (0 = MIDI channel 1). All 14-bit knobs in these lists pair CC n with n + 32.
 * None of these presets has been checked on real hardware.
 */
import type { MidiBinding } from './mapping';

type DeckNote =
  | 'play' | 'cue' | 'start' | 'sync' | 'shift' | 'pfl'
  | 'loopIn' | 'loopOut' | 'reloop' | 'loopHalve' | 'loopDouble'
  | 'keyLock' | 'keySync' | 'keyReset';
type DeckKnob = 'tempo' | 'volume' | 'trim' | 'eqHigh' | 'eqMid' | 'eqLow';
type Jog = 'jogScratch' | 'jogBend' | 'jogSeek';
type PadMode = 'hotcue' | 'padfx' | 'beatjump' | 'beatloop' | 'sampler' | 'savedloop';

export interface PioneerSpec {
  /** deck 1 / deck 2 channel (everything but the pads) */
  deck: [number, number];
  /** browser / global section channel */
  global: number;
  /** pad channels per deck, and with SHIFT held (same as `pad` when SHIFT only moves the note) */
  pad?: [number, number];
  padShift?: [number, number];
  /** notes on the deck channel */
  notes: Partial<Record<DeckNote, number>>;
  /** jog touch notes (plain and with SHIFT) */
  jogTouch: number[];
  /** relative CCs centred on 64 ("increases from 0x41, decreases from 0x3F") */
  jogs: Partial<Record<Jog, number[]>>;
  /** 14-bit MSB on the deck channel */
  knobs: Partial<Record<DeckKnob, number>>;
  /** filter / CFX MSB for deck 1 and deck 2 on the global channel */
  filter?: [number, number];
  /** crossfader MSB on the global channel (min = left in every list, so no invert) */
  crossfader?: number;
  /** browse encoder CC on the global channel (two's complement: 0x01.. clockwise, 0x7F.. counter) */
  browse?: number;
  browsePush?: number;
  /** LOAD deck 1 / deck 2 notes on the global channel */
  load?: [number, number];
  /** first note of pads 1-8 (consecutive) per pad mode */
  pads?: Partial<Record<PadMode, number>>;
  /** first note of pads 1-8 with SHIFT held, on `padShift` */
  shiftPads?: Partial<Record<'hotcueClear' | 'samplerStop', number>>;
}

export function pioneerBindings(s: PioneerSpec): MidiBinding[] {
  const out: MidiBinding[] = [];
  for (const d of [0, 1] as const) {
    const n = d + 1;
    const ch = s.deck[d];
    const note = (channel: number, number: number, c: string) => out.push({ type: 'note', channel, number, control: `deck${n}.${c}`, kind: 'button' });
    for (const [c, num] of Object.entries(s.notes)) note(ch, num, c);
    for (const num of s.jogTouch) note(ch, num, 'jogTouch');
    for (const [c, nums] of Object.entries(s.jogs)) for (const num of nums) out.push({ type: 'cc', channel: ch, number: num, control: `deck${n}.${c}`, kind: 'jog' });
    for (const [c, num] of Object.entries(s.knobs)) out.push({ type: 'cc', channel: ch, number: num, lsb: num + 32, control: `deck${n}.${c}`, kind: 'knob' });
    if (s.filter) out.push({ type: 'cc', channel: s.global, number: s.filter[d], lsb: s.filter[d] + 32, control: `deck${n}.filter`, kind: 'knob' });
    if (s.load) note(s.global, s.load[d], 'load');
    for (let i = 0; i < 8; i++) {
      if (s.pad) for (const [c, base] of Object.entries(s.pads ?? {})) note(s.pad[d], base + i, `${c}${i + 1}`);
      const sp = s.padShift ?? s.pad;
      if (sp) for (const [c, base] of Object.entries(s.shiftPads ?? {})) note(sp[d], base + i, `${c}${i + 1}`);
    }
  }
  if (s.crossfader !== undefined) out.push({ type: 'cc', channel: s.global, number: s.crossfader, lsb: s.crossfader + 32, control: 'mixer.crossfader', kind: 'knob' });
  if (s.browse !== undefined) out.push({ type: 'cc', channel: s.global, number: s.browse, control: 'browser.scroll', kind: 'encoder' });
  if (s.browsePush !== undefined) out.push({ type: 'note', channel: s.global, number: s.browsePush, control: 'browser.push', kind: 'button' });
  return out;
}

const LIST = 'https://downloads.support.alphatheta.com/software_info/dj-controllers';

/** DDJ-FLX4 — "DDJ-FLX4 List of MIDI messages" Ver 1.0 (DDJ-FLX4_MIDI_message_List_E1.pdf) */
export const DDJ_FLX4 = {
  source: `AlphaTheta "DDJ-FLX4 List of MIDI messages" Ver 1.0, ${LIST}/DDJ-FLX4/DDJ-FLX4_MIDI_message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: { play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54, loopIn: 0x10, loopOut: 0x11 },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // CFX
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, padfx: 0x10, beatjump: 0x20, sampler: 0x30, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    '4 BEAT/EXIT, CUE/LOOP CALL ◁/▷, SHIFT+PLAY, BEAT SYNC long press / SHIFT, pad mode buttons, KEYBOARD / PAD FX 2 / KEY SHIFT pad modes, Beat FX section, SMART CFX, SMART FADER, MASTER CUE, master / mic / headphone knobs, fader-start notes',
};

/** DDJ-400 — "DDJ-400 List of MIDI messages version 1.00" (DDJ-400_MIDI_Message_List_E1.pdf) */
export const DDJ_400 = {
  source: `AlphaTheta "DDJ-400 List of MIDI messages version 1.00", ${LIST}/DDJ-400/DDJ-400_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: { play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54, loopIn: 0x10, loopOut: 0x11, reloop: 0x4d },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18],
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, padfx: 0x10, beatjump: 0x20, sampler: 0x30, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'LOOP IN long press (4 beat), CUE/LOOP CALL ◀/▶, SHIFT+PLAY, BEAT SYNC long press / SHIFT, pad mode buttons, KEYBOARD / PAD FX 2 / KEY SHIFT pad modes, Beat FX section, MASTER CUE, master / headphone knobs, fader-start notes',
};

/** DDJ-200 — "DDJ-200 List of MIDI messages" (DDJ-200_MIDI_Message_List_E2.pdf); no trim, loops, browse or LOAD on the unit */
export const DDJ_200 = {
  source: `AlphaTheta "DDJ-200 List of MIDI messages" (E2), ${LIST}/DDJ-200/DDJ-200_MIDI_Message_List_E2.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: { play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54 },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // COLOR FX Parameter
    crossfader: 0x1f,
    // the pads have no modes on this unit: one set of 8 notes, mapped to hot cues
    pads: { hotcue: 0x00 },
    shiftPads: { hotcueClear: 0x00 },
  } satisfies PioneerSpec,
  skipped: 'SHIFT+PLAY, BEAT SYNC long press / SHIFT, TRANSITION FX, MASTER CUE, fader-start notes',
};

/** DDJ-REV1 — "DDJ-REV1 List of MIDI messages" (DDJ-REV1_MIDI_Message_List_E1.pdf) */
export const DDJ_REV1 = {
  source: `AlphaTheta "DDJ-REV1 List of MIDI messages", ${LIST}/DDJ-REV1/DDJ-REV1_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: { play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, pfl: 0x54, loopHalve: 0x12, loopDouble: 0x13 },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x1f] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18],
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    load: [0x46, 0x47],
    // AUTO LOOP pad mode = loop of the pad's length (EndoDJ beat loop pads)
    pads: { hotcue: 0x00, beatloop: 0x10, sampler: 0x30, beatjump: 0x40 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'SHIFT (one global button, 96 3F: SHIFT already changes the notes), AUTO LOOP button, SHIFT+1/2X / 2X, SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), DECK 3/4 select and decks 3-4, FX 1/FX 2 sections, TRACKING SCRATCH / ROLL / TRANS / SCRATCH BANK pad modes, pad mode buttons, MASTER CUE, master / headphone knobs, fader-start notes',
};

/** DDJ-SB3 — "DDJ-SB3 List of MIDI messages" (DDJ-SB3_MIDI_Message_List_E1.pdf) */
export const DDJ_SB3 = {
  source: `AlphaTheta "DDJ-SB3 List of MIDI messages", ${LIST}/DDJ-SB3/DDJ-SB3_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    // one pad channel per deck; SHIFT adds 8 to the pad's note
    pad: [7, 8],
    notes: { play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54, loopHalve: 0x12, loopDouble: 0x13, keyLock: 0x1a },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x1f] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18],
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, sampler: 0x30, beatjump: 0x40 },
    shiftPads: { hotcueClear: 0x08, samplerStop: 0x38 },
  } satisfies PioneerSpec,
  skipped:
    'VINYL, DECK (3/4 select) and decks 3-4, AUTO LOOP, SHIFT+LOOP 1/2X / 2X, SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), FX sections, FADE MIX / PAD SCRATCH / ROLL / SLICER / TRANS pad modes, pad mode buttons, MASTER CUE, master / headphone knobs, fader-start notes',
};

/** DDJ-GRV6 — "DDJ-GRV6 List of MIDI messages" (DDJ-GRV6_MIDI_Message_List_E1.pdf) */
export const DDJ_GRV6 = {
  source: `AlphaTheta "DDJ-GRV6 List of MIDI messages", ${LIST}/DDJ-GRV6/DDJ-GRV6_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: {
      play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54,
      loopIn: 0x10, loopOut: 0x11, reloop: 0x4d, keyLock: 0x1a, keySync: 0x65, // MASTER TEMPO, KEY SYNC
    },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // SOUND COLOR FX
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, beatjump: 0x20, sampler: 0x30, padfx: 0x50, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'GROOVE section (DRUM SWAP / CAPTURE / DRUM ROLL / DRUM RELEASE, GAIN), SMART ROTARY SELECTOR tilt, DISCOVER / BACK / VIEW / PREVIEW, SLIP, QUANTIZE, MEMORY, CUE/LOOP CALL, IN long press (4 beat), DECK 1-4 select and decks 3-4, SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), Stems / Keyboard / Key Shift pad modes, pad mode buttons, SOUND COLOR FX buttons, Beat FX section, MASTER CUE, master / booth / headphone / mic knobs, fader-start notes',
};

/** DDJ-800 — "DDJ-800 List of MIDI messages" (DDJ-800_MIDI_Message_List_E1.pdf) */
export const DDJ_800 = {
  source: `AlphaTheta "DDJ-800 List of MIDI messages", ${LIST}/DDJ-800/DDJ-800_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: {
      play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54,
      loopIn: 0x10, loopOut: 0x11, reloop: 0x4d, keyLock: 0x1a, keySync: 0x65,
    },
    jogTouch: [0x36, 0x67],
    // CC 0x29 = jog with SEARCH held; CC 0x1F = jog with SHIFT (unbound)
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // COLOR FX, decks 1 / 2 selected
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, padfx: 0x10, beatjump: 0x20, sampler: 0x30, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'SHIFT+jog platter (CC 0x1F), SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), TEMPO RANGE, LOOP IN long press, QUANTIZE, SLIP, SLIP REVERSE, SEARCH buttons, MEMORY, DELETE, CUE/LOOP CALL, BACK / VIEW, decks 3-4 (COLOR FX and LOAD with deck 3/4 selected), hot cue page 2, KEYBOARD / PAD FX 2 / KEY SHIFT pad modes, COLOR FX buttons, Beat FX section, input selectors, MASTER CUE, master / booth / headphone / mic / sampler knobs, fader-start notes',
};

/** DDJ-1000 — "DDJ-1000 List of MIDI messages" (DDJ-1000_MIDI_Message_List_E1.pdf) */
export const DDJ_1000 = {
  source: `AlphaTheta "DDJ-1000 List of MIDI messages", ${LIST}/DDJ-1000/DDJ-1000_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: {
      play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54,
      loopIn: 0x10, loopOut: 0x11, keyLock: 0x1a, keySync: 0x65, keyReset: 0x64,
    },
    jogTouch: [0x36, 0x67],
    // CC 0x29 = jog with SEARCH held; CC 0x1F = jog with SHIFT (unbound)
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // COLOR FX Parameter CH1 / CH2
    crossfader: 0x1f,
    browse: 0x40,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, padfx: 0x10, beatjump: 0x20, sampler: 0x30, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'browse press (not listed apart from LOAD), SHIFT+jog platter (CC 0x1F), SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), 4 BEAT LOOP/EXIT, SHIFT+LOOP OUT, QUANTIZE, SLIP, SLIP REVERSE, SEARCH buttons, MEMORY, CUE/LOOP CALL, BACK / VIEW, DECK SELECT and decks 3-4, hot cue page 2, KEYBOARD / PAD FX 2 / KEY SHIFT pad modes, COLOR FX selectors, Beat FX section, CRF ASSIGN, input selectors, MASTER CUE, master / booth / headphone / mic / sampler knobs, fader-start notes',
};

/** DDJ-FLX10 — "DDJ-FLX10 List of MIDI messages" (DDJ-FLX10_MIDI_Message_List_E1.pdf) */
export const DDJ_FLX10 = {
  source: `AlphaTheta "DDJ-FLX10 List of MIDI messages", ${LIST}/DDJ-FLX10/DDJ-FLX10_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: {
      play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54,
      loopIn: 0x10, loopOut: 0x11, keySync: 0x65, // LOOP IN・1/2X, LOOP OUT・2X, KEY SYNC press
    },
    jogTouch: [0x36, 0x67],
    // CC 0x29 = jog with +4 BEAT JUMP (unbound)
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x1f] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // COLOR (CH 1) / (CH 2)
    crossfader: 0x1f,
    browse: 0x40,
    pads: { hotcue: 0x00, padfx: 0x10, beatjump: 0x20, sampler: 0x30, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'BROWSE press (sends a per-deck note, 0x46-0x49, not mapped to LOAD), jog with +4 BEAT JUMP (CC 0x29), SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), BEAT SYNC long press / SHIFT, TEMPO RESET, KEY SYNC long press / SHIFT, ACTIVE PART (stems), MIX POINT, 4 BEAT/EXIT, 4 BEAT JUMP, CUE/LOOP CALL, SLIP, SLIP REVERSE, QUANTIZE, BACK / VIEW, DECK select and decks 3-4, KEYBOARD / PAD FX 2 / KEY SHIFT pad modes, SOUND COLOR FX buttons, Beat FX section, CROSSFADER ASSIGN, input selectors, MASTER CUE, master / booth / headphone / mic / sampler knobs, fader-start notes',
};

/** DDJ-FLX6 — "DDJ-FLX6 List of MIDI messages" (DDJ-FLX6_MIDI_message_List_E1.pdf) */
export const DDJ_FLX6 = {
  source: `AlphaTheta "DDJ-FLX6 List of MIDI messages", ${LIST}/DDJ-FLX6/DDJ-FLX6_MIDI_message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    pad: [7, 9],
    padShift: [8, 10],
    notes: { play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x58, shift: 0x3f, pfl: 0x54, loopIn: 0x10, loopOut: 0x11, reloop: 0x4d },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x29] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18],
    crossfader: 0x1f,
    browsePush: 0x41,
    load: [0x46, 0x47],
    pads: { hotcue: 0x00, padfx: 0x10, beatjump: 0x20, sampler: 0x30, beatloop: 0x60 },
    shiftPads: { hotcueClear: 0x00, samplerStop: 0x30 },
  } satisfies PioneerSpec,
  skipped:
    'BROWSE rotate (the list gives both "increases from 01 (0x41)" and "decreases from 127 (0x7F)", so the encoding is unclear), IN long press (4 beat), JOG CUTTER, CUE/LOOP CALL, CUE/LOOP MEMORY, MERGE FX, BEAT SYNC SHIFT / MASTER, SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), DECK select and decks 3-4, KEYBOARD / KEY SHIFT / SP. SCRATCH pad modes, pad mode buttons, BACK / VIEW, Beat FX section, MASTER CUE, master / booth / headphone / mic knobs, fader-start notes',
};

/** DDJ-SX3 — "DDJ-SX3 List of MIDI messages" (DDJ-SX3_MIDI_Message_List_E1.pdf) */
export const DDJ_SX3 = {
  source: `AlphaTheta "DDJ-SX3 List of MIDI messages", ${LIST}/DDJ-SX3/DDJ-SX3_MIDI_Message_List_E1.pdf`,
  spec: {
    deck: [0, 1],
    global: 6,
    // one pad channel per deck; SHIFT adds 8 to the pad's note
    pad: [7, 8],
    notes: {
      play: 0x0b, cue: 0x0c, start: 0x48, sync: 0x5d, shift: 0x3f, pfl: 0x54,
      loopIn: 0x10, loopOut: 0x11, loopHalve: 0x12, loopDouble: 0x13, keyLock: 0x1a,
    },
    jogTouch: [0x36, 0x67],
    jogs: { jogScratch: [0x22], jogBend: [0x23, 0x21], jogSeek: [0x1f] },
    knobs: { tempo: 0x00, volume: 0x13, trim: 0x04, eqHigh: 0x07, eqMid: 0x0b, eqLow: 0x0f },
    filter: [0x17, 0x18], // SOUND COLOR FX
    crossfader: 0x1f,
    browse: 0x40,
    browsePush: 0x41,
    pads: { hotcue: 0x00, sampler: 0x30, savedloop: 0x50 },
    // SHIFT in hot-cue mode is SAVED FLIP on this unit, so no hot-cue clear
    shiftPads: { samplerStop: 0x38 },
  } satisfies PioneerSpec,
  skipped:
    'LOAD (the text of the list does not say which of 0x46-0x49 is which deck), NEEDLE SEARCH strip, KEY UP/SYNC and KEY DOWN/RESET, QUANTIZE, CENSOR, SLIP, SLOT / REC / START (sampler), AUTO LOOP, LOOP IN long press, DECK select and decks 3-4, SHIFT+jog side (CC 0x26), SHIFT+TEMPO (CC 0x05), ROLL / SLICER / CUELOOP / SLICER LOOP / PITCH PLAY / velocity sampler pad modes, SAVED FLIP / EDIT GRID (SHIFT pads), FX sections, SOUND COLOR FX buttons, CRF ASSIGN, input selectors, MASTER CUE, master / booth / headphone / mic / sampler knobs, fader-start notes',
};
