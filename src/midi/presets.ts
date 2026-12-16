/**
 * Built-in controller presets, picked by MIDI port name. Unknown boards start empty: MIDI Learn.
 *
 * Rule: a preset is only added from the manufacturer's official MIDI implementation document,
 * recorded in `source` (and in docs/HANDOFF.md). The Pioneer/AlphaTheta "List of MIDI Messages"
 * PDFs live on support.pioneerdj.com / support.alphatheta.com, which the build environment cannot
 * reach, so no further presets were added yet — numbers recalled or copied from GPL mappings are not allowed.
 */
import type { MidiBinding } from './mapping';
import { DDJ_FLX2_NAME_PATTERN, ddjFlx2Bindings } from './ddj-flx2';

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
];

export function presetFor(portName: string | undefined): ControllerPreset | null {
  return (portName && PRESETS.find((p) => p.pattern.test(portName))) || null;
}
