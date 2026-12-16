import { describe, expect, it } from 'vitest';
import { MidiMapper, parseMidi, type MidiBinding } from '../src/midi/mapping';
import { detectBinding, deviceKey, learnableControls, parseMappingFile, relativeStyle, serializeMapping, SoftTakeover } from '../src/midi/learn';
import { presetFor, PRESETS } from '../src/midi/presets';
import { ddjFlx2Bindings } from '../src/midi/ddj-flx2';

const msgs = (...raw: number[][]) => raw.map((r) => parseMidi(r));

describe('detectBinding', () => {
  it('learns a 14-bit fader from its MSB/LSB pair (even if the LSB came first)', () => {
    expect(detectBinding(msgs([0xb2, 0x05, 10], [0xb2, 0x25, 3]), 'deck1.volume', 'knob')).toEqual({
      type: 'cc', channel: 2, number: 5, lsb: 0x25, control: 'deck1.volume', kind: 'knob',
    });
    expect(detectBinding(msgs([0xb2, 0x25, 3], [0xb2, 0x25, 4], [0xb2, 0x05, 10]), 'x', 'knob')).toMatchObject({ number: 5, lsb: 0x25 });
  });

  it('learns a 7-bit knob and ignores a stray message', () => {
    expect(detectBinding(msgs([0x90, 1, 127], [0xb0, 0x40, 3], [0xb0, 0x40, 4], [0xb0, 0x40, 5]), 'x', 'knob')).toEqual({
      type: 'cc', channel: 0, number: 0x40, control: 'x', kind: 'knob',
    });
  });

  it('tells 64-centred and two’s complement encoders apart', () => {
    expect(relativeStyle([65, 66, 65, 63])).toBe('jog');
    expect(relativeStyle([1, 2, 127, 1])).toBe('encoder');
    expect(detectBinding(msgs([0xb1, 0x22, 65], [0xb1, 0x22, 66]), 'deck2.jogBend', 'jog')?.kind).toBe('jog');
    expect(detectBinding(msgs([0xbf, 0x40, 1], [0xbf, 0x40, 127]), 'browser.scroll', 'encoder')?.kind).toBe('encoder');
  });

  it('buttons take the first press; nothing usable gives null', () => {
    expect(detectBinding(msgs([0xb0, 5, 0], [0x93, 7, 100]), 'deck1.play', 'button')).toMatchObject({ type: 'note', channel: 3, number: 7 });
    expect(detectBinding(msgs([0x90, 7, 100]), 'deck1.volume', 'knob')).toBeNull();
  });
});

describe('MidiMapper generic learn', () => {
  it('learns a 14-bit fader in one burst and decodes it', () => {
    const m = new MidiMapper([]);
    let got: MidiBinding | null = null;
    m.startLearn('mixer.crossfader', 'knob', (b) => (got = b));
    m.handle([0xb4, 0x08, 64]);
    m.handle([0xb4, 0x28, 0]);
    expect(got).toMatchObject({ number: 8, lsb: 0x28 });
    m.handle([0xb4, 0x08, 127]);
    expect(m.handle([0xb4, 0x28, 127])[0].value).toBe(1);
  });

  it('finishLearn settles a burst that never completed (a single knob tick)', () => {
    const m = new MidiMapper([]);
    m.startLearn('deck1.eqLow', 'knob', () => {});
    expect(m.finishLearn()).toBe(false); // nothing yet
    m.handle([0xb0, 0x10, 50]);
    expect(m.learning).toBe('deck1.eqLow');
    expect(m.finishLearn()).toBe(true);
    expect(m.handle([0xb0, 0x10, 127])[0]).toMatchObject({ control: 'deck1.eqLow', value: 1 });
  });

  it('learns and plays a software SHIFT layer without breaking the unshifted control', () => {
    const m = new MidiMapper([{ type: 'note', channel: 0, number: 0x20, control: 'deck1.shift', kind: 'button' }]);
    m.startLearn('deck1.cue', 'button', () => {});
    m.handle([0x90, 0x0c, 127]);
    m.handle([0x90, 0x20, 127]); // hold SHIFT
    m.startLearn('deck1.start', 'button', () => {});
    m.handle([0x90, 0x0c, 127]); // same button, shifted
    m.handle([0x80, 0x0c, 0]);
    expect(m.bindingsFor('deck1.start')[0].shift).toBe(true);
    expect(m.bindingsFor('deck1.cue')).toHaveLength(1); // other layer kept
    expect(m.handle([0x90, 0x0c, 127]).map((e) => e.control)).toEqual(['deck1.start']);
    m.handle([0x80, 0x20, 0]); // release SHIFT before the button
    expect(m.handle([0x80, 0x0c, 0])).toEqual([{ control: 'deck1.start', kind: 'button', value: 0 }]);
    expect(m.handle([0x90, 0x0c, 127]).map((e) => e.control)).toEqual(['deck1.cue']);
  });

  it('DDJ-FLX2: faders still work while SHIFT is held and no LEDs go to shifted bindings', () => {
    const m = new MidiMapper(ddjFlx2Bindings());
    m.handle([0x90, 0x3f, 127]); // SHIFT
    expect(m.shiftHeld).toBe(true);
    expect(m.handle([0xb0, 0x13, 127])[0].control).toBe('deck1.volume');
    expect(m.handle([0x90, 0x48, 127])[0].control).toBe('deck1.start'); // hardware-shifted note
  });
});

