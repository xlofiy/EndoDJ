/**
 * Application glue: connects the audio engine, library, analysis worker and MIDI controller,
 * and dispatches control events (from MIDI, keyboard or screen) to the right action.
 */
import AnalysisWorker from '../audio/analysis-worker.ts?worker';
import type { AnalysisRequest, AnalysisResponse } from '../audio/analysis-worker';
import { AudioEngine } from '../audio/engine';
import type { Deck } from '../audio/deck';
import { EFFECT_TYPES, type EffectType } from '../audio/effects';
import type { FxTarget } from '../audio/engine';
import { Library } from '../library/library';
import type { TrackRecord } from '../library/db';
import { MidiController } from '../midi/midi';
import type { ControlEvent } from '../midi/mapping';
import { Automix } from './automix';
import { LoopLab } from '../loops/looplab';
import { withNameHint } from '../loops/catalog';
import { parseKey } from '../audio/key';
import { extractArtwork, extractTags, type Artwork, type Tags } from '../library/artwork';
import { autoGainDb } from '../audio/loudness';
import { anchorBars, downbeatAt, nudgeGrid, reanchorStored, trimDbToKnob } from '../audio/mixmath';
import { firstSound } from '../audio/waveform';
import { Sampler } from './sampler';
import { LOOP_PREFIX } from './suggest';

export const BEATLOOP_PAD_SIZES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
export const BEATJUMP_PAD_SIZES = [-1, 1, -2, 2, -4, 4, -8, 8];
/** deck effects (they act on the deck's playback, not on its sound) */
export type DeckFx = 'roll' | 'brake' | 'backspin';
export const DECK_FX_NAMES: Record<DeckFx, string> = { roll: 'Roll', brake: 'Brake', backspin: 'Backspin' };
/** Pad FX mode: effect + beat length per pad (all other effects are in the FX unit) */
export const PADFX: [EffectType | DeckFx, number][] = [
  ['echo', 0.5],
  ['pingpong', 0.75],
  ['reverb', 1],
  ['flanger', 2],
  ['roll', 0.5],
  ['roll', 0.25],
  ['brake', 2],
  ['backspin', 2],
];

export class App {
  engine!: AudioEngine;
  library!: Library;
  midi = new MidiController();
  automix!: Automix;
  sampler!: Sampler;
  looplab!: LoopLab;
  private worker = new AnalysisWorker();
  private nextJob = 1;
  private jobs = new Map<number, (r: AnalysisResponse) => void>();
  private loggedPlay: (string | null)[] = [null, null];
  private loadSeq = [0, 0];

  /** library selection, used by the controller's browse encoder and LOAD buttons */
  selectedTrackId: string | null = null;
  /** registered by the UI so the browse encoder can move the selection */
  onBrowse: ((delta: number) => void) | null = null;
  onToast: ((msg: string, error?: boolean) => void) | null = null;
  /** generic "something changed" hook for the UI (e.g. after MIDI moved a knob) */
  onControl: (() => void) | null = null;

  async init(): Promise<void> {
    this.engine = await AudioEngine.create();
    this.library = await Library.open();
    await this.library.restoreHandles();
    this.automix = new Automix(this);
    this.sampler = new Sampler(this.engine);
    this.looplab = new LoopLab(this.engine);
    this.worker.onmessage = (e: MessageEvent<AnalysisResponse>) => {
      const cb = this.jobs.get(e.data.id);
      this.jobs.delete(e.data.id);
      cb?.(e.data);
    };
    this.worker.onerror = (e) => this.toast(`Analysis failed: ${e.message}`, true);

    for (const deck of this.engine.decks) {
      deck.onCuesChanged = (d) => {
        if (d.track) void this.library.update(d.track.id, d.serialize());
      };
      deck.on(() => {
        const id = deck.track?.id ?? null;
        if (deck.playing && id && this.loggedPlay[deck.index] !== id) {
          this.loggedPlay[deck.index] = id;
          void this.library.logPlay(id, deck.index);
        }
        this.updateLeds(deck);
      });
    }

    this.midi.onEvent = (e) => this.handleControl(e);
    await this.midi.init();
    // analyse new tracks automatically (no-op while a pass is running; it picks them up)
    this.library.on(() => void this.analyseLibrary());
    void this.analyseLibrary();
  }

  toast(msg: string, error = false): void {
    this.onToast?.(msg, error);
  }

  // ------------------------------------------------------------------ loading & analysis

