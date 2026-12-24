/**
 * Preset for the Reloop Mixtour, from Reloop's own "MIXTOUR MIDI MAP" (reloop.com). The board has a
 * hardware SHIFT layer (SHIFT adds 0x40 to the number), so no binding uses `shift: true`.
 * Deck 1 = channel 0, deck 2 = channel 1; knobs and faders are 7-bit. Not checked on hardware.
 */
import type { MidiBinding } from './mapping';

export const RELOOP_MIXTOUR = {
  source: 'Reloop "MIXTOUR MIDI MAP", https://www.reloop.com/media/custom/upload/Reloop-Mixtour_MIDI-Map.pdf',
  skipped:
    'TRAX rotate (the map says "relative CC" without the encoding), BACK, Filter FX switch, T-mode / C-mode buttons and the C-mode layer buttons 1-4 (what they do is not stated), every SHIFT variant, Cue Mix, master / headphone volume, fader-start notes, LEDs and VU meters',
};

export function reloopMixtourBindings(): MidiBinding[] {
  const out: MidiBinding[] = [];
  for (const ch of [0, 1]) {
    const n = `deck${ch + 1}.`;
    for (const [num, c] of [[0x00, 'trim'], [0x01, 'eqHigh'], [0x02, 'eqMid'], [0x03, 'eqLow'], [0x04, 'filter'], [0x05, 'volume']] as const)
      out.push({ type: 'cc', channel: ch, number: num, control: n + c, kind: 'knob' }); // Gain, High, Mid, Low, Filter FX, Line Fader
    out.push({ type: 'note', channel: ch, number: 0x02, control: `${n}load`, kind: 'button' });
    // "Cue" sits in the channel strip next to Load (headphone cue), not the deck CUE button
    out.push({ type: 'note', channel: ch, number: 0x03, control: `${n}pfl`, kind: 'button' });
  }
  // side not stated in the map; assumed min = deck 1 like the other boards
  out.push({ type: 'cc', channel: 0, number: 0x08, control: 'mixer.crossfader', kind: 'knob' });
  out.push({ type: 'note', channel: 0, number: 0x07, control: 'browser.push', kind: 'button' }); // Trax Knob (Press)
  return out;
}
