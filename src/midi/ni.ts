/**
 * Preset for the Native Instruments TRAKTOR KONTROL X1 (first model) in MIDI mode (SHIFT + HOTCUE),
 * from the "TRAKTOR KONTROL X1 Default MIDI Mapping Table" in NI's own manual. Every control sends a CC;
 * the left half is deck 1 (even CCs), the right half deck 2 (odd CCs). SHIFT is a hardware layer
 * (CC + 44). Not checked on hardware.
 */
import type { MidiBinding } from './mapping';

export const NI_KONTROL_X1 = {
  source:
    'Native Instruments "Traktor Kontrol X1 Manual English", 9.4 "TRAKTOR KONTROL X1 Default MIDI Mapping Table", https://docs.native-instruments.com/pdf-guides/traktor/traktor_kontrol_x1_manual_english.pdf',
  skipped:
    'FX section (knobs CC 0-7, buttons CC 8-15 / 20-23), the four encoders CC 16 / 17 / 26 / 27 (encoding not stated), CUP|ABS, HOTCUE (MIDI mode switch), SHIFT variants other than SHIFT+CUE, LEDs. The table does not give button values; press > 0 / release 0 is assumed. ◀BEAT / BEAT▶ as beat jump is EndoDJ\'s choice',
};

export function niKontrolX1Bindings(): MidiBinding[] {
  // shortcut: the table gives CC numbers only, no MIDI channel; channel 1 assumed, check on hardware
  const ch = 0;
  const out: MidiBinding[] = [];
  for (const d of [0, 1] as const) {
    const n = `deck${d + 1}.`;
    for (const [num, c] of [[28, 'loopIn'], [30, 'loopOut'], [32, 'beatjumpBack'], [34, 'beatjumpFwd'], [36, 'cue'], [40, 'play'], [42, 'sync'], [80, 'start']] as const)
      out.push({ type: 'cc', channel: ch, number: num + d, control: n + c, kind: 'button' }); // 80/81 = SHIFT + CUE|REL
  }
  return out;
}
