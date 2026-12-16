/**
 * Pure helpers for generic controller support: MIDI Learn detection (14-bit pairs, relative
 * encoder styles), mapping-file parsing, soft-takeover and the list of learnable app controls.
 */
import type { ControlKind, MidiBinding, ParsedMidi } from './mapping';

const KINDS: ControlKind[] = ['button', 'knob', 'encoder', 'jog'];

/** True once a learn burst holds enough messages to decide (the caller also finishes it on a timeout). */
export function learnComplete(msgs: ParsedMidi[], kind: ControlKind): boolean {
  if (kind === 'button') return msgs.some((m) => (m.type === 'note' && m.on) || (m.type === 'cc' && m.value > 0));
  const ccs = msgs.filter((m) => m.type === 'cc');
  if (kind === 'knob') {
    const first = ccs[0];
    if (!first) return false;
    // a 14-bit pair is decided as soon as the LSB (n + 32) follows its MSB
    if (ccs.some((m) => m.channel === first.channel && m.number === first.number + 32)) return true;
    return ccs.filter((m) => m.channel === first.channel && m.number === first.number).length >= 3;
  }
  return ccs.length >= 4; // relative: a few ticks to tell the encoding apart
}

/**
 * Turn a learn burst into a binding: buttons take the first press; knobs pick up an MSB/LSB pair
 * (CC n and n + 32, n < 32); encoders are classified as 64-centred (jog) or two's complement.
 */
export function detectBinding(msgs: ParsedMidi[], control: string, kind: ControlKind, shift = false): MidiBinding | null {
  const extra = shift ? { shift: true } : {};
  if (kind === 'button') {
    const m = msgs.find((x) => (x.type === 'note' && x.on) || (x.type === 'cc' && x.value > 0));
    return m && m.type !== 'other' ? { type: m.type, channel: m.channel, number: m.number, control, kind, ...extra } : null;
  }
  const ccs = msgs.filter((m) => m.type === 'cc');
  if (!ccs.length) return null;
  // the control that sent most messages is the one being moved (ignores a stray touch note/CC)
  const count = new Map<string, number>();
  for (const m of ccs) count.set(`${m.channel}:${m.number}`, (count.get(`${m.channel}:${m.number}`) ?? 0) + 1);
  const has = (ch: number, n: number) => count.has(`${ch}:${n}`);
  let best = ccs[0];
  for (const m of ccs) if (count.get(`${m.channel}:${m.number}`)! > count.get(`${best.channel}:${best.number}`)!) best = m;
  const { channel } = best;
  let number = best.number;
  if (kind === 'knob') {
    if (number >= 32 && number < 64 && has(channel, number - 32)) number -= 32; // learned the LSB: use its MSB
    const lsb = number < 32 && has(channel, number + 32) ? { lsb: number + 32 } : {};
    return { type: 'cc', channel, number, ...lsb, control, kind, ...extra };
  }
  const vals = ccs.filter((m) => m.channel === channel && m.number === number).map((m) => m.value);
  return { type: 'cc', channel, number, control, kind: relativeStyle(vals), ...extra };
}

/** 64-centred encoders send values near 64 (65 = +1, 63 = -1); two's complement ones send 1 / 127. */
export function relativeStyle(values: number[]): 'jog' | 'encoder' {
  const near64 = values.filter((v) => v >= 32 && v < 96).length;
  return near64 * 2 > values.length ? 'jog' : 'encoder';
}

/** Port names differ per OS (Windows appends " 1", Linux "MIDI 1" / ":0"); this is the storage key. */
export function deviceKey(portName: string): string {
  return portName
    .replace(/\s+\d+:\d+$/, '')
    .replace(/:\d+$/, '')
    .replace(/\s+(MIDI\s*)?\d+$/i, '')
    .trim()
    .toLowerCase();
}