describe('mapping files', () => {
  it('round-trips the new format and accepts old bare arrays', () => {
    const b = ddjFlx2Bindings();
    expect(parseMappingFile(serializeMapping('DDJ-FLX2', b))).toEqual({ device: 'DDJ-FLX2', bindings: b });
    expect(parseMappingFile(JSON.stringify(b)).bindings).toEqual(b);
  });

  it('rejects broken or hostile files', () => {
    expect(() => parseMappingFile('nope')).toThrow();
    expect(() => parseMappingFile('{}')).toThrow();
    expect(() => parseMappingFile(JSON.stringify([{ type: 'cc', channel: 16, number: 1, control: 'a', kind: 'knob' }]))).toThrow(/entry 1/);
    expect(() => parseMappingFile(JSON.stringify([{ type: 'cc', channel: 0, number: 1, control: '<img>', kind: 'knob' }]))).toThrow();
    expect(() => parseMappingFile(JSON.stringify([{ type: 'cc', channel: 0, number: 1, control: 'a', kind: 'wheel' }]))).toThrow();
  });
});

describe('devices and presets', () => {
  it('normalises port names across OSes', () => {
    expect(deviceKey('DDJ-FLX2')).toBe('ddj-flx2');
    expect(deviceKey('DDJ-FLX2 1')).toBe('ddj-flx2');
    expect(deviceKey('DDJ-FLX2 MIDI 1')).toBe('ddj-flx2');
    expect(deviceKey('DDJ-FLX2:DDJ-FLX2 MIDI 1 20:0')).toBe(deviceKey('DDJ-FLX2:DDJ-FLX2 MIDI 1 24:0'));
  });

  it('picks presets by port name; the FLX2 preset is the unchanged default', () => {
    expect(presetFor('DDJ-FLX2 1')?.bindings()).toEqual(ddjFlx2Bindings());
    expect(presetFor('Some Unknown Board')).toBeNull();
    for (const p of PRESETS) {
      expect(p.verified).toBe(false);
      expect(p.source.length).toBeGreaterThan(10);
      for (const b of p.bindings()) expect(learnableControls().some((c) => c.control === b.control)).toBe(true);
    }
  });
});

describe('SoftTakeover', () => {
  it('waits until the hardware reaches or crosses the app value', () => {
    const s = new SoftTakeover();
    expect(s.accept('v', 0.1, 0.8)).toBe(false);
    expect(s.accept('v', 0.5, 0.8)).toBe(false);
    expect(s.accept('v', 0.9, 0.8)).toBe(true); // crossed
    expect(s.accept('v', 0.79, 0.8)).toBe(true); // within threshold
    expect(s.accept('w', 0.3, undefined)).toBe(true);
  });
});
