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
      ['DJControl Compact', 'djcontrol-compact'],
      ['Hercules DJControl Compact MIDI 1', 'djcontrol-compact'],
      ['DJControl Inpulse 200', 'djcontrol-inpulse-200'],
      ['DJControl Inpulse 200 MK2', null],
      ['DJControl Inpulse 300', null],
      ['DJControl Inpulse 500', 'djcontrol-inpulse-500'],
      ['Reloop Mixtour', 'reloop-mixtour'],
      ['Reloop Mixtour Pro', null],
      ['DENON DJ MC4000', 'denon-mc4000'],
      ['MCX8000', 'denon-mcx8000'],
      ['Traktor Kontrol X1', 'ni-kontrol-x1'],
      ['Traktor Kontrol X1 MK2', null],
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

  // messages below are copied from each manufacturer's MIDI document
  it('Hercules DJControl Compact', () => {
    const m = mapper('djcontrol-compact');
    expect(ev(m, 0x90, 0x21, 0x7f)).toEqual({ control: 'deck1.play', kind: 'button', value: 1 }); // PLAY_DA
    expect(ev(m, 0x90, 0x52, 0x7f)).toMatchObject({ control: 'deck2.cue' }); // CUE_DB
    expect(ev(m, 0x90, 0x25, 0x7f)).toMatchObject({ control: 'deck1.start' }); // SH_CUE_DA
    expect(ev(m, 0x90, 0x34, 0x7f)).toMatchObject({ control: 'deck2.hotcue4' }); // CUE_KP4_DB
    expect(ev(m, 0x90, 0x05, 0x7f)).toMatchObject({ control: 'deck1.hotcueClear1' }); // SH_CUE_KP1_DA
    expect(ev(m, 0x90, 0x48, 0x7f)).toMatchObject({ control: 'deck2.samplerStop4' }); // SH_SAM_KP4_DB
    expect(ev(m, 0x90, 0x1c, 0x7f)).toMatchObject({ control: 'deck1.beatloop4' }); // LOOP_KP4_DA
    // jogs: "01 > 3F: CW", "7F > 40: CCW" (two's complement)
    expect(ev(m, 0xb0, 0x30, 0x01)).toMatchObject({ control: 'deck1.jogBend', value: 1 });
    expect(ev(m, 0xb0, 0x31, 0x7f)).toMatchObject({ control: 'deck2.jogBend', value: -1 });
    expect(ev(m, 0xb0, 0x38, 0x7e)).toMatchObject({ control: 'deck2.jogSeek', value: -2 }); // SH + JOG_DB
    expect(ev(m, 0xb0, 0x3d, 0x7f)).toEqual({ control: 'deck2.volume', kind: 'knob', value: 1 });
    expect(ev(m, 0xb0, 0x36, 0x00)).toMatchObject({ control: 'mixer.crossfader', value: 0 });
    expect(m.handle([0xb0, 0x3b, 0x40])).toEqual([]); // MEDIUM_DA: direction unclear, unbound
    expect(m.handle([0x90, 0x2f, 0x7f])).toEqual([]); // SH: hardware layer, unbound
  });

  it('Hercules DJControl Inpulse 200', () => {
    const m = mapper('djcontrol-inpulse-200');
    expect(ev(m, 0x91, 0x07, 0x7f)).toMatchObject({ control: 'deck1.play' }); // PLAY_A
    expect(ev(m, 0x92, 0x0d, 0x7f)).toMatchObject({ control: 'deck2.load' }); // LOAD_B
    expect(ev(m, 0x92, 0x08, 0x7f)).toMatchObject({ control: 'deck2.jogTouch' }); // JOG_TOUCH_B
    expect(ev(m, 0x90, 0x00, 0x7f)).toMatchObject({ control: 'browser.push' }); // BROWSE_PUSH
    expect(ev(m, 0xb0, 0x01, 0x7f)).toMatchObject({ control: 'browser.scroll', value: -1 }); // BROWSE_ENC CCW
    expect(ev(m, 0xb1, 0x0a, 0x02)).toMatchObject({ control: 'deck1.jogScratch', value: 2 }); // JOG_SCRATCH_A CW
    expect(ev(m, 0xb2, 0x09, 0x7f)).toMatchObject({ control: 'deck2.jogBend', value: -1 }); // JOG_B CCW
    expect(ev(m, 0xb5, 0x09, 0x01)).toMatchObject({ control: 'deck2.jogSeek', value: 1 }); // SH + JOG_B
    expect(ev(m, 0xb1, 0x04, 0x7f)).toMatchObject({ control: 'deck1.eqHigh' }); // HIGH_A
    // 14-bit: PITCH_DA B1 08 + PITCH_A_LSB B1 28
    m.handle([0xb1, 0x08, 0x7f]);
    expect(m.handle([0xb1, 0x28, 0x7f])[0]).toEqual({ control: 'deck1.tempo', kind: 'knob', value: 1 });
    // XFADER "00 > 7F: Full Left > Full Right"
    m.handle([0xb0, 0x00, 0x00]);
    expect(m.handle([0xb0, 0x20, 0x00])[0]).toEqual({ control: 'mixer.crossfader', kind: 'knob', value: 0 });
    expect(m.handle([0x96, 0x00, 0x7f])).toEqual([]); // pads: modes unnamed in the document, unbound
    expect(m.handle([0x94, 0x06, 0x7f])).toEqual([]); // SH + CUE: ambiguous deck in the document, unbound
  });

  it('Hercules DJControl Inpulse 500', () => {
    const m = mapper('djcontrol-inpulse-500');
    expect(ev(m, 0x92, 0x07, 0x7f)).toMatchObject({ control: 'deck2.play' }); // D2-1 Play
    expect(ev(m, 0x91, 0x0c, 0x7f)).toMatchObject({ control: 'deck1.pfl' }); // M-5 Deck 1 pfl
    expect(ev(m, 0x95, 0x06, 0x7f)).toMatchObject({ control: 'deck2.start' }); // D2-2 Cue + Shift
    expect(ev(m, 0xb2, 0x03, 0x7f)).toMatchObject({ control: 'deck2.eqMid' }); // M-17 Deck2 mid
    expect(ev(m, 0xb1, 0x0a, 0x7e)).toMatchObject({ control: 'deck1.jogScratch', value: -2 }); // D1-16 Vinyl
    expect(ev(m, 0xb4, 0x09, 0x01)).toMatchObject({ control: 'deck1.jogSeek', value: 1 }); // D1-16 + Shift
    m.handle([0xb1, 0x00, 0x40]);
    expect(m.handle([0xb1, 0x20, 0x00])[0]).toMatchObject({ control: 'deck1.volume' }); // M-3 LSB
    expect(m.handle([0x96, 0x00, 0x7f])).toEqual([]); // pads: modes unnamed, unbound
    expect(m.handle([0x91, 0x08, 0x7f])).toEqual([]); // no jog-touch note on this board
  });

  it('Reloop Mixtour', () => {
    const m = mapper('reloop-mixtour');
    expect(ev(m, 0xb0, 0x00, 0x7f)).toEqual({ control: 'deck1.trim', kind: 'knob', value: 1 }); // Gain
    expect(ev(m, 0xb1, 0x02, 0x40)).toMatchObject({ control: 'deck2.eqMid' });
    expect(ev(m, 0xb1, 0x05, 0x00)).toMatchObject({ control: 'deck2.volume', value: 0 }); // Line Fader
    expect(ev(m, 0x91, 0x02, 0x7f)).toMatchObject({ control: 'deck2.load' });
    expect(ev(m, 0x90, 0x03, 0x7f)).toMatchObject({ control: 'deck1.pfl' }); // Cue
    expect(ev(m, 0xb0, 0x08, 0x7f)).toMatchObject({ control: 'mixer.crossfader', value: 1 });
    expect(ev(m, 0x90, 0x07, 0x7f)).toMatchObject({ control: 'browser.push' }); // Trax Knob (Press)
    expect(m.handle([0xb0, 0x07, 0x01])).toEqual([]); // Trax rotate: encoding not stated, unbound
    expect(m.handle([0xb0, 0x40, 0x7f])).toEqual([]); // SHIFT + Gain: hardware layer, unbound
  });

  it('Denon DJ MC4000', () => {
    const m = mapper('denon-mc4000');
    expect(ev(m, 0x91, 0x00, 0x7f)).toMatchObject({ control: 'deck2.play' }); // Play/Pause, deck 2 = ch 2
    expect(ev(m, 0x90, 0x05, 0x7f)).toMatchObject({ control: 'deck1.start' }); // SHIFT + Cue (initial)
    expect(ev(m, 0x90, 0x1b, 0x7f)).toMatchObject({ control: 'deck1.pfl' }); // Cue (headphone)
    expect(ev(m, 0x95, 0x17, 0x7f)).toMatchObject({ control: 'deck2.hotcue4' }); // Hot Cue Pad 4, ch 6
    expect(ev(m, 0x94, 0x1c, 0x7f)).toMatchObject({ control: 'deck1.hotcueClear1' }); // SHIFT + Hot Cue Pad 1
    expect(ev(m, 0x94, 0x35, 0x7f)).toMatchObject({ control: 'deck1.loopDouble' }); // x2
    expect(ev(m, 0xb0, 0x06, 0x7f)).toMatchObject({ control: 'deck1.jogScratch', value: -1 }); // Jog Wheel reverse
    expect(ev(m, 0xb1, 0x18, 0x7f)).toEqual({ control: 'deck2.eqMid', kind: 'knob', value: 1 });
    m.handle([0xb0, 0x29, 0x7f]); // Pitch Fader MSB 41, then LSB 9
    expect(m.handle([0xb0, 0x09, 0x7f])[0]).toEqual({ control: 'deck1.tempo', kind: 'knob', value: 1 });
    expect(ev(m, 0x9f, 0x03, 0x7f)).toMatchObject({ control: 'deck2.load' }); // Load 2, ch 16
    expect(ev(m, 0xbf, 0x00, 0x01)).toMatchObject({ control: 'browser.scroll', value: 1 }); // Library Encoder
    expect(m.handle([0x9f, 0x32, 0x7f])).toEqual([]); // global Shift: hardware layer, unbound
    expect(m.handle([0x9f, 0x21, 0x7f])).toEqual([]); // Sampler Pad 1: global, unbound
  });

  it('Denon DJ MCX8000', () => {
    const m = mapper('denon-mcx8000');
    expect(ev(m, 0x90, 0x03, 0x7f)).toMatchObject({ control: 'deck1.syncOff' }); // SHIFT + Sync = Sync Off
    expect(ev(m, 0x91, 0x29, 0x7f)).toMatchObject({ control: 'deck2.keySync' }); // SHIFT + Keylock
    expect(ev(m, 0x95, 0x1b, 0x7f)).toMatchObject({ control: 'deck2.hotcue8' }); // Pad 8, ch 6
    expect(ev(m, 0x94, 0x23, 0x7f)).toMatchObject({ control: 'deck1.hotcueClear8' }); // SHIFT + Pad 8
    expect(ev(m, 0x94, 0x38, 0x7f)).toMatchObject({ control: 'deck1.loopIn' }); // Manual Loop In
    m.handle([0xb1, 0x77, 0x00]); // Pitch Fader MSB 119, LSB 9
    expect(m.handle([0xb1, 0x09, 0x00])[0]).toEqual({ control: 'deck2.tempo', kind: 'knob', value: 0 });
    expect(ev(m, 0xbf, 0x08, 0x00)).toMatchObject({ control: 'mixer.crossfader', value: 0 });
    expect(m.handle([0x90, 0x01, 0x7f])[0]).toMatchObject({ control: 'deck1.cue' });
    expect(m.handle([0x90, 0x05, 0x7f])).toEqual([]); // SHIFT + Cue = Previous Track: unbound
    expect(m.handle([0xb0, 0x06, 0x41])).toEqual([]); // Platter: encoding not stated, unbound
  });

  it('Native Instruments TRAKTOR KONTROL X1', () => {
    const m = mapper('ni-kontrol-x1');
    expect(ev(m, 0xb0, 40, 0x7f)).toEqual({ control: 'deck1.play', kind: 'button', value: 1 }); // CC 40 PLAY (left)
    expect(ev(m, 0xb0, 41, 0x00)).toEqual({ control: 'deck2.play', kind: 'button', value: 0 }); // CC 41 PLAY (right)
    expect(ev(m, 0xb0, 43, 0x7f)).toMatchObject({ control: 'deck2.sync' });
    expect(ev(m, 0xb0, 33, 0x7f)).toMatchObject({ control: 'deck2.beatjumpBack' }); // CC 33 ◀BEAT
    expect(ev(m, 0xb0, 80, 0x7f)).toMatchObject({ control: 'deck1.start' }); // SHIFT + CUE|REL
    expect(m.handle([0xb0, 16, 0x01])).toEqual([]); // encoder: encoding not stated, unbound
  });
});
