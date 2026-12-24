/**
 * Presets for Denon DJ controllers, from Denon DJ's own documents (linked from denondj.com/downloads.html,
 * hosted on cdn.inmusicbrands.com). Both boards have a hardware SHIFT layer (SHIFT sends its own
 * numbers), so no binding uses `shift: true`. Channels are 0-based (the documents count from 1).
 * As with the Pioneer presets, SHIFT+CUE = back to start and SHIFT+hot cue = clear are EndoDJ's choice
 * where the document does not name the SHIFT function. None of this has been checked on hardware.
 */
import type { MidiBinding } from './mapping';

const CDN = 'https://cdn.inmusicbrands.com/denondj';
const note = (channel: number, number: number, control: string): MidiBinding => ({ type: 'note', channel, number, control, kind: 'button' });
const cc = (channel: number, number: number, control: string, kind: MidiBinding['kind'], lsb?: number): MidiBinding =>
  lsb === undefined ? { type: 'cc', channel, number, control, kind } : { type: 'cc', channel, number, lsb, control, kind };
const GLOBAL = 15; // "16"

export const DENON_MC4000 = {
  source: `Denon DJ "MC4000 User Guide" v1.2, chapter "MIDI Commands" (pp. 30-31), ${CDN}/MC4000/MC4000-User-Guide-v1.2_00.pdf`,
  skipped:
    'Vinyl Mode, SHIFT variants other than CUE / hot cues (Key Lock, Pitch Bend, Sync, Play, loop buttons), Auto loop, FX section, Pad Mode, Sampler pads and knob (one global set, not per deck), Shift (global, hardware layer), Split Cue, Library, Back, Load Prep, monitor level / pan, LEDs and meters',
};

/** MC4000: deck 1/2 on channels 1/2, pads and loops on 5/6, FX on 9/10, browser / crossfader on 16. */
export function denonMc4000Bindings(): MidiBinding[] {
  const out: MidiBinding[] = [];
  for (const d of [0, 1] as const) {
    const n = `deck${d + 1}.`;
    const ch = d;
    const pad = 4 + d;
    out.push(
      note(ch, 0x00, `${n}play`), note(ch, 0x01, `${n}cue`), note(ch, 0x05, `${n}start`), // Cue (initial) + SHIFT
      note(ch, 0x02, `${n}sync`), note(ch, 0x06, `${n}jogTouch`), note(ch, 0x0d, `${n}keyLock`),
      note(ch, 0x0c, `${n}nudgeDown`), note(ch, 0x0b, `${n}nudgeUp`), note(ch, 0x1b, `${n}pfl`), // Pitch Bend – / +, Cue (headphone)
      note(pad, 0x34, `${n}loopHalve`), note(pad, 0x35, `${n}loopDouble`), note(pad, 0x33, `${n}reloop`),
    );
    for (let i = 0; i < 4; i++) out.push(note(pad, 0x14 + i, `${n}hotcue${i + 1}`), note(pad, 0x1c + i, `${n}hotcueClear${i + 1}`));
    // Jog Wheel: "Reverse 127–64, Forward 1–63" (two's complement); untouched it bends, touched it scratches
    out.push(cc(ch, 0x06, `${n}jogScratch`, 'encoder'));
    for (const [num, c] of [[0x16, 'trim'], [0x17, 'eqHigh'], [0x18, 'eqMid'], [0x19, 'eqLow'], [0x1a, 'filter'], [0x1c, 'volume']] as const)
      out.push(cc(ch, num, n + c, 'knob')); // Level, Hi, Mid, Low, Filter, Channel Fader (7-bit)
    // Pitch Fader: MSB CC 41, LSB CC 9 (direction not stated)
    out.push(cc(ch, 0x29, `${n}tempo`, 'knob', 0x09));
    out.push(note(GLOBAL, 0x02 + d, `${n}load`));
  }
  out.push(cc(GLOBAL, 0x08, 'mixer.crossfader', 'knob')); // side not stated; min = deck 1 assumed
  out.push(cc(GLOBAL, 0x00, 'browser.scroll', 'encoder')); // Library Encoder, relative 1–63 / 127–64
  return out;
}

export const DENON_MCX8000 = {
  source: `Denon DJ "MCX8000 MIDI Command List" v1.0, ${CDN}/MCX8000/Denon_DJ_MCX8000_MIDI_Command_List_v1.0.pdf`,
  skipped:
    'Platter (CC 6) and Platter Touch, Select Encoders (the list gives no encoding for these relative controls), select-encoder press only as Select/Load, decks 3-4 and Deck Layer, Stutter / Previous Track (SHIFT+PLAY / CUE), Vinyl, Pitch % Range, Slip, Censor / Reverse, Crossfader Assign, Needle Drop strip, Loop On/Off, Parameter 1/2, Beatgrid buttons, pad mode buttons, FX units, Back / Crates / View / Load Prep / Zoom / Time, Sample Volume, Crossfader Contour, Stop Time, input switches, LEDs and meters',
};

/** MCX8000: decks 1/2 (transport + mixer) on channels 1/2, their other functions (loops, pads) on 5/6, global on 16. */
export function denonMcx8000Bindings(): MidiBinding[] {
  const out: MidiBinding[] = [];
  for (const d of [0, 1] as const) {
    const n = `deck${d + 1}.`;
    const ch = d;
    const other = 4 + d;
    out.push(
      note(ch, 0x00, `${n}play`), note(ch, 0x01, `${n}cue`), note(ch, 0x02, `${n}sync`), note(ch, 0x03, `${n}syncOff`), // SHIFT+Sync = Sync Off
      note(ch, 0x0b, `${n}nudgeUp`), note(ch, 0x0c, `${n}nudgeDown`), note(ch, 0x0d, `${n}keyLock`), note(ch, 0x29, `${n}keySync`), // SHIFT+Keylock = Key Sync
      note(ch, 0x1b, `${n}pfl`),
      note(other, 0x34, `${n}loopHalve`), note(other, 0x35, `${n}loopDouble`), note(other, 0x33, `${n}reloop`), // SHIFT+Loop On/Off = Reloop
      note(other, 0x38, `${n}loopIn`), note(other, 0x39, `${n}loopOut`), // SHIFT+Loop Half / Double = Manual Loop In / Out
    );
    // pads send the same notes in every pad mode (the mode is the software's); EndoDJ uses them as hot cues
    for (let i = 0; i < 8; i++) out.push(note(other, 0x14 + i, `${n}hotcue${i + 1}`), note(other, 0x1c + i, `${n}hotcueClear${i + 1}`));
    for (const [num, c] of [[0x16, 'trim'], [0x17, 'eqHigh'], [0x18, 'eqMid'], [0x19, 'eqLow'], [0x1a, 'filter'], [0x1c, 'volume']] as const)
      out.push(cc(ch, num, n + c, 'knob')); // Level, EQ, Filter, Channel Fader (7-bit)
    out.push(cc(ch, 0x77, `${n}tempo`, 'knob', 0x09)); // Pitch Fader MSB 119, LSB 9 (direction not stated)
    out.push(note(GLOBAL, 0x02 + d, `${n}load`)); // Select/Load Deck 1 / 2 (Push)
  }
  out.push(cc(GLOBAL, 0x08, 'mixer.crossfader', 'knob')); // side not stated; min = deck 1 assumed
  return out;
}
