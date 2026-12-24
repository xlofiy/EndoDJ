/**
 * Generic MIDI → control mapping engine with MIDI Learn.
 * Pure logic (no Web MIDI objects) so it is unit-testable.
 */

export type ControlKind =
  /** note on/off or CC 0/127 → value 1 (pressed) / 0 (released) */
  | 'button'
  /** absolute 7-bit or 14-bit value → 0..1 */
  | 'knob'
  /** relative, two's complement (1 = +1, 127 = -1) → signed delta */
  | 'encoder'
  /** relative, centred on 64 (65 = +1, 63 = -1) → signed delta (Pioneer jog wheels) */
  | 'jog';

export interface MidiBinding {
  type: 'note' | 'cc';
  /** 0-15 */
  channel: number;
  /** note or CC number (MSB for 14-bit controls) */
  number: number;
  /** CC number carrying the low 7 bits of a 14-bit control */
  lsb?: number;
  control: string;
  kind: ControlKind;
  invert?: boolean;
  /** software shift layer: only while a `*.shift` button is held (for boards without hardware shift) */
  shift?: boolean;
}

export interface ControlEvent {
  control: string;
  kind: ControlKind;
  /** button: 0|1 · knob: 0..1 · encoder/jog: signed delta */
  value: number;
}

export interface ParsedMidi {
  type: 'note' | 'cc' | 'other';
  channel: number;
  number: number;
  value: number;
  /** true for note-on with velocity > 0 */
  on: boolean;
}

export function parseMidi(data: ArrayLike<number>): ParsedMidi {
  const status = data[0] ?? 0;
  const hi = status & 0xf0;
  const channel = status & 0x0f;
  const number = data[1] ?? 0;
  const value = data[2] ?? 0;
  if (hi === 0x90) return { type: 'note', channel, number, value, on: value > 0 };
  if (hi === 0x80) return { type: 'note', channel, number, value: 0, on: false };
  if (hi === 0xb0) return { type: 'cc', channel, number, value, on: value > 0 };
  return { type: 'other', channel, number, value, on: false };
}