  analyse(buffer: AudioBuffer, skipBpm: boolean, skipKey: boolean): Promise<AnalysisResponse> {
    const id = this.nextJob++;
    const channels: Float32Array[] = [];
    for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c).slice());
    const req: AnalysisRequest = { id, channels, sampleRate: buffer.sampleRate, skipBpm, skipKey };
    return new Promise((resolve, reject) => {
      this.jobs.set(id, (r) => (r.error ? reject(new Error(r.error)) : resolve(r)));
      this.worker.postMessage(req, channels.map((c) => c.buffer));
    });
  }

  /** Decode a track and pull out its embedded cover art (read before decoding detaches the bytes). */
  async decodeWithArt(trackId: string): Promise<{ buffer: AudioBuffer; art: Artwork | null; tags: Tags }> {
    const file = await this.library.getFile(trackId);
    const data = await file.arrayBuffer();
    const bytes = new Uint8Array(data);
    const found = extractArtwork(bytes);
    const art = found ? { mime: found.mime, data: found.data.slice() } : null;
    const tags = extractTags(bytes); // read before decoding detaches the bytes
    return { buffer: await this.engine.ctx.decodeAudioData(data), art, tags };
  }

  /** Auto-gain: level tracks to the same loudness with the deck's TRIM (Settings → Audio). */
  autoGain = (() => {
    try {
      return localStorage.getItem('endodj.autogain') !== '0';
    } catch {
      return true;
    }
  })();

  setAutoGain(on: boolean): void {
    this.autoGain = on;
    try {
      localStorage.setItem('endodj.autogain', on ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  }

  private applyAutoGain(deckIndex: number, loudness: number | null | undefined): void {
    if (!this.autoGain || loudness === null || loudness === undefined) return;
    this.engine.strips[deckIndex].set('trim', trimDbToKnob(autoGainDb(loudness)));
    this.onControl?.();
  }

  /** what analysis learned beyond BPM / key: loudness, and title / artist from the tags */
  private extraPatch(rec: TrackRecord, loudness: number | null, tags: Tags): Partial<TrackRecord> {
    const patch: Partial<TrackRecord> = { loudness, tagged: true };
    if (!rec.tagged) {
      if (tags.title) patch.title = tags.title;
      if (tags.artist) patch.artist = tags.artist;
    }
    return patch;
  }

  async loadTrack(deckIndex: number, trackId: string): Promise<boolean> {
    if (trackId.startsWith(LOOP_PREFIX)) return this.loadLoop(deckIndex, trackId.slice(LOOP_PREFIX.length));
    const deck = this.engine.decks[deckIndex];
    const rec = this.library.tracks.get(trackId);
    if (!rec) return false;
    const seq = ++this.loadSeq[deckIndex];
    const ejects = deck.ejects;
    const current = () => seq === this.loadSeq[deckIndex] && ejects === deck.ejects; // not replaced or ejected meanwhile
    let buffer: AudioBuffer;
    let art: Artwork | null;
    let tags: Tags;
    try {
      ({ buffer, art, tags } = await this.decodeWithArt(trackId));
    } catch (e) {
      this.toast(`Could not load "${rec.title}": ${(e as Error).message}`, true);
      return false;
    }
    if (!current()) return false;
    // loading onto a playing deck replaces its track (it keeps playing until the new one is ready)
    if (deck.playing) deck.pause();
    const fromTags = !rec.tagged;
    deck.load({ id: rec.id, title: (fromTags && tags.title) || rec.title, artist: (fromTags && tags.artist) || rec.artist }, buffer, {
      cuePoint: rec.cuePoint,
      hotcues: rec.hotcues,
      savedLoops: rec.savedLoops,
    });
    this.loggedPlay[deckIndex] = null;
    const loudnessKnown = rec.loudness !== undefined;
    this.applyAutoGain(deckIndex, rec.loudness);
    if (art) {
      void coverBitmap(art).then((bmp) => {
        if (current()) deck.setArtwork(bmp);
        else bmp?.close();
      });
    }
    // read once: background analysis may fill in rec.bpm while we wait below
    const bpmKnown = rec.bpm > 0;
    if (bpmKnown) deck.setAnalysis({ bpm: rec.bpm, firstBeat: rec.firstBeat }, null);
    const keyKnown = rec.key !== undefined;
    if (keyKnown) deck.setKey(parseKey(rec.key));
    let res: AnalysisResponse;
    try {
      res = await this.analyse(buffer, bpmKnown, keyKnown);
    } catch (e) {
      this.toast(`Could not analyse "${rec.title}": ${(e as Error).message}`, true);
      return true; // the track is loaded and plays, just without a new grid / waveform
    }
    if (!current()) return true;
    deck.setAnalysis(bpmKnown ? null : { bpm: res.bpm, firstBeat: res.firstBeat }, res.waveform);
    const patch: Parameters<Library['update']>[1] = { duration: buffer.duration, ...this.extraPatch(rec, res.loudness, tags) };
    // a grid stored before analyses counted bars from the first sound: re-anchor once (unless edited meanwhile)
    const now = this.library.tracks.get(trackId);
    if (bpmKnown && now && !now.anchored && deck.grid && deck.grid.firstBeat === now.firstBeat && deck.grid.bpm === now.bpm) {
      const g = res.waveform ? reanchorStored(deck.grid, firstSound(res.waveform), !!now.gridEdited, now.bpmConfidence === 1) : null;
      if (g) {
        deck.setAnalysis(g, null);
        patch.firstBeat = g.firstBeat;
      }
      patch.anchored = true;
    }
    // edited grids saved before setGrid anchored them count phrases from the track's first bar: move them by whole bars
    if (bpmKnown && now?.gridEdited && res.waveform && deck.grid && deck.grid.firstBeat === now.firstBeat && deck.grid.bpm === now.bpm) {
      const g = anchorBars(deck.grid, firstSound(res.waveform));
      if (g !== deck.grid) {
        deck.setAnalysis(g, null);
        patch.firstBeat = g.firstBeat;
      }
    }
    if (!loudnessKnown) this.applyAutoGain(deckIndex, res.loudness);
    if (!keyKnown) {
      patch.key = res.key ?? '';
      deck.setKey(parseKey(res.key));
    }
    if (!bpmKnown && res.bpm > 0) {
      res.bpm = withNameHint(res.bpm, rec.fileName);
      deck.setAnalysis({ bpm: res.bpm, firstBeat: res.firstBeat }, null);
      patch.bpm = res.bpm;
      patch.firstBeat = res.firstBeat;
      patch.bpmConfidence = res.confidence;
      patch.anchored = true;
    }
    await this.library.update(trackId, patch);
    this.engine.fx.updateParams();
    return true;
  }

  private analysing = false;
  /** tracks analysed (or failed) this session, so a track is never retried in a loop */
  private analysed = new Set<string>();
  /** analysis progress for the UI: done / total, done === total when finished */
  onAnalysis: ((done: number, total: number) => void) | null = null;

  /**
   * Background analysis: BPM, key and length of every track that is missing them, one at a
   * time. Runs at start-up and whenever tracks are added; picks up tracks added meanwhile.
   */
  async analyseLibrary(): Promise<void> {
    if (this.analysing) return;
    this.analysing = true;
    let done = 0;
    try {
      for (;;) {
        const needs = (r: TrackRecord) => r.bpm <= 0 || r.key === undefined || !r.duration || r.loudness === undefined || !r.tagged;
        const t = [...this.library.tracks.values()].find((r) => needs(r) && !this.analysed.has(r.id) && this.library.isAvailable(r.id));
        if (!t) break;
        this.analysed.add(t.id);
        const left = [...this.library.tracks.values()].filter((r) => needs(r) && !this.analysed.has(r.id)).length;
        this.onAnalysis?.(done, done + left + 1);
        try {
          const { buffer: buf, tags } = await this.decodeWithArt(t.id);
          const needBpm = t.bpm <= 0;
          const res = await this.analyse(buf, !needBpm, t.key !== undefined);
          const patch: Parameters<Library['update']>[1] = { duration: buf.duration, ...this.extraPatch(t, res.loudness, tags) };
          if (needBpm) {
            patch.bpm = withNameHint(res.bpm, t.fileName);
            patch.firstBeat = res.firstBeat;
            patch.bpmConfidence = res.confidence;
            patch.anchored = true;
          }
          if (t.key === undefined) patch.key = res.key ?? '';
          await this.library.update(t.id, patch);
        } catch (e) {
          console.warn('analysis failed for', t.fileName, e);
        }
        done++;
      }
    } finally {
      this.analysing = false;
      this.onAnalysis?.(done, done);
    }
  }

  /**
   * Load a Loop Lab sound onto a deck. Beat loops get their exact grid, loop over their
   * full length, and tempo/phase-sync to the other deck when it is playing.
   */
  async loadLoop(deckIndex: number, loopId: string): Promise<boolean> {
    const deck = this.engine.decks[deckIndex];
    const def = this.looplab.def(loopId);
    if (!def) return false;
    const seq = ++this.loadSeq[deckIndex];
    const ejects = deck.ejects;
    const current = () => seq === this.loadSeq[deckIndex] && ejects === deck.ejects;
    let buffer: AudioBuffer;
    try {
      buffer = await this.looplab.buffer(loopId);
    } catch (e) {
      this.toast(`Could not load "${def.name}": ${(e as Error).message}`, true);
      return false;
    }
    if (!current()) return false;
    if (deck.playing) deck.pause();
    deck.load({ id: LOOP_PREFIX + loopId, title: def.name, artist: `${def.genre} · Loop Lab` }, buffer);
    this.loggedPlay[deckIndex] = null;
    deck.setKey(parseKey(def.key));
    const other = this.engine.otherDeck(deck);
    if (def.bpm > 0) {
      deck.setAnalysis({ bpm: def.bpm, firstBeat: 0 }, null);
      deck.beatloop(def.bars * 4);
      // auto-adjust: match the playing deck's BPM and phase…
      if (other.playing && other.grid) deck.syncTo(other);
    }
    // …and its key (key lock on, so tempo and key stay independent)
    if (other.playing && deck.key && other.effectiveKey) deck.keySyncTo(other);
    const res = await this.analyse(buffer, true, true).catch(() => null);
    if (res && current()) deck.setAnalysis(null, res.waveform);
    this.engine.fx.updateParams();
    return true;
  }

  async loopToSampler(slot: number, loopId: string): Promise<boolean> {
    const def = this.looplab.def(loopId);
    if (!def) return false;
    try {
      this.sampler.setBuffer(slot, def.name, await this.looplab.buffer(loopId));
      return true;
    } catch (e) {
      this.toast(`Could not load "${def.name}": ${(e as Error).message}`, true);
      return false;
    }
  }

  /** Correct a deck's BPM (e.g. halve/double) and store it. */
  /** Set an exact BPM (typed, tapped, ½ / ×2), keeping the downbeat where it is. */
  async setDeckBpm(deck: Deck, bpm: number): Promise<void> {
    if (!deck.track || !(bpm >= 40 && bpm <= 300)) return;
    await this.setGrid(deck, nudgeGrid({ bpm, firstBeat: 0 }, deck.grid?.firstBeat ?? 0));
  }

  /** Move the beat grid by `sec` (fine-tuning when the lines sit before / after the kicks). */
  async nudgeGrid(deck: Deck, sec: number): Promise<void> {
    if (deck.grid) await this.setGrid(deck, nudgeGrid(deck.grid, sec));
  }

  private async setGrid(deck: Deck, grid: { bpm: number; firstBeat: number }): Promise<void> {
    if (!deck.track) return;
    if (deck.waveform) grid = anchorBars(grid, firstSound(deck.waveform)); // phrases from the music's start, not the first bar
    deck.setAnalysis(grid, null);
    this.engine.fx.updateParams();
    if (this.library.tracks.has(deck.track.id)) await this.library.update(deck.track.id, { bpm: grid.bpm, firstBeat: grid.firstBeat, bpmConfidence: 1, gridEdited: true });
  }

  /** Move the beat grid so that a beat falls on the current play position. */
  /** Put a downbeat (bar line) at the playhead. */
  async setGridHere(deck: Deck): Promise<void> {
    if (deck.grid) await this.setGrid(deck, downbeatAt(deck.grid.bpm, deck.time));
  }

  // ------------------------------------------------------------------ control dispatch

  private updateLeds(deck: Deck): void {
    const n = deck.index + 1;
    this.midi.setLed(`deck${n}.play`, deck.playing);
    this.midi.setLed(`deck${n}.cue`, deck.loaded && Math.abs(deck.time - deck.cuePoint) < 0.02);
    this.midi.setLed(`deck${n}.sync`, deck.synced);
    deck.hotcues.forEach((h, i) => this.midi.setLed(`deck${n}.hotcue${i + 1}`, h !== null));
  }

  /** headphone mix to return to when MASTER CUE is switched off (null = MASTER CUE off) */
  private masterCueMix: number | null = null;
  private padFxSaved: { type: EffectType; target: FxTarget; beats: number; enabled: boolean; pad: number } | null = null;

  /** Pad FX (FLX2 pad mode): hold a pad for an effect on that deck; release restores your FX settings. */
  private padRoll: { deck: Deck; pad: number } | null = null;

  private padFxDown(deckIndex: number, pad: number): void {
    const fx = this.engine.fx;
    const [type, beats] = PADFX[pad] ?? PADFX[0];
    const deck = this.engine.decks[deckIndex];
    const beatSec = deck.effectiveBpm > 0 ? 60 / deck.effectiveBpm : 0.5;
    if (type === 'brake') return deck.brake(beats * beatSec);
    if (type === 'backspin') return deck.backspin(beats * beatSec);
    if (type === 'roll') {
      this.padRoll = { deck, pad };
      return deck.roll(beats);
    }
    if (!this.padFxSaved) this.padFxSaved = { type: fx.type, target: fx.target, beats: fx.beats, enabled: fx.enabled, pad };
    this.padFxSaved.pad = pad;
    const target: FxTarget = deckIndex === 0 ? 'deck1' : 'deck2';
    if (fx.target !== target) fx.setTarget(target);
    if (fx.type !== type) fx.setType(type);
    fx.setBeats(beats);
    fx.setEnabled(true);
  }

  private padFxUp(pad: number): void {
    if (this.padRoll?.pad === pad) {
      this.padRoll.deck.roll(null);
      this.padRoll = null;
    }
    const saved = this.padFxSaved;
    if (!saved || saved.pad !== pad) return;
    this.padFxSaved = null;
    const fx = this.engine.fx;
    fx.setEnabled(false);
    if (fx.target !== saved.target) fx.setTarget(saved.target);
    if (fx.type !== saved.type) fx.setType(saved.type);
    fx.setBeats(saved.beats);
    fx.setEnabled(saved.enabled);
  }

  /** Load the library selection onto the deck that is not playing (BROWSE push). */
  loadSelectedToFreeDeck(): void {
    if (!this.selectedTrackId) return;
    const free = this.engine.decks.find((d) => !d.playing);
    if (free) void this.loadTrack(free.index, this.selectedTrackId);
  }

  handleControl(e: ControlEvent): void {
    const [scope, action] = e.control.split('.');
    const press = e.kind === 'button' && e.value === 1;
    const release = e.kind === 'button' && e.value === 0;
    const eng = this.engine;

    if (scope === 'deck1' || scope === 'deck2') {
      const di = scope === 'deck1' ? 0 : 1;
      const deck = eng.decks[di];
      const strip = eng.strips[di];
      const num = (prefix: string) => parseInt(action.slice(prefix.length), 10) - 1;

      if (action.startsWith('hotcueClear')) {
        if (press) deck.clearHotcue(num('hotcueClear'));
      } else if (action.startsWith('hotcue')) {
        if (press) deck.hotcueDown(num('hotcue'));
        else if (release) deck.hotcueUp(num('hotcue'));
      } else if (action.startsWith('savedloopClear')) {
        if (press) deck.clearSavedLoop(num('savedloopClear'));
      } else if (action.startsWith('savedloop')) {
        if (press) deck.savedLoop(num('savedloop'));
      } else if (action.startsWith('beatloop')) {
        if (press) deck.beatloop(BEATLOOP_PAD_SIZES[num('beatloop')] ?? 4);
      } else if (action.startsWith('beatjump')) {
        if (press) deck.beatjump(BEATJUMP_PAD_SIZES[num('beatjump')] ?? 1);
      } else if (action.startsWith('samplerStop')) {
        if (press) this.sampler.stop(num('samplerStop'));
      } else if (action.startsWith('sampler')) {
        if (press) this.sampler.trigger(num('sampler'));
      } else if (action.startsWith('padfx')) {
        if (press) this.padFxDown(di, num('padfx'));
        else if (release) this.padFxUp(num('padfx'));
      } else {
        switch (action) {
          case 'play':
            if (press) deck.togglePlay();
            break;
          case 'cue':
            if (press) deck.cueDown();
            else if (release) deck.cueUp();
            break;
          case 'sync':
            if (press) {
              if (!deck.syncTo(eng.otherDeck(deck))) this.toast('Sync needs a BPM on both decks.', true);
            }
            break;
          case 'syncOff':
            if (press) {
              deck.synced = false;
              this.updateLeds(deck);
            }
            break;
          case 'reverse':
            if (press) deck.setReverse(!deck.reverse);
            break;
          case 'start':
            if (press) deck.toStart();
            break;
          case 'jogTouch':
            deck.jogTouch(e.value === 1);
            break;
          case 'jogScratch':
            deck.jogScratch(e.value);
            break;
          case 'jogBend':
            deck.jogBend(e.value);
            break;
          case 'jogSeek':
            deck.jogSeek(e.value);
            break;
          case 'tempo':
            // Pioneer convention: fader towards you (+) = faster
            deck.setTempoFader((e.value - 0.5) * 2);
            if (deck.synced) deck.synced = false;
            break;
          case 'volume':
            strip.set('volume', e.value);
            break;
          case 'trim':
            strip.set('trim', e.value);
            break;
          case 'eqHigh':
            strip.set('high', e.value);
            break;
          case 'eqMid':
            strip.set('mid', e.value);
            break;
          case 'eqLow':
            strip.set('low', e.value);
            break;
          case 'filter':
            strip.set('filter', e.value);
            break;
          case 'pfl':
            if (press) strip.set('pfl', !strip.values.pfl);
            break;
          case 'load':
            if (press && this.selectedTrackId) void this.loadTrack(di, this.selectedTrackId);
            break;
          case 'loopIn':
            if (press) deck.loopIn();
            break;
          case 'loopOut':
            if (press) deck.loopOut();
            break;
          case 'reloop':
            if (press) deck.reloop();
            break;
          case 'loopHalve':
            if (press) deck.loopResize(0.5);
            break;
          case 'loopDouble':
            if (press) deck.loopResize(2);
            break;
          case 'nudgeDown':
            deck.nudge(press ? -0.04 : 0);
            break;
          case 'nudgeUp':
            deck.nudge(press ? 0.04 : 0);
            break;
          case 'beatjumpBack':
            if (press) deck.beatjump(-4);
            break;
          case 'beatjumpFwd':
            if (press) deck.beatjump(4);
            break;
          case 'keyUp':
            if (press) deck.setKeyShift(deck.keyShift + 1);
            break;
          case 'keyDown':
            if (press) deck.setKeyShift(deck.keyShift - 1);
            break;
          case 'keyReset':
            if (press) deck.setKeyShift(0);
            break;
          case 'keySync':
            if (press && !deck.keySyncTo(eng.otherDeck(deck))) this.toast('Key sync needs a detected key on both decks.', true);
            break;
          case 'keyLock':
            if (press) deck.setKeyLock(!deck.keyLock);
            break;
          case 'shift':
            break;
        }
      }
      // synced decks follow the tempo of the deck whose tempo fader moved (no phase jump)
      if (action === 'tempo') {
        for (const d of eng.decks) if (d !== deck && d.synced) d.followTempo(deck);
      }
      eng.fx.updateParams();
    } else if (scope === 'mixer') {
      if (action === 'crossfader') eng.setCrossfader(e.value);
      else if (action === 'masterCue' && press) {
        // MASTER CUE: headphones hear the master; press again to go back to your cue/master blend
        if (this.masterCueMix === null) {
          this.masterCueMix = eng.headphoneMix;
          eng.setHeadphones(1, eng.headphoneLevel);
        } else {
          eng.setHeadphones(this.masterCueMix, eng.headphoneLevel);
          this.masterCueMix = null;
        }
      }
    } else if (scope === 'browser') {
      if (action === 'scroll') this.onBrowse?.(e.value);
      else if (action === 'push' && press) this.loadSelectedToFreeDeck();
    } else if (scope === 'fx') {
      const fx = eng.fx;
      if (action === 'toggle' && press) fx.setEnabled(!fx.enabled);
      else if (action === 'beatDown' && press) fx.stepBeats(-1);
      else if (action === 'beatUp' && press) fx.stepBeats(1);
      else if (action === 'next' && press) {
        const i = EFFECT_TYPES.findIndex((t) => t.id === fx.type);
        fx.setType(EFFECT_TYPES[(i + 1) % EFFECT_TYPES.length].id);
      } else if (action === 'level') fx.setLevel(e.value);
    }
    this.onControl?.();
  }
}


/** Cover art → centre-cropped 256 px square bitmap (small, so drawing it every frame is cheap). */
async function coverBitmap(art: Artwork): Promise<ImageBitmap | null> {
  try {
    const full = await createImageBitmap(new Blob([art.data as Uint8Array<ArrayBuffer>], { type: art.mime }));
    const side = Math.min(full.width, full.height);
    const square = await createImageBitmap(full, (full.width - side) / 2, (full.height - side) / 2, side, side, {
      resizeWidth: 256,
      resizeHeight: 256,
      resizeQuality: 'high',
    });
    full.close();
    return square;
  } catch {
    return null; // corrupt or unsupported image: just no artwork
  }
}