/** Mapping file: a bare binding array (old exports) or { device, bindings }. Throws on anything invalid. */
export function parseMappingFile(json: string): { device?: string; bindings: MidiBinding[] } {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('Not a valid EndoDJ mapping file (not JSON).');
  }
  const obj = data as { device?: unknown; bindings?: unknown };
  const list = Array.isArray(data) ? data : obj && typeof obj === 'object' ? obj.bindings : undefined;
  if (!Array.isArray(list)) throw new Error('Not a valid EndoDJ mapping file.');
  const byte = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  const bindings = list.map((b: Record<string, unknown>, i): MidiBinding => {
    const ok =
      b &&
      (b.type === 'note' || b.type === 'cc') &&
      byte(b.channel, 15) &&
      byte(b.number, 127) &&
      (b.lsb === undefined || byte(b.lsb, 127)) &&
      typeof b.control === 'string' &&
      /^[\w.]{1,64}$/.test(b.control) &&
      KINDS.includes(b.kind as ControlKind);
    if (!ok) throw new Error(`Not a valid EndoDJ mapping file (entry ${i + 1}).`);
    const out: MidiBinding = { type: b.type as 'note' | 'cc', channel: b.channel as number, number: b.number as number, control: b.control as string, kind: b.kind as ControlKind };
    if (b.lsb !== undefined) out.lsb = b.lsb as number;
    if (b.invert === true) out.invert = true;
    if (b.shift === true) out.shift = true;
    return out;
  });
  return { device: typeof obj?.device === 'string' ? obj.device : undefined, bindings };
}

export function serializeMapping(device: string | undefined, bindings: MidiBinding[]): string {
  return JSON.stringify({ format: 'endodj-mapping', version: 2, device, bindings }, null, 2);
}

/**
 * Soft-takeover for absolute knobs: after the app moved a value (screen, Automix, preset switch) the
 * hardware is ignored until it reaches or crosses the app's value, so nothing jumps.
 */
export class SoftTakeover {
  private last = new Map<string, number>();
  constructor(private threshold = 0.04) {}

  /** @param current the app's value now (undefined = unknown → always accept) */
  accept(control: string, hw: number, current: number | undefined): boolean {
    const prev = this.last.get(control);
    this.last.set(control, hw);
    if (current === undefined || Math.abs(hw - current) <= this.threshold) return true;
    // moved past the app value between two messages (fast moves skip the threshold window)
    return prev !== undefined && (prev - current) * (hw - current) < 0;
  }

  reset(): void {
    this.last.clear();
  }
}

/** Every app control a binding can drive (the contract of App.handleControl). */
export function learnableControls(): { control: string; kind: ControlKind }[] {
  const out: { control: string; kind: ControlKind }[] = [];
  const add = (control: string, kind: ControlKind) => out.push({ control, kind });
  for (const n of [1, 2]) {
    const d = `deck${n}.`;
    for (const c of ['play', 'cue', 'start', 'sync', 'syncOff', 'reverse', 'shift', 'jogTouch', 'load', 'pfl']) add(d + c, 'button');
    add(d + 'jogScratch', 'jog');
    add(d + 'jogBend', 'jog');
    add(d + 'jogSeek', 'jog');
    for (const c of ['tempo', 'volume', 'trim', 'eqHigh', 'eqMid', 'eqLow', 'filter']) add(d + c, 'knob');
    for (const c of ['loopIn', 'loopOut', 'reloop', 'loopHalve', 'loopDouble', 'nudgeDown', 'nudgeUp', 'beatjumpBack', 'beatjumpFwd']) add(d + c, 'button');
    for (const c of ['keyDown', 'keyUp', 'keyReset', 'keySync', 'keyLock']) add(d + c, 'button');
    for (const p of ['hotcue', 'hotcueClear', 'padfx', 'beatloop', 'beatjump', 'savedloop', 'savedloopClear', 'sampler', 'samplerStop'])
      for (let i = 1; i <= 8; i++) add(`${d}${p}${i}`, 'button');
  }
  add('mixer.crossfader', 'knob');
  add('mixer.masterCue', 'button');
  add('browser.scroll', 'encoder');
  add('browser.push', 'button');
  for (const c of ['toggle', 'beatDown', 'beatUp', 'next']) add(`fx.${c}`, 'button');
  add('fx.level', 'knob');
  return out;
}

