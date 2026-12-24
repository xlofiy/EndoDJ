/**
 * Built-in controller presets, picked by MIDI port name. Unknown boards start empty: MIDI Learn.
 *
 * Rule: a preset is only added from the manufacturer's official MIDI implementation document,
 * recorded in `source` (and in docs/HANDOFF.md) — numbers recalled or copied from GPL mappings are not allowed.
 * Port-name patterns are assumptions (the lists do not give port names); each must match one board only.
 */
import type { MidiBinding } from './mapping';
import { DDJ_FLX2_NAME_PATTERN, ddjFlx2Bindings } from './ddj-flx2';
import { DDJ_1000, DDJ_200, DDJ_400, DDJ_800, DDJ_FLX10, DDJ_FLX4, DDJ_FLX6, DDJ_GRV6, DDJ_REV1, DDJ_SB3, DDJ_SX3, pioneerBindings, type PioneerSpec } from './pioneer';
import { DJCONTROL_COMPACT, DJCONTROL_INPULSE_200, DJCONTROL_INPULSE_500, djControlCompactBindings, djControlInpulse200Bindings, djControlInpulse500Bindings } from './hercules';
import { RELOOP_MIXTOUR, reloopMixtourBindings } from './reloop';
import { DENON_MC4000, DENON_MCX8000, denonMc4000Bindings, denonMcx8000Bindings } from './denon';
import { NI_KONTROL_X1, niKontrolX1Bindings } from './ni';

export interface ControllerPreset {
  id: string;
  name: string;
  /** matched against the MIDI port name */
  pattern: RegExp;
  bindings: () => MidiBinding[];
  /** official document the MIDI numbers come from */
  source: string;
  /** checked on real hardware (none are yet) */
  verified: boolean;
}

export const PRESETS: ControllerPreset[] = [
  {
    id: 'ddj-flx2',
    name: 'Pioneer DJ DDJ-FLX2',
    pattern: DDJ_FLX2_NAME_PATTERN,
    bindings: ddjFlx2Bindings,
    source: 'Controls: DDJ-FLX2 manual DRI1917A (AlphaTheta). MIDI numbers: Pioneer family pattern, not the official MIDI list.',
    verified: false,
  },
  pioneer('ddj-flx4', 'Pioneer DJ DDJ-FLX4', /DDJ-?FLX4(?!\d)/i, DDJ_FLX4),
  pioneer('ddj-400', 'Pioneer DJ DDJ-400', /DDJ-?400(?!\d)/i, DDJ_400),
  pioneer('ddj-200', 'Pioneer DJ DDJ-200', /DDJ-?200(?!\d)/i, DDJ_200),
  pioneer('ddj-rev1', 'Pioneer DJ DDJ-REV1', /DDJ-?REV1(?!\d)/i, DDJ_REV1),
  pioneer('ddj-sb3', 'Pioneer DJ DDJ-SB3', /DDJ-?SB3/i, DDJ_SB3),
  pioneer('ddj-grv6', 'AlphaTheta DDJ-GRV6', /DDJ-?GRV6/i, DDJ_GRV6),
  pioneer('ddj-800', 'Pioneer DJ DDJ-800', /DDJ-?800(?!\d)/i, DDJ_800),
  // DDJ-1000SRT is a different board with no list here
  pioneer('ddj-1000', 'Pioneer DJ DDJ-1000', /DDJ-?1000(?!\d|SRT)/i, DDJ_1000),
  pioneer('ddj-flx10', 'Pioneer DJ DDJ-FLX10', /DDJ-?FLX10/i, DDJ_FLX10),
  // DDJ-FLX6-GT is a different board with no list here
  pioneer('ddj-flx6', 'Pioneer DJ DDJ-FLX6', /DDJ-?FLX6(?!\d|-?GT)/i, DDJ_FLX6),
  pioneer('ddj-sx3', 'Pioneer DJ DDJ-SX3', /DDJ-?SX3/i, DDJ_SX3),
  { id: 'djcontrol-compact', name: 'Hercules DJControl Compact', pattern: /DJ\s*Control\s*Compact/i, bindings: djControlCompactBindings, source: DJCONTROL_COMPACT.source, verified: false },
  // the MK2 / MK3 boards are different products with their own documents
  { id: 'djcontrol-inpulse-200', name: 'Hercules DJControl Inpulse 200', pattern: /Inpulse\s*200(?!\s*MK)/i, bindings: djControlInpulse200Bindings, source: DJCONTROL_INPULSE_200.source, verified: false },
  { id: 'djcontrol-inpulse-500', name: 'Hercules DJControl Inpulse 500', pattern: /Inpulse\s*500/i, bindings: djControlInpulse500Bindings, source: DJCONTROL_INPULSE_500.source, verified: false },
  // Mixtour Pro is a different board
  { id: 'reloop-mixtour', name: 'Reloop Mixtour', pattern: /Mixtour(?!\s*Pro)/i, bindings: reloopMixtourBindings, source: RELOOP_MIXTOUR.source, verified: false },
  { id: 'denon-mc4000', name: 'Denon DJ MC4000', pattern: /MC\s*4000/i, bindings: denonMc4000Bindings, source: DENON_MC4000.source, verified: false },
  { id: 'denon-mcx8000', name: 'Denon DJ MCX8000', pattern: /MCX\s*8000/i, bindings: denonMcx8000Bindings, source: DENON_MCX8000.source, verified: false },
  // the X1 MK2 / MK3 are different boards (their manuals give no MIDI table)
  { id: 'ni-kontrol-x1', name: 'Native Instruments TRAKTOR KONTROL X1', pattern: /Kontrol\s*X1(?!\s*MK)/i, bindings: niKontrolX1Bindings, source: NI_KONTROL_X1.source, verified: false },
];

function pioneer(id: string, name: string, pattern: RegExp, board: { source: string; spec: PioneerSpec }): ControllerPreset {
  return { id, name, pattern, bindings: () => pioneerBindings(board.spec), source: board.source, verified: false };
}

export function presetFor(portName: string | undefined): ControllerPreset | null {
  return (portName && PRESETS.find((p) => p.pattern.test(portName))) || null;
}
