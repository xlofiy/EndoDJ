/**
 * Presets for Hercules DJControl boards, built from Hercules' (Guillemot) own MIDI documents on
 * ts.hercules.com. Both boards have a hardware SHIFT layer (SHIFT changes the message), so no
 * binding uses the software `shift: true` flag. Jogs and the browse encoder are two's complement
 * ("01 > 3F: CW, 7F > 40: CCW"), i.e. kind `encoder`, not the Pioneer 64-centred `jog`.
 * Channels are 0-based. None of this has been checked on real hardware.
 */
import type { MidiBinding } from './mapping';

const TS = 'https://ts.hercules.com/download/sound/manuals';

const note = (channel: number, number: number, control: string): MidiBinding => ({ type: 'note', channel, number, control, kind: 'button' });
const cc = (channel: number, number: number, control: string, kind: MidiBinding['kind'], lsb?: number): MidiBinding =>
  lsb === undefined ? { type: 'cc', channel, number, control, kind } : { type: 'cc', channel, number, lsb, control, kind };

export const DJCONTROL_COMPACT = {
  source: `Hercules "DJControl Compact MIDI Mapping Version 1.1", ${TS}/DJC_Compact/DJC_Compact_MIDI_Mapping.pdf`,
  skipped:
    'MEDIUM / BASS knobs (the document gives "00 > 7F : Full CW : Full CCW", so the direction is unclear), SH + FX / SH + LOOP pads, SH + PLAY, SH + SYNC, RECORD, AUTO, MODE, SH (global SHIFT: hardware layer), LEDs',
};

/** DJControl Compact: every message on one channel ("9x" / "Bx"); deck B notes are deck A + 0x30. */
export function djControlCompactBindings(): MidiBinding[] {
  // shortcut: the document writes "9x" without naming the channel; assumed MIDI channel 1, check on hardware
  const ch = 0;
  const out: MidiBinding[] = [];
  for (const d of [0, 1] as const) {
    const n = `deck${d + 1}.`;
    const o = d * 0x30;
    for (let i = 0; i < 4; i++) {
      out.push(note(ch, o + 0x01 + i, `${n}hotcue${i + 1}`)); // CUE_KP
      out.push(note(ch, o + 0x05 + i, `${n}hotcueClear${i + 1}`)); // SH_CUE_KP
      out.push(note(ch, o + 0x09 + i, `${n}padfx${i + 1}`)); // FX_KP
      out.push(note(ch, o + 0x11 + i, `${n}sampler${i + 1}`)); // SAM_KP
      out.push(note(ch, o + 0x15 + i, `${n}samplerStop${i + 1}`)); // SH_SAM_KP
      out.push(note(ch, o + 0x19 + i, `${n}beatloop${i + 1}`)); // LOOP_KP
    }
    out.push(note(ch, o + 0x21, `${n}play`), note(ch, o + 0x22, `${n}cue`), note(ch, o + 0x23, `${n}sync`), note(ch, o + 0x25, `${n}start`)); // SH_CUE
    // no touch sensor is listed, so the wheel bends; SH + JOG seeks
    out.push(cc(ch, 0x30 + d, `${n}jogBend`, 'encoder'), cc(ch, 0x37 + d, `${n}jogSeek`, 'encoder'));
    out.push(cc(ch, d ? 0x3d : 0x39, `${n}volume`, 'knob')); // VOL_DA / VOL_DB, 7-bit
  }
  // XFADER "00 > 7F : Full Down > Full Up": side not stated, assumed min = deck 1 like the other boards
  out.push(cc(ch, 0x36, 'mixer.crossfader', 'knob'));
  return out;
}

