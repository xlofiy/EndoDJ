import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  (globalThis as { window?: unknown }).window = {}; // automix imports the library module, which looks for the desktop bridge
});
const { Automix } = await import('../src/app/automix');
const { AUTOMIX_ID } = await import('../src/library/library');

/** minimal fakes for what Automix touches: two decks, mixer strips, the queue and loadTrack */
function rig(queue: string[], load: (deck: number, id: string) => Promise<boolean>) {
  const deck = (index: number) => ({
    index,
    playing: false,
    track: null as { id: string } | null,
    time: 0,
    duration: 0,
    grid: null,
    waveform: null,
    tempoFactor: 1,
    effectiveBpm: 0,
    effectiveKey: null,
    key: null,
    synced: false,
    get loaded() {
      return this.track !== null;
    },
    play() {
      this.playing = true;
    },
    pause() {
      this.playing = false;
    },
    seek(t: number) {
      this.time = t;
    },
    unload() {
      this.track = null;
      this.playing = false;
    },
    audibleTimeAt() {
      return this.time;
    },
  });
  const decks = [deck(0), deck(1)];
  const strip = () => ({ values: { low: 0.5, volume: 0.8 }, set: vi.fn() });
  const pl = { trackIds: queue, cursor: 0 };
  const toast = vi.fn();
  const app = {
    engine: {
      decks,
      strips: [strip(), strip()],
      crossfader: 0,
      ctx: { currentTime: 0 },
      setCrossfader: vi.fn(),
      glideCrossfader: vi.fn(),
      otherDeck: (d: { index: number }) => decks[1 - d.index],
    },
    library: {
      tracks: new Map(),
      playlist: (id: string) => (id === AUTOMIX_ID ? pl : undefined),
      queueRemaining: () => Math.max(0, pl.trackIds.length - pl.cursor),
      nextInQueue: async () => (pl.cursor < pl.trackIds.length ? pl.trackIds[pl.cursor++] : undefined),
      setCursor: async (_: string, i: number) => void (pl.cursor = i),
    },
    loadTrack: async (d: number, id: string) => {
      const ok = await load(d, id);
      if (ok) Object.assign(decks[d], { track: { id }, time: 0, duration: 200, playing: false });
      return ok;
    },
    toast,
    onControl: null,
  };
  const am = new Automix(app as never);
  am.enabled = true; // drive tick() by hand (no interval timer)
  const tick = () => (am as unknown as { tick(): Promise<void> }).tick();
  return { am, decks, pl, toast, tick };
}

describe('Automix robustness', () => {
  it('skips a next track that fails to decode and cues the one after it', async () => {
    const { decks, pl, tick } = rig(['a', 'bad', 'c'], async (_, id) => id !== 'bad');
    await tick(); // nothing playing: loads and starts "a" on deck A
    expect(decks[0].track?.id).toBe('a');
    expect(decks[0].playing).toBe(true);
    await tick(); // deck B gets the next one: "bad" fails, "c" loads
    expect(decks[1].track?.id).toBe('c');
    expect(pl.cursor).toBe(3);
  });

  it('a load that throws (storage error) stops Automix at that item instead of running through the queue, no rejection', async () => {
    const { am, decks, pl, toast, tick } = rig(['a', 'boom', 'c', 'd'], async (_, id) => {
      if (id === 'boom') throw new Error('QuotaExceededError');
      return true;
    });
    vi.stubGlobal('clearInterval', () => {});
    await tick();
    await expect(tick()).resolves.toBeUndefined();
    await tick();
    await tick();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('QuotaExceededError'), true);
    expect(am.enabled).toBe(false);
    expect(pl.cursor).toBe(2); // "c" and "d" are still queued
    expect(decks[1].track).toBeNull();
    expect(decks[0].playing).toBe(true); // the music carries on
  });

  it('the outgoing track removed from the queue mid-blend: the blend finishes, the next one carries on', async () => {
    const { decks, pl, tick } = rig(['a', 'b'], async () => true);
    await tick();
    await tick(); // "b" cued on deck B
    decks[0].time = 194; // Calm fade (12 s) planned before the end: the blend starts
    await tick();
    expect(decks[1].playing).toBe(true);
    pl.trackIds = ['b']; // the DJ removes "a" (playing out) from the queue
    pl.cursor = 1;
    decks[0].time = 199.9;
    await expect(tick()).resolves.toBeUndefined();
    await tick();
    expect(decks[1].playing).toBe(true);
    expect(decks[0].playing).toBe(false);
  });

  it('the cued track removed from the queue does not play: the next one is cued, or the deck emptied', async () => {
    const { decks, pl, tick } = rig(['a', 'b', 'c'], async () => true);
    await tick();
    await tick();
    expect(decks[1].track?.id).toBe('b');
    pl.trackIds = ['a', 'c']; // the DJ removes "b" (Library.removeFromPlaylist moves the cursor back)
    pl.cursor = 1;
    await tick();
    expect(decks[1].track?.id).toBe('c');
    pl.trackIds = ['a']; // and "c" too: nothing left to cue
    pl.cursor = 1;
    await tick();
    expect(decks[1].track).toBeNull();
    expect(decks[0].playing).toBe(true); // the playing track carries on
  });

  it('an empty queue ends Automix with a message', async () => {
    const { am, toast, tick } = rig([], async () => true);
    await tick();
    expect(am.enabled).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('end of the queue'));
  });
});
