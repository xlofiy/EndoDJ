/**
 * Automix: plays through the "Automix queue" playlist, beat-matching and crossfading
 * from one deck to the other before each track ends.
 *
 * Tracks alternate decks: the 1st, 3rd, 5th … track play on deck A, the 2nd, 4th … on deck B.
 * Loop Lab entries in the queue are *layers*: they take no deck, but play on top of the
 * transition into the track after them, tempo- and bar-synced to the outgoing deck.
 */
import type { Deck } from '../audio/deck';
import { keyName } from '../audio/key';
import { anchorBars, beatAt, followerStart, syncRatio, syncTempo, timeOfBeat } from '../audio/mixmath';
import { firstSound } from '../audio/waveform';
import { detectSections } from '../audio/sections';
import { findLoop } from '../loops/catalog';
import { AUTOMIX_ID } from '../library/library';
import { isLastTaken } from '../library/queue';
import type { App } from './app';
import { blendPosition, lateCue, planAggressive, planMixOut, type MixEnergy, type MixPlan } from './mixplan';
import { genreOf, harmonicShift, keyMatch, loopsFor, LOOP_PREFIX } from './suggest';

export interface AutomixSettings {
  /** 'fade': crossfade of `fadeSeconds`; 'layer': both songs play together for `blendBars` */
  style: 'fade' | 'layer';
  fadeSeconds: number;
  blendBars: number;
  /** shift the incoming track's key when the two keys clash */
  harmonic: boolean;
  /** a drum loop of the genre on every mix (third channel), not only queued layers */
  loopEveryMix: boolean;
  /** 'calm': long blends at the outro; 'aggressive': short blends out after a drop, into the next track's drop */
  energy: MixEnergy;
}
const SETTINGS_KEY = 'endodj.automix.v1';
const DEFAULTS: AutomixSettings = { style: 'layer', fadeSeconds: 12, blendBars: 16, harmonic: true, loopEveryMix: false, energy: 'calm' };

/** a layer keeps playing over the incoming song for this many bars after the crossfade */
const LAYER_TAIL_BARS = 16;
const LAYER_GAIN = 0.55;
/** the incoming deck is scheduled this far (s of outgoing track time) before the mix point: more than a tick or a UI-thread stall */
const START_AHEAD = 1;
/** a scheduled start needs this much time (s) to reach the audio thread */
const MIN_LEAD = 0.06;
/** Aggressive: the bass swap is scheduled this far (s) ahead on the audio clock, more than a long UI-thread stall */
const SWAP_AHEAD = 1.5;
/** the tick interval (s) */
const TICK = 0.1;

export class Automix {
  enabled = false;
  settings: AutomixSettings = Automix.loadSettings();
  /** the planned (or running) blend out of the playing deck, in its track time — drawn on the waveforms */
  plan: (MixPlan & { deck: number; next: string }) | null = null;
  private planKey = '';
  private transition: { from: Deck; to: Deck; start: number; end: number; startX: number; lows: [number, number]; swapped: boolean; swapAt: number | null; slamAt: number | null; alignFrom: number | null; alignBeats: number } | null = null;
  private loading = false;
  /** per deck: the queue item Automix loaded there (to notice the DJ replacing it) */
  private cued: (string | null)[] = [null, null];
  private timer: number | null = null;
  /** per deck: Loop Lab layer to play when that deck comes in */
  private layers: (string | null)[] = [null, null];
  private layerSrc: AudioBufferSourceNode | null = null;
  onChange: (() => void) | null = null;

  constructor(private app: App) {}

  static loadSettings(): AutomixSettings {
    try {
      return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<AutomixSettings>) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  setSettings(patch: Partial<AutomixSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.planKey = ''; // re-plan with the new blend
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* storage unavailable */
    }
    this.onChange?.();
  }

