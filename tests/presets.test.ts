import { describe, expect, it } from 'vitest';
import { MidiMapper } from '../src/midi/mapping';
import { PRESETS, presetFor } from '../src/midi/presets';
import { ddjFlx2Bindings } from '../src/midi/ddj-flx2';
import { learnableControls } from '../src/midi/learn';

const controls = new Set(learnableControls().map((c) => c.control));
const mapper = (id: string) => new MidiMapper(PRESETS.find((p) => p.id === id)!.bindings());
/** first event for a raw message (14-bit knobs: the MSB's coarse value) */
const ev = (m: MidiMapper, ...bytes: number[]) => m.handle(bytes)[0];

describe('controller presets', () => {
  it('picks exactly one preset per port name (OS suffixes included)', () => {
    const names: [string, string | null][] = [
      ['DDJ-FLX2', 'ddj-flx2'],
      ['DDJ-FLX4', 'ddj-flx4'],
      ['DDJ-FLX4 MIDI 1', 'ddj-flx4'],
      ['DDJ-400', 'ddj-400'],
      ['DDJ-400 1', 'ddj-400'],
      ['DDJ-200', 'ddj-200'],
      ['PIONEER DDJ-SB3', 'ddj-sb3'],
      ['DDJ-REV1', 'ddj-rev1'],
      ['DDJ-GRV6', 'ddj-grv6'],
      ['DDJ-800', 'ddj-800'],
      ['DDJ-1000', 'ddj-1000'],
      ['DDJ-FLX10', 'ddj-flx10'],
      ['DDJ-FLX6', 'ddj-flx6'],
      ['DDJ-SX3', 'ddj-sx3'],
      ['DDJ-4000', null],
      ['DDJ-2000', null],
      ['DDJ-FLX6-GT', null],
      ['DDJ-1000SRT', null],
      ['Some Other Controller', null],
    ];
    for (const [name, id] of names) {
      expect(PRESETS.filter((p) => p.pattern.test(name)).length, name).toBe(id ? 1 : 0);
      expect(presetFor(name)?.id ?? null, name).toBe(id);
    }
  });

  it('every preset cites its document, is unverified, uses known controls and has no colliding messages', () => {
    for (const p of PRESETS) {
      expect(p.source.length, p.id).toBeGreaterThan(10);
      expect(p.verified, p.id).toBe(false);
      const seen = new Set<string>();
      for (const b of p.bindings()) {
        expect(controls.has(b.control), `${p.id} ${b.control}`).toBe(true);
        for (const n of b.lsb === undefined ? [b.number] : [b.number, b.lsb]) {
          const k = `${b.type}:${b.channel}:${n}`;
          expect(seen.has(k), `${p.id} ${k} (${b.control})`).toBe(false);
          seen.add(k);
        }
      }
    }
  });

  it('keeps the DDJ-FLX2 preset as it was', () => {
    expect(presetFor('DDJ-FLX2')!.bindings()).toEqual(ddjFlx2Bindings());
  });

  // messages below are copied from each board's "List of MIDI messages"
  it('DDJ-FLX4', () => {
    const m = mapper('ddj-flx4');
    expect(ev(m, 0x91, 0x0b, 0x7f)).toEqual({ control: 'deck2.play', kind: 'button', value: 1 });
    expect(ev(m, 0x90, 0x48, 0x7f)).toMatchObject({ control: 'deck1.start' });
    expect(ev(m, 0xb0, 0x22, 0x41)).toMatchObject({ control: 'deck1.jogScratch', value: 1 });
    expect(ev(m, 0xb1, 0x29, 0x3f)).toMatchObject({ control: 'deck2.jogSeek', value: -1 });
    expect(ev(m, 0xb6, 0x40, 0x7f)).toMatchObject({ control: 'browser.scroll', value: -1 });
    expect(ev(m, 0xb6, 0x18, 0x7f)).toMatchObject({ control: 'deck2.filter' });
    expect(ev(m, 0x96, 0x47, 0x7f)).toMatchObject({ control: 'deck2.load' });
    expect(ev(m, 0x98, 0x03, 0x7f)).toMatchObject({ control: 'deck1.hotcueClear4' });
    expect(ev(m, 0x99, 0x67, 0x7f)).toMatchObject({ control: 'deck2.beatloop8' });
    // crossfader: min at the left (deck 1) — not inverted like the FLX2
    m.handle([0xb6, 0x1f, 0x00]);
    expect(m.handle([0xb6, 0x3f, 0x00])[0]).toEqual({ control: 'mixer.crossfader', kind: 'knob', value: 0 });
    expect(m.handle([0x90, 0x66, 0x7f])).toEqual([]); // fader start: unbound
  });

  it('DDJ-400', () => {
    const m = mapper('ddj-400');
    expect(ev(m, 0x90, 0x4d, 0x7f)).toMatchObject({ control: 'deck1.reloop' });
    expect(ev(m, 0xb1, 0x04, 0x40)).toMatchObject({ control: 'deck2.trim' });
    expect(ev(m, 0x97, 0x20, 0x7f)).toMatchObject({ control: 'deck1.beatjump1' });
    expect(ev(m, 0x96, 0x41, 0x7f)).toMatchObject({ control: 'browser.push' });
  });

  it('DDJ-200', () => {
    const m = mapper('ddj-200');
    expect(ev(m, 0x99, 0x07, 0x7f)).toMatchObject({ control: 'deck2.hotcue8' });
    expect(ev(m, 0x9a, 0x07, 0x7f)).toMatchObject({ control: 'deck2.hotcueClear8' });
    expect(ev(m, 0xb6, 0x17, 0x7f)).toMatchObject({ control: 'deck1.filter' });
  });

  it('DDJ-REV1', () => {
    const m = mapper('ddj-rev1');
    expect(ev(m, 0x90, 0x12, 0x7f)).toMatchObject({ control: 'deck1.loopHalve' });
    expect(ev(m, 0xb1, 0x1f, 0x41)).toMatchObject({ control: 'deck2.jogSeek', value: 1 });
    expect(ev(m, 0x97, 0x10, 0x7f)).toMatchObject({ control: 'deck1.beatloop1' });
    expect(m.handle([0x96, 0x3f, 0x7f])).toEqual([]); // global SHIFT: hardware layer, unbound
  });

  it('DDJ-SB3', () => {
    const m = mapper('ddj-sb3');
    expect(ev(m, 0x98, 0x00, 0x7f)).toMatchObject({ control: 'deck2.hotcue1' });
    expect(ev(m, 0x97, 0x08, 0x7f)).toMatchObject({ control: 'deck1.hotcueClear1' });
    expect(ev(m, 0x97, 0x3f, 0x7f)).toMatchObject({ control: 'deck1.samplerStop8' });
    expect(ev(m, 0x91, 0x13, 0x7f)).toMatchObject({ control: 'deck2.loopDouble' });
  });

  it('DDJ-GRV6', () => {
    const m = mapper('ddj-grv6');
    expect(ev(m, 0x91, 0x65, 0x7f)).toMatchObject({ control: 'deck2.keySync' });
    expect(ev(m, 0x90, 0x1a, 0x7f)).toMatchObject({ control: 'deck1.keyLock' });
    expect(ev(m, 0x97, 0x55, 0x7f)).toMatchObject({ control: 'deck1.padfx6' });
    expect(ev(m, 0x96, 0x41, 0x7f)).toMatchObject({ control: 'browser.push' });
  });

  it('DDJ-800', () => {
    const m = mapper('ddj-800');
    expect(ev(m, 0xb0, 0x29, 0x3e)).toMatchObject({ control: 'deck1.jogSeek', value: -2 });
    expect(m.handle([0xb0, 0x1f, 0x41])).toEqual([]); // SHIFT + jog: unbound
    expect(ev(m, 0x99, 0x31, 0x7f)).toMatchObject({ control: 'deck2.sampler2' });
  });

  it('DDJ-1000', () => {
    const m = mapper('ddj-1000');
    expect(ev(m, 0x90, 0x64, 0x7f)).toMatchObject({ control: 'deck1.keyReset' });
    expect(ev(m, 0x9a, 0x30, 0x7f)).toMatchObject({ control: 'deck2.samplerStop1' });
    expect(ev(m, 0xb6, 0x40, 0x02)).toMatchObject({ control: 'browser.scroll', value: 2 });
  });

  it('DDJ-FLX10', () => {
    const m = mapper('ddj-flx10');
    expect(ev(m, 0xb1, 0x1f, 0x42)).toMatchObject({ control: 'deck2.jogSeek', value: 2 });
    expect(m.handle([0xb0, 0x29, 0x41])).toEqual([]); // jog with +4 BEAT JUMP: unbound
    expect(ev(m, 0x97, 0x62, 0x7f)).toMatchObject({ control: 'deck1.beatloop3' });
  });

  it('DDJ-FLX6', () => {
    const m = mapper('ddj-flx6');
    expect(ev(m, 0x91, 0x58, 0x7f)).toMatchObject({ control: 'deck2.sync' });
    expect(ev(m, 0xb6, 0x18, 0x40)).toMatchObject({ control: 'deck2.filter' });
    expect(ev(m, 0x98, 0x00, 0x7f)).toMatchObject({ control: 'deck1.hotcueClear1' });
    expect(m.handle([0xb6, 0x40, 0x01])).toEqual([]); // BROWSE: encoding unclear in the list, unbound
  });

  it('DDJ-SX3', () => {
    const m = mapper('ddj-sx3');
    expect(ev(m, 0x90, 0x5d, 0x7f)).toMatchObject({ control: 'deck1.sync' });
    expect(m.handle([0x90, 0x58, 0x7f])).toEqual([]); // 0x58 is not SYNC on this board
    expect(ev(m, 0x98, 0x31, 0x7f)).toMatchObject({ control: 'deck2.sampler2' });
    expect(ev(m, 0x97, 0x3a, 0x7f)).toMatchObject({ control: 'deck1.samplerStop3' });
    expect(ev(m, 0x97, 0x52, 0x7f)).toMatchObject({ control: 'deck1.savedloop3' });
    expect(m.handle([0x97, 0x08, 0x7f])).toEqual([]); // SHIFT + hot cue = SAVED FLIP: unbound
  });
});
