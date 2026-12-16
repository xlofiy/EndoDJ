/**
 * MIDI device handling: input/output selection, monitor, mapping persistence.
 * Desktop app: native MIDI through the main process (see electron/midi-bridge.cjs).
 * Browser: Web MIDI.
 */
import { describeMidi, MidiMapper, type ControlEvent, type ControlKind, type MidiBinding } from './mapping';
import { ddjFlx2Bindings, DDJ_FLX2_NAME_PATTERN } from './ddj-flx2';
import { deviceKey, parseMappingFile, serializeMapping, SoftTakeover } from './learn';
import { presetFor, type ControllerPreset } from './presets';
import { native, type NativeMidiState } from '../library/library';

export interface MidiPort {
  id: string;
  name: string;
}

const STORAGE_KEY = 'endodj.midi.bindings.v1';
const XFADE_FIX_KEY = 'endodj.midi.xfadeFix';
/** per-device mappings: key + deviceKey(port name) */
const DEVICE_KEY = 'endodj.midi.bindings.v2:';
const SOFT_KEY = 'endodj.midi.softTakeover';
/** learn bursts end this long after the last message (a single knob tick, a 7-bit fader) */
const LEARN_SETTLE_MS = 600;

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export class MidiController {
  readonly mapper: MidiMapper;
  access: MIDIAccess | null = null;
  input: MidiPort | null = null;
  output: MidiPort | null = null;
  /** true when the desktop app's native MIDI is in use (falls back to Web MIDI if it cannot start) */
  useNative = !!native;
  private nativeState: NativeMidiState | null = null;
  private webInput: MIDIInput | null = null;
  private webOutput: MIDIOutput | null = null;
  monitor = false;
  monitorLog: string[] = [];
  onEvent: ((e: ControlEvent) => void) | null = null;
  /** While set (controller test), messages go here instead of driving the app. */
  onTest: ((raw: Uint8Array, events: ControlEvent[]) => void) | null = null;
  onChange: (() => void) | null = null;
  error = '';
  /** storage key of the device whose mapping is loaded ('' = none connected yet: FLX2 defaults) */
  device = '';
  /** built-in preset for the connected device (null = unknown board: MIDI Learn) */
  preset: ControllerPreset | null = presetFor('DDJ-FLX2');
  /** soft-takeover: knobs wait until the hardware reaches the app value (needs `valueOf`) */
  softTakeover = load(SOFT_KEY) === '1';
  /** the app's current 0..1 value of a knob control (set by the UI) */
  valueOf: ((control: string) => number | undefined) | null = null;
  private soft = new SoftTakeover();
  private learnTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.mapper = new MidiMapper(MidiController.loadBindings());
  }

  setSoftTakeover(on: boolean): void {
    this.softTakeover = on;
    this.soft.reset();
    store(SOFT_KEY, on ? '1' : null);
  }

  /** Load the mapping for a newly selected port: saved → (FLX2 / unknown: older global mapping) → preset → empty. */
  private useDevice(portName: string | undefined): void {
    const dev = portName ? deviceKey(portName) : '';
    if (dev === this.device) return;
    this.device = dev;
    this.preset = portName ? presetFor(portName) : presetFor('DDJ-FLX2');
    this.soft.reset();
    if (!dev) return;
    let bindings: MidiBinding[] | null = null;
    try {
      const saved = load(DEVICE_KEY + dev);
      if (saved) bindings = parseMappingFile(saved).bindings;
    } catch {
      /* corrupt → fall through */
    }
    if (!bindings && (!this.preset || this.preset.id === 'ddj-flx2') && load(STORAGE_KEY)) bindings = MidiController.loadBindings();
    this.mapper.setBindings(bindings ?? this.preset?.bindings() ?? []);
  }

  static loadBindings(): MidiBinding[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MidiBinding[];
        if (Array.isArray(parsed)) return MidiController.migrate(parsed);
      }
    } catch {
      /* corrupt or unavailable storage → defaults */
    }
    return ddjFlx2Bindings();
  }

  /** One-time fixes for mappings saved by older versions. */
  static migrate(bindings: MidiBinding[]): MidiBinding[] {
    try {
      if (localStorage.getItem(XFADE_FIX_KEY)) return bindings;
      localStorage.setItem(XFADE_FIX_KEY, '1');
    } catch {
      return bindings;
    }
    // the FLX2 crossfader runs B→A: saved mappings from before that was known get it flipped once
    const fixed = bindings.map((b) => (b.control === 'mixer.crossfader' && b.channel === 6 && b.number === 0x1f ? { ...b, invert: !b.invert } : b));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fixed));
    } catch {
      /* storage unavailable */
    }
    return fixed;
  }

  saveBindings(): void {
    if (this.device) store(DEVICE_KEY + this.device, JSON.stringify(this.mapper.getBindings()));
    else store(STORAGE_KEY, JSON.stringify(this.mapper.getBindings()));
  }

  /** Back to the device's preset (no device: DDJ-FLX2 default; unknown device: empty, use Learn). */
  resetBindings(): void {
    this.mapper.setBindings(this.device ? (this.preset?.bindings() ?? []) : ddjFlx2Bindings());
    store(this.device ? DEVICE_KEY + this.device : STORAGE_KEY, null);
    // the FLX2 also used the older global mapping: drop it so the reset sticks
    if (this.preset?.id === 'ddj-flx2') store(STORAGE_KEY, null);
    this.onChange?.();
  }

  importBindings(json: string): void {
    this.mapper.setBindings(parseMappingFile(json).bindings);
    this.saveBindings();
    this.onChange?.();
  }

  exportBindings(): string {
    return serializeMapping(this.input?.name, this.mapper.getBindings());
  }

  /** Arm MIDI Learn for an app control; `done` runs once the binding is saved. */
  learn(control: string, kind: ControlKind, done: (b: MidiBinding) => void): void {
    clearTimeout(this.learnTimer);
    this.mapper.startLearn(control, kind, (b) => {
      clearTimeout(this.learnTimer);
      this.saveBindings();
      done(b);
      this.onChange?.();
    });
  }

  cancelLearn(): void {
    clearTimeout(this.learnTimer);
    this.mapper.cancelLearn();
  }

  get supported(): boolean {
    return !!native || typeof navigator.requestMIDIAccess === 'function';
  }

  async init(): Promise<void> {
    if (native) {
      native.midi.onMessage((msg) => this.handle(new Uint8Array(msg)));
      native.midi.onPorts((st) => this.applyNative(st));
      this.applyNative(await native.midi.state());
      if (!this.input) this.applyNative(await native.midi.open());
      if (!this.nativeState?.error?.startsWith('MIDI system unavailable')) return;
      this.useNative = false; // native MIDI could not start on this machine: try Web MIDI
      this.error = '';
    }
    if (!this.supported) {
      this.error = 'Web MIDI is not available in this browser. Use Google Chrome, Microsoft Edge or the EndoDJ desktop app.';
      this.onChange?.();
      return;
    }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (e) {
      this.error = `MIDI access was refused: ${(e as Error).message}`;
      this.onChange?.();
      return;
    }
    this.access.onstatechange = () => {
      // re-pick the controller on hot-plug
      if (!this.webInput || this.webInput.state === 'disconnected') this.autoSelect();
      this.onChange?.();
    };
    this.autoSelect();
  }

  private applyNative(st: NativeMidiState | null): void {
    if (!st || !this.useNative) return;
    this.nativeState = st;
    this.error = st.error ?? '';
    this.input = st.input ? { id: st.input, name: st.input } : null;
    this.useDevice(st.input ?? undefined);
    this.output = st.output ? { id: st.output, name: st.output } : null;
    this.onChange?.();
  }

  inputs(): MidiPort[] {
    if (this.useNative) return (this.nativeState?.inputs ?? []).map((n) => ({ id: n, name: n }));
    return this.access
      ? Array.from(this.access.inputs.values())
          .filter((i) => i.state === 'connected')
          .map((i) => ({ id: i.id, name: i.name ?? i.id }))
      : [];
  }

  private autoSelect(): void {
    const ins = this.inputs();
    const pick =
      ins.find((i) => DDJ_FLX2_NAME_PATTERN.test(i.name)) ?? ins.find((i) => presetFor(i.name)) ?? ins.find((i) => /DDJ/i.test(i.name)) ?? ins[0];
    void this.selectInput(pick?.id ?? '');
  }

  async selectInput(id: string): Promise<void> {
    if (native && this.useNative) {
      this.applyNative(await native.midi.open(id));
      return;
    }
    if (this.webInput) this.webInput.onmidimessage = null;
    this.webInput = this.access?.inputs.get(id) ?? null;
    this.webOutput = null;
    if (this.webInput) {
      this.webInput.onmidimessage = (e) => this.handle(e.data);
      // matching output (LED feedback) usually has the same name
      this.webOutput = Array.from(this.access!.outputs.values()).find((o) => o.name === this.webInput!.name) ?? null;
    }
    this.input = this.webInput ? { id: this.webInput.id, name: this.webInput.name ?? this.webInput.id } : null;
    this.output = this.webOutput ? { id: this.webOutput.id, name: this.webOutput.name ?? '' } : null;
    this.useDevice(this.input?.name);
    this.onChange?.();
  }

  private handle(data: Uint8Array | null): void {
    if (!data) return;
    if (this.monitor) {
      this.monitorLog.push(describeMidi(data));
      if (this.monitorLog.length > 200) this.monitorLog.shift();
      this.onChange?.();
    }
    const wasLearning = !!this.mapper.learning;
    const events = this.mapper.handle(data);
    if (wasLearning && this.mapper.learning) {
      // burst still open (e.g. a 7-bit fader): settle shortly after the last message
      clearTimeout(this.learnTimer);
      this.learnTimer = setTimeout(() => this.mapper.finishLearn(), LEARN_SETTLE_MS);
    }
    if (this.onTest) this.onTest(data, events);
    else
      for (const ev of events) {
        if (ev.kind === 'knob' && this.softTakeover && !this.soft.accept(ev.control, ev.value, this.valueOf?.(ev.control))) continue;
        this.onEvent?.(ev);
      }
  }

  setLed(control: string, on: boolean): void {
    if (!this.output) return;
    for (const msg of this.mapper.ledMessages(control, on)) {
      try {
        if (native && this.useNative) native.midi.send(msg);
        else this.webOutput?.send(msg);
      } catch {
        /* device gone */
      }
    }
  }
}