  /** Where to mix out of `from` (cached per track and settings). */
  private planFor(from: Deck, to: Deck): MixPlan & { deck: number; next: string } {
    const s = this.settings;
    const bpm = from.grid?.bpm ?? 0;
    const len = s.style === 'layer' && bpm > 0 ? (s.blendBars * 240) / bpm : s.fadeSeconds * Math.abs(from.tempoFactor);
    const key = `${from.track?.id}|${to.track?.id}|${s.style}|${len.toFixed(2)}|${from.grid?.bpm}|${to.grid?.bpm}|${from.grid?.firstBeat}|${s.energy}|${to.grid?.firstBeat}|${s.energy === 'aggressive' && !to.waveform}`;
    const aggressive = s.energy === 'aggressive' && from.grid && to.grid;
    // Aggressive mixes mid-track: seeked past the plan by more than a beat, re-plan onto the next phrase
    const late = aggressive && this.plan && !to.playing && from.time > this.plan.start + 60 / bpm;
    if (key !== this.planKey || !this.plan || late) {
      const sections = from.grid && from.waveform ? detectSections(from.waveform, from.grid, from.duration) : [];
      let p = planMixOut(from.duration, from.grid, sections, len);
      if (aggressive) {
        const toSections = to.waveform ? detectSections(to.waveform, to.grid!, to.duration) : [];
        p = planAggressive({ duration: from.duration, grid: from.grid!, sections }, { duration: to.duration, grid: to.grid!, sections: toSections }, len, from.time, from.effectiveBpm);
        if (!to.playing && p.cueIn !== undefined) to.seek(p.cueIn); // its drop lands on the swap
      }
      this.plan = { ...p, deck: from.index, next: to.track?.title ?? '' };
      this.planKey = key;
    }
    return this.plan;
  }
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on && this.timer === null) this.timer = window.setInterval(() => this.safeTick(), TICK * 1000);
    if (!on && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
      this.finishTransition();
      this.plan = null;
      this.stopLayer();
    }
    if (on) this.safeTick();
    this.onChange?.();
  }

  /** a failing tick (e.g. storage errors) must not become an unhandled rejection every 100 ms */
  private safeTick(): void {
    this.tick().catch((e: unknown) => console.error('Automix:', e));
  }

  /**
   * Start a fresh mix of the queue: with both decks stopped, the first track goes on deck A
   * and the second on deck B, then Automix plays A and alternates from there. If a deck is
   * playing, the first queued track goes on the other deck and the mix continues from it.
   */
  async startQueue(): Promise<boolean> {
    const [a, b] = this.app.engine.decks;
    while (this.loading) await new Promise((r) => setTimeout(r, 50)); // a load the timer started
    this.finishTransition(); // a new set mid-blend: land the blend cleanly first
    this.plan = null;
    this.planKey = '';
    if (!a.playing && !b.playing) {
      this.layers = [null, null];
      if (!(await this.loadNext(a))) return false;
      await this.loadNext(b);
      this.app.engine.setCrossfader(0);
    } else {
      // the deck that is not on air (with both playing: the side the crossfader is away from)
      const free = a.playing && b.playing ? (this.app.engine.crossfader <= 0.5 ? b : a) : a.playing ? b : a;
      this.layers[1 - free.index] = null;
      // Automix switched off and on again: the free deck still holds the track it took from the queue, unplayed
      const q = this.app.library.playlist(AUTOMIX_ID);
      const cued = !free.playing && free.time < free.duration - 1 && q && isLastTaken(q.trackIds, q.cursor ?? 0, free.track?.id);
      if (!cued) {
        this.layers[free.index] = null;
        if (!(await this.loadNext(free))) return false;
      }
    }
    this.setEnabled(true);
    return true;
  }

  private queueLength(): number {
    return this.app.library.queueRemaining(AUTOMIX_ID);
  }

  /** End a running blend now: incoming deck fully in, outgoing stopped, EQ restored. */
  private finishTransition(): void {
    const tr = this.transition;
    if (!tr) return;
    const eng = this.app.engine;
    eng.setCrossfader(tr.to.index === 0 ? 0 : 1);
    tr.from.pause();
    for (const i of [0, 1]) eng.strips[i].set('low', tr.lows[i]);
    this.transition = null;
    this.plan = null;
    this.planKey = '';
    this.app.onControl?.();
  }

  /** Load the next queued track on `deck`, cue it at its first beat. Layers on the way are kept for the transition. */
  private async loadNext(deck: Deck): Promise<boolean> {
    if (this.loading) return false;
    this.loading = true;
    let layer: string | null = null;
    try {
      while (this.queueLength() > 0) {
        const id = await this.app.library.nextInQueue(AUTOMIX_ID);
        if (!id) break;
        if (id.startsWith(LOOP_PREFIX)) {
          layer = id.slice(LOOP_PREFIX.length);
          continue;
        }
        let ok: boolean;
        try {
          ok = await this.app.loadTrack(deck.index, id);
        } catch (e) {
          // not a bad file (those return false): stop Automix rather than run through the whole queue, one item per tick
          this.app.toast(`Automix stopped: could not load the next track: ${(e as Error).message}`, true);
          this.setEnabled(false);
          return false;
        }
        if (ok) {
          this.cued[deck.index] = id;
          // cue on the downbeat where the music starts (a hand-edited grid's first beat may be bars before it; never off its downbeats)
          if (deck.grid) deck.seek(deck.waveform ? anchorBars(deck.grid, firstSound(deck.waveform)).firstBeat : deck.grid.firstBeat);
          this.layers[deck.index] = layer;
          return true;
        }
      }
      return false;
    } finally {
      this.loading = false;
    }
  }

  /** Play a Loop Lab loop on top of the mix, at the lead deck's tempo, starting on its next bar. */
  private async startLayer(loopId: string, lead: Deck, blendSec: number): Promise<void> {
    const def = findLoop(loopId);
    if (!def || def.bpm <= 0) return;
    let buf: AudioBuffer;
    try {
      buf = await this.app.looplab.buffer(loopId);
    } catch {
      return; // a missing layer must not stop the mix
    }
    if (!this.enabled) return; // Automix was switched off while the loop rendered
    const eng = this.app.engine;
    const ctx = eng.ctx;
    const bpm = lead.effectiveBpm > 0 ? lead.effectiveBpm : def.bpm;
    let delay = 0;
    if (lead.grid && lead.playing) {
      const bar = Math.ceil(beatAt(lead.grid, lead.time) / 4) * 4;
      delay = Math.max(0, (timeOfBeat(lead.grid, bar) - lead.time) / Math.max(0.01, lead.tempoFactor));
    }
    // shortcut: rate-based tempo match (pitch moves with tempo); fine for the unpitched drum loops Auto-set picks
    this.stopLayer();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = syncTempo(def.bpm, bpm); // half / double time like a deck: a 160 loop under an 80 song stays at 160
    const gain = ctx.createGain();
    const barSec = (4 * 60) / bpm;
    const t0 = ctx.currentTime + delay;
    const end = t0 + blendSec + LAYER_TAIL_BARS * barSec;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.setValueAtTime(LAYER_GAIN, t0);
    gain.gain.setValueAtTime(LAYER_GAIN, end - barSec);
    gain.gain.linearRampToValueAtTime(0, end);
    src.connect(gain).connect(eng.masterBus);
    src.start(t0);
    src.stop(end + 0.05);
    src.onended = () => {
      gain.disconnect();
      if (this.layerSrc === src) this.layerSrc = null;
    };
    this.layerSrc = src;
  }

  /** start the layer queued for `deck` (if any), synced to `lead` */
  private playLayer(deck: Deck, lead: Deck, blendSec = 0): void {
    const id = this.layers[deck.index];
    this.layers[deck.index] = null;
    if (id) void this.startLayer(id, lead, blendSec);
  }

  private stopLayer(): void {
    try {
      this.layerSrc?.stop();
    } catch {
      /* not started yet */
    }
    this.layerSrc = null;
  }

  private async tick(): Promise<void> {
    if (!this.enabled || this.loading) return;
    const eng = this.app.engine;
    const [a, b] = eng.decks;

    if (this.transition) {
      const tr = this.transition;
      const { from, to, start, end, startX, lows } = tr;
      // progress follows the outgoing track's own time, so the blend stays on its phrases
      const t = Math.min(1, Math.max(0, (from.time - start) / Math.max(0.1, end - start)));
      const target = to.index === 0 ? 0 : 1;
      if (tr.alignFrom !== null && eng.ctx.currentTime >= tr.alignFrom) {
        // first onto the outgoing deck's bars / phrases (one seek while the incoming deck is still faded down), then the phase
        to.alignPhase(from, tr.alignBeats); // no-op once within 2 ms
        tr.alignBeats = 1;
        if (eng.ctx.currentTime > tr.alignFrom + 2) tr.alignFrom = null;
      }
      // after the slam (scheduled on the audio clock) the fader stays on the incoming side
      const now = eng.ctx.currentTime;
      if (tr.slamAt !== null && now >= tr.slamAt) eng.setCrossfader(target);
      else if (tr.slamAt === null || now + TICK < tr.slamAt) {
        // glide to where the blend will be at the next tick (no glide may run into the slam)
        const next = (from.time + TICK * Math.abs(from.tempoFactor) - start) / Math.max(0.1, end - start);
        eng.glideCrossfader(startX + (target - startX) * blendPosition(next, this.settings.style, tr.swapAt === null ? 'calm' : 'aggressive'), TICK);
      }
      if (tr.swapAt !== null && !tr.swapped) {
        // Aggressive: swap on the planned downbeat (the incoming drop); a timer, as the 100 ms tick would land late
        // the EQ acts on what is heard: count to the swap in heard time (the key shifter delays a deck by up to ~40 ms)
        const wait = (tr.swapAt - from.audibleTimeAt(eng.ctx.currentTime)) / Math.max(0.01, Math.abs(from.tempoFactor));
        if (wait < SWAP_AHEAD) {
          tr.swapped = true;
          // the bass swap on the audio clock: a timer lands late when the UI thread is busy (measured 0.6 s with the visuals in software GL)
          const at = eng.ctx.currentTime + Math.max(0, wait);
          eng.strips[from.index].set('low', 0, at);
          eng.strips[to.index].set('low', lows[to.index], at);
          // the crossfader slam with it (an abandoned blend moves the fader now, which cancels it)
          eng.setCrossfader(target, at);
          tr.slamAt = at;
        }
      }
      // bass swap halfway, like a DJ: never two kick drums / bass lines at full level at once
      if (tr.swapAt === null && t >= 0.5 && !tr.swapped) {
        tr.swapped = true;
        eng.strips[from.index].set('low', 0);
        eng.strips[to.index].set('low', lows[to.index]);
      }
      this.app.onControl?.();
      if (!to.playing) {
        // the DJ stopped the incoming track: abandon the blend, the outgoing one carries on
        eng.setCrossfader(from.index === 0 ? 0 : 1, eng.ctx.currentTime);
        for (const i of [0, 1]) eng.strips[i].set('low', lows[i]);
        this.transition = null;
        this.plan = null;
        this.planKey = '';
        return;
      }
      if (t >= 1 || !from.playing) {
        this.finishTransition();
        // the blend ends before the track does: mark the rest as played, or a later tick would mix back into it
        from.seek(from.duration);
        // the finished deck gets the next track right away, so it is clear what plays next
        if (this.queueLength() > 0) await this.loadNext(from);
      }
      return;
    }

    const playing = eng.decks.filter((d) => d.playing);
    if (playing.length === 0) {
      // start the mix
      const deck = a.loaded && a.time < a.duration - 1 ? a : b.loaded && b.time < b.duration - 1 ? b : null;
      const target = deck ?? a;
      if (!deck && !(await this.loadNext(target))) {
        if (!this.enabled) return; // stopped by a load error (already said)
        this.app.toast('Automix: end of the queue. Add tracks, build an Auto-set, or press "From the top".');
        this.setEnabled(false);
        return;
      }
      if (!this.enabled) return; // switched off while the track loaded
      eng.setCrossfader(target.index === 0 ? 0 : 1);
      eng.strips[target.index].set('volume', Math.max(eng.strips[target.index].values.volume, 0.8));
      target.play();
      this.playLayer(target, target);
      this.app.onControl?.();
      return;
    }

    // with both decks running, the one on air is the side the crossfader is on
    const from = playing.length > 1 ? eng.decks[eng.crossfader <= 0.5 ? 0 : 1] : playing[0];
    const to = eng.otherDeck(from);
    const cued = this.cued[to.index];
    if (cued && to.track && to.track.id !== cued) {
      // the DJ loaded something else onto the waiting deck: it plays next, the queued track it replaced right after it
      this.cued[to.index] = null;
      const q = this.app.library.playlist(AUTOMIX_ID);
      if (q && isLastTaken(q.trackIds, q.cursor ?? 0, cued)) await this.app.library.setCursor(AUTOMIX_ID, (q.cursor ?? 0) - 1);
    } else if (cued && to.track?.id === cued && !to.playing && to.time < to.duration - 1) {
      // the DJ removed the cued track from the queue (or the library), or moved it later: cue what is next instead
      const q = this.app.library.playlist(AUTOMIX_ID);
      if (q && !isLastTaken(q.trackIds, q.cursor ?? 0, cued)) {
        this.cued[to.index] = null;
        this.plan = null;
        this.planKey = '';
        if (!(this.queueLength() > 0 && (await this.loadNext(to)))) to.unload();
        return;
      }
    }
    if (!to.loaded || to.time >= to.duration - 1) {
      this.plan = null;
      if (this.queueLength() > 0) await this.loadNext(to);
      return;
    }
    const plan = this.planFor(from, to);
    // the DJ started the other deck by hand: blend into it now instead of leaving it silent
    const manual = to.playing;
    const tf = Math.max(0.01, Math.abs(from.tempoFactor));
    // start the incoming deck on the audio clock, scheduled a moment ahead: on the 100 ms tick it came in up to a tick late, mid-kick
    if (!manual && from.time < plan.start - START_AHEAD * tf) return;
    // started by hand: blend now, over the planned length; started late (seeked past the plan): blend over what is left, at least 4 s
    const start = manual ? from.time : Math.max(plan.start, from.time);
    const end = Math.min(from.duration, manual ? start + (plan.end - plan.start) : Math.max(plan.end, start + 4));
    this.plan = { ...plan, start, end, deck: from.index, next: plan.next };
    if (!manual) {
      const fk = from.effectiveKey;
      if (to.grid && from.grid) {
        to.synced = true;
        to.followTempo(from);
      }
      // key before the start: the key shifter's delay is part of the start time
      if (this.settings.harmonic && fk && to.key && keyMatch(keyName(fk), keyName(to.key)) < 0.8) {
        to.setKeyLock(true);
        to.setKeyShift(harmonicShift(to.key, fk));
      }
      eng.strips[to.index].set('volume', Math.max(eng.strips[to.index].values.volume, 0.8));
      if (to.grid && from.grid) {
        const now = eng.ctx.currentTime;
        const at = now + Math.max(MIN_LEAD, (plan.start - from.audibleTimeAt(now)) / tf);
        // its cue (first beat, or Aggressive's cueIn) meets the plan start; late by d beats, it starts d beats in (× half / double time)
        const ratio = syncRatio(to.grid.bpm, from.effectiveBpm);
        to.playAt(at, followerStart(from.grid, lateCue(from.grid, plan.start, from.audibleTimeAt(at), ratio), from.audibleTimeAt(at), to.grid, to.time, ratio));
      } else to.play();
    }
    // started by hand without SYNC: beat-match it (the blend runs ~30 s); the phase once the worklet reports the new tempo and key-shifter delay
    const align = manual && to.grid && from.grid;
    if (align && !to.synced) {
      to.synced = true;
      to.followTempo(from);
    }
    const lows: [number, number] = [eng.strips[0].values.low, eng.strips[1].values.low];
    eng.strips[to.index].set('low', 0); // incoming bass stays out until the swap
    // a planned swap only when it falls inside this blend (not after a manual start or a late seek)
    const swapAt = !manual && plan.swapAt !== undefined && plan.swapAt > start && plan.swapAt <= end ? plan.swapAt : null;
    // a skip lands on the outgoing deck's phrase when the incoming one just started from its top, else on its bars
    const alignBeats = align && beatAt(to.grid!, to.time) < 32 ? 32 : 4;
    this.transition = { from, to, start, end, startX: eng.crossfader, lows, swapped: false, swapAt, slamAt: null, alignFrom: align ? eng.ctx.currentTime + 0.3 : null, alignBeats };
    const blendSec = (end - start) / Math.max(0.01, Math.abs(from.tempoFactor));
    if (!this.layers[to.index] && this.settings.loopEveryMix) this.layers[to.index] = this.everyMixLoop(to, from);
    this.playLayer(to, from, blendSec);
  }

  /** a drum loop (no key, so it never clashes) of the incoming or outgoing track's genre */
  private everyMixLoop(to: Deck, from: Deck): string | null {
    const lib = this.app.library;
    const path = (d: Deck) => (d.track ? (lib.tracks.get(d.track.id)?.path ?? '') : '');
    const loops = loopsFor(genreOf(path(to)) ?? genreOf(path(from)), undefined).filter((l) => !l.key);
    return loops.length ? loops[Math.floor(Math.random() * loops.length)].id : null;
  }
}