export const DJCONTROL_INPULSE_200 = {
  source: `Hercules (Guillemot) "List of MIDI commands — MIDI commands of Hercules DJControl Inpulse 200" V1.0, ${TS}/DJC_Inpulse200/DJControlInpulse200_MIDI_Commands_V_1_0.pdf`,
  skipped:
    'pads (the document names the pad modes only MODE1-MODE4), MODE buttons, every SHIFT+button (the document lists deck A and deck B SHIFT buttons on the same 94 xx notes, so they cannot be told apart), VINYL, LOOP IN / LOAD long press, BEATMATCH GUIDE, PFL MASTER, ASSISTANT, BROWSE with SHIFT / NRJ, SHIFT + knobs, master / headphone volume, LEDs',
};

export const DJCONTROL_INPULSE_500 = {
  source: `Hercules (Guillemot) "MIDI COMMANDS" — DJControl Inpulse 500 (© 2022), ${TS}/DJC_Inpulse500/DJControlInpulse500_MIDI_Commands.pdf`,
  skipped:
    'pads and pad mode buttons (modes are only called Mode 1-8), jog touch (listed as CC B1 08, the same message as the tempo fader MSB), VINYL, SLIP, QUANT, AUTOLOOP encoder / push, IN / LOAD long press, SHIFT variants other than SHIFT+CUE and SHIFT+jog, FX 1-4 and FX section, crossfader curve, GUIDES, ASSISTANT, browse with SHIFT / ASSISTANT, mic / aux / master / cue-master / headphone knobs, MASTER PFL, LEDs and VU meters',
};

/**
 * DJControl Inpulse 200 / 500: global channel 0, deck A channel 1, deck B channel 2, SHIFT+deck A/B on 4/5.
 * The 500 adds a MID knob and a usable SHIFT layer; the 200 has a jog touch note (the 500 lists none usable).
 */
function inpulseBindings(board: 200 | 500): MidiBinding[] {
  const out: MidiBinding[] = [];
  for (const d of [0, 1] as const) {
    const n = `deck${d + 1}.`;
    const ch = 1 + d;
    out.push(
      note(ch, 0x04, `${n}shift`),
      note(ch, 0x05, `${n}sync`),
      note(ch, 0x06, `${n}cue`),
      note(ch, 0x07, `${n}play`),
      note(ch, 0x09, `${n}loopIn`),
      note(ch, 0x0a, `${n}loopOut`),
      note(ch, 0x0c, `${n}pfl`),
      note(ch, 0x0d, `${n}load`),
    );
    if (board === 200) out.push(note(ch, 0x08, `${n}jogTouch`)); // JOG_TOUCH_A / _B
    if (board === 500) out.push(note(4 + d, 0x06, `${n}start`)); // SHIFT + CUE
    // all knobs/faders pair CC n with n + 0x20 (the 500's "Deck 1 vol" LSB row reads B1 00, a typo next to deck 2's B2 20)
    const knobs: [number, string][] = [[0x00, 'volume'], [0x01, 'filter'], [0x02, 'eqLow'], [0x04, 'eqHigh'], [0x05, 'trim'], [0x08, 'tempo']];
    if (board === 500) knobs.push([0x03, 'eqMid']);
    for (const [num, c] of knobs) out.push(cc(ch, num, n + c, 'knob', num + 0x20));
    out.push(cc(ch, 0x09, `${n}jogBend`, 'encoder'), cc(ch, 0x0a, `${n}jogScratch`, 'encoder')); // jog / jog in vinyl (scratch) mode
    out.push(cc(4 + d, 0x09, `${n}jogSeek`, 'encoder'), cc(4 + d, 0x0a, `${n}jogSeek`, 'encoder')); // the same with SHIFT
  }
  out.push(cc(0, 0x00, 'mixer.crossfader', 'knob', 0x20)); // "00 > 7F: Full Left > Full Right"
  out.push(cc(0, 0x01, 'browser.scroll', 'encoder'), note(0, 0x00, 'browser.push'));
  return out;
}

export const djControlInpulse200Bindings = () => inpulseBindings(200);
export const djControlInpulse500Bindings = () => inpulseBindings(500);