export function describeMidi(data: ArrayLike<number>): string {
  const p = parseMidi(data);
  const hex = Array.from(data as ArrayLike<number>, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
  if (p.type === 'other') return hex;
  return `${hex}  ${p.type === 'note' ? 'Note' : 'CC'} ch${p.channel + 1} #${p.number} = ${p.value}`;
}

function key(type: 'note' | 'cc', channel: number, number: number): string {
  return `${type}:${channel}:${number}`;
}

import { detectBinding, learnComplete } from './learn';

export class MidiMapper {
  private bindings: MidiBinding[] = [];
  private index = new Map<string, { binding: MidiBinding; part: 'msb' | 'lsb' | 'single' }[]>();
  private msb = new Map<string, number>();
  private learn: { control: string; kind: ControlKind; done: (b: MidiBinding) => void; msgs: ParsedMidi[] } | null = null;
  /** shift buttons currently held (software shift layer) */
  private shiftsHeld = 0;
  /** button bindings that took a press, so the release goes to the same layer */
  private pressed = new Map<string, MidiBinding[]>();

  constructor(bindings: MidiBinding[] = []) {
    this.setBindings(bindings);
  }

  getBindings(): MidiBinding[] {
    return this.bindings.map((b) => ({ ...b }));
  }

  setBindings(bindings: MidiBinding[]): void {
    this.bindings = bindings.map((b) => ({ ...b }));
    this.index.clear();
    this.msb.clear();
    for (const b of this.bindings) {
      const add = (k: string, part: 'msb' | 'lsb' | 'single') => {
        const list = this.index.get(k) ?? [];
        list.push({ binding: b, part });
        this.index.set(k, list);
      };
      if (b.type === 'cc' && b.kind === 'knob' && b.lsb !== undefined) {
        add(key('cc', b.channel, b.number), 'msb');
        add(key('cc', b.channel, b.lsb), 'lsb');
      } else {
        add(key(b.type, b.channel, b.number), 'single');
      }
    }
  }

  bindingsFor(control: string): MidiBinding[] {
    return this.bindings.filter((b) => b.control === control);
  }

  /** Arm MIDI Learn: the next note-on / CC message is bound to `control`. */
  startLearn(control: string, kind: ControlKind, done: (b: MidiBinding) => void): void {
    this.learn = { control, kind, done, msgs: [] };
  }

  /** Finish a learn burst with what has arrived so far (timeout); false if nothing usable came. */
  finishLearn(): boolean {
    const l = this.learn;
    if (!l || !l.msgs.length) return false;
    const binding = detectBinding(l.msgs, l.control, l.kind, l.control.endsWith('.shift') ? false : this.shiftsHeld > 0);
    if (!binding) return false;
    this.learn = null;
    this.bind(binding);
    l.done(binding);
    return true;
  }

  get shiftHeld(): boolean {
    return this.shiftsHeld > 0;
  }

  cancelLearn(): void {
    this.learn = null;
  }

  get learning(): string | null {
    return this.learn?.control ?? null;
  }

  /**
   * Bind `control` to the note/CC of a raw MIDI message, replacing the control's old bindings and
   * anything else on that message. Returns null for messages that are not notes or CCs.
   */
  bindRaw(control: string, kind: ControlKind, data: ArrayLike<number>): MidiBinding | null {
    const m = parseMidi(data);
    if (m.type === 'other') return null;
    return this.bind({ type: m.type, channel: m.channel, number: m.number, control, kind });
  }

  /** Add a binding, replacing the control's old bindings and anything else on that message, per shift layer. */
  bind(binding: MidiBinding): MidiBinding {
    const layer = (b: MidiBinding) => !!b.shift === !!binding.shift;
    const others = this.bindings.filter(
      (b) => !layer(b) || (b.control !== binding.control && !(b.type === binding.type && b.channel === binding.channel && b.number === binding.number)),
    );
    this.setBindings([...others, binding]);
    return binding;
  }

  /** Feed a raw MIDI message; returns the resulting control events. */
  handle(data: ArrayLike<number>): ControlEvent[] {
    const m = parseMidi(data);
    if (m.type === 'other') return [];

    if (this.learn) {
      // keep shift state live so a shifted layer can be learned by holding SHIFT
      for (const { binding: b } of this.index.get(key(m.type, m.channel, m.number)) ?? [])
        if (b.kind === 'button' && b.control.endsWith('.shift') && this.learn.control !== b.control) this.trackShift(m);
      // ignore note-offs so a button release does not get learned
      if (m.type === 'note' && !m.on) return [];
      if (this.learn.control.endsWith('.shift') || !this.isShiftMessage(m)) this.learn.msgs.push(m);
      if (learnComplete(this.learn.msgs, this.learn.kind)) this.finishLearn();
      return [];
    }

    const k = key(m.type, m.channel, m.number);
    let entries = this.index.get(k);
    if (!entries) return [];
    const phase = (m.type === 'note' && m.on) || (m.type === 'cc' && m.value > 0) ? 'press' : 'release';
    if (entries.some((e) => e.binding.shift)) {
      if (phase === 'release' && this.pressed.has(k)) {
        const took = this.pressed.get(k)!;
        entries = entries.filter((e) => e.binding.kind !== 'button' || took.includes(e.binding));
      } else {
        // the shifted layer wins over unflagged bindings on the same message while SHIFT is held
        const shifted = this.shiftsHeld > 0 && entries.some((e) => e.binding.shift);
        entries = entries.filter((e) => (shifted ? e.binding.shift : !e.binding.shift));
      }
      if (phase === 'press') this.pressed.set(k, entries.map((e) => e.binding));
      else this.pressed.delete(k);
    }
    const events: ControlEvent[] = [];
    for (const { binding: b, part } of entries) {
      if (b.kind === 'button' && b.control.endsWith('.shift')) this.trackShift(m);
      let value: number;
      switch (b.kind) {
        case 'button':
          value = m.type === 'note' ? (m.on ? 1 : 0) : m.value > 0 ? 1 : 0;
          break;
        case 'knob': {
          if (part === 'msb') {
            this.msb.set(b.control, m.value);
            // emit coarse value immediately; the LSB that follows refines it
            value = (m.value << 7) / 16383;
          } else if (part === 'lsb') {
            const hi = this.msb.get(b.control) ?? 0;
            value = ((hi << 7) | m.value) / 16383;
          } else {
            value = m.value / 127;
          }
          if (b.invert) value = 1 - value;
          break;
        }
        case 'encoder':
          value = m.value < 64 ? m.value : m.value - 128;
          if (b.invert) value = -value;
          break;
        case 'jog':
          value = m.value - 64;
          if (b.invert) value = -value;
          break;
      }
      events.push({ control: b.control, kind: b.kind, value });
    }
    return events;
  }

  private isShiftMessage(m: ParsedMidi): boolean {
    return (this.index.get(key(m.type as 'note' | 'cc', m.channel, m.number)) ?? []).some((e) => e.binding.control.endsWith('.shift'));
  }

  private trackShift(m: ParsedMidi): void {
    const down = m.type === 'note' ? m.on : m.value > 0;
    this.shiftsHeld = Math.max(0, this.shiftsHeld + (down ? 1 : -1));
  }

  /** MIDI bytes to light an LED for a button control (Pioneer: same note, 0x7F on / 0x00 off). */
  ledMessages(control: string, on: boolean): number[][] {
    return this.bindingsFor(control)
      .filter((b) => b.kind === 'button' && !b.shift)
      .map((b) => [(b.type === 'note' ? 0x90 : 0xb0) | b.channel, b.number, on ? 0x7f : 0x00]);
  }
}
