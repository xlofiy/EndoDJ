/** DOM user interface. Plain TypeScript, no framework. */
import type { App } from '../app/app';
import { BEATJUMP_PAD_SIZES, BEATLOOP_PAD_SIZES, DECK_FX_NAMES, PADFX, type DeckFx } from '../app/app';
import { evaluate, FLX2_TEST_STEPS, testReport, type StepResult } from '../midi/controller-test';
import { HOTCUE_COUNT, TEMPO_RANGES, type Deck } from '../audio/deck';
import { camelot, camelotNumber, keyName } from '../audio/key';
import { BEAT_FRACTIONS, EFFECT_TYPES, type EffectType } from '../audio/effects';
import { PARTS, type Part } from '../audio/parts';
import { meterLevel, type FxTarget, type OutputMode } from '../audio/engine';
import { tapBpm, type CrossfaderCurve } from '../audio/mixmath';
import { learnableControls } from '../midi/learn';
import { describeMidi, type ControlKind, type MidiBinding } from '../midi/mapping';
import { download, esc, LibraryView } from './library-view';
import { PlatterView } from './platter-view';
import { applyPrefs, loadPrefs, savePrefs, type Prefs } from './prefs';
import { HOTCUE_COLORS, OverviewView, ZoomView, fitCanvas } from './waveform-view';
import { renderGuides } from './guides';
import { VisualsPanel } from './visuals-panel';
import { native, type UpdateState } from '../library/library';

/** Deck colours (match --deck-a / --deck-b in style.css) */
const DECK_COLORS = ['#0d9be6', '#5cbf1e'];

type PadMode = 'hotcue' | 'savedloop' | 'padfx' | 'beatloop' | 'beatjump' | 'sampler';
type SettingsTab = 'general' | 'audio' | 'guides';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`UI element not found: ${sel}`);
  return el;
};

function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function fmtBeats(b: number): string {
  if (b === 0.125) return '1/8';
  if (b === 0.25) return '1/4';
  if (b === 0.5) return '1/2';
  if (b === 0.75) return '3/4';
  return String(b);
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function setClass(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

/** Enter / Space on a focused hold-button (pointer-only controls): press on key down, release on key up. */
function pressKeys(el: HTMLElement, down: () => void, up: () => void): void {
  const isPress = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
  el.addEventListener('keydown', (e) => {
    if (!isPress(e)) return;
    e.preventDefault(); // no synthetic click
    if (!e.repeat) down();
  });
  el.addEventListener('keyup', (e) => {
    if (isPress(e)) up();
  });
  el.addEventListener('blur', up); // focus moved while held: release
}

/** Element references for one deck, looked up once (the render loop runs every frame). */
interface DeckUI {
  root: HTMLElement;
  overview: OverviewView;
  zoom: ZoomView;
  platter: PlatterView;
  padMode: PadMode;
  pads: HTMLButtonElement[];
  title: HTMLElement;
  artist: HTMLElement;
  bpmVal: HTMLElement;
  bpmOrig: HTMLElement;
  elapsed: HTMLElement;
  remain: HTMLElement;
  pitchVal: HTMLElement;
  tempoVal: HTMLElement;
  play: HTMLElement;
  cue: HTMLElement;
  sync: HTMLElement;
  rev: HTMLElement;
  quant: HTMLElement;
  reloop: HTMLElement;
  beatloops: HTMLButtonElement[];
  fader: HTMLInputElement;
  range: HTMLSelectElement;
  keychip: HTMLElement;
  keylock: HTMLElement;
}

export class UI {
  private decks: DeckUI[] = [];
  private library!: LibraryView;
  private visuals!: VisualsPanel;
  private meterBuf = new Float32Array(1024);
  private meters!: HTMLCanvasElement[];
  /** per meter: last drawn bar length (px) and its gradient, so an unchanged meter is not redrawn */
  private meterState = new Map<HTMLCanvasElement, { px: number; grad: CanvasGradient | null }>();
  private recBtn!: HTMLElement;
  private recTime!: HTMLElement;
  private readonly tickFn = () => this.tick();
  private frame = 0;
  private recStart = 0;
  private prefs: Prefs = loadPrefs();

  constructor(private app: App) {}

  init(): void {
    applyPrefs(this.prefs);
    this.app.onToast = (m, e) => this.toast(m, e);
    this.app.onControl = () => this.syncControls();
    this.library = new LibraryView(this.app, (m, e) => this.toast(m, e));
    this.visuals = new VisualsPanel(this.app, this.library, (m, e) => this.toast(m, e));
    this.app.onBrowse = (d) => this.library.browse(d);
    for (let i = 0; i < 2; i++) this.buildDeck(i);
    this.buildMixer();
    this.buildTopbar();
    this.buildSplitter();
    this.library.init();
    this.visuals.init();
    this.buildDialogs();
    this.bindKeyboard();
    // the monitor can receive hundreds of messages a second (jog wheels): redraw once per frame
    // soft-takeover reads the app's value of a knob control (0..1, same scale MIDI sets)
    const strip = { volume: 'volume', trim: 'trim', eqHigh: 'high', eqMid: 'mid', eqLow: 'low', filter: 'filter' } as const;
    this.app.midi.valueOf = (control) => {
      if (control === 'mixer.crossfader') return this.app.engine.crossfader;
      const m = /^deck([12])\.(\w+)$/.exec(control);
      const k = m && strip[m[2] as keyof typeof strip];
      return k ? (this.app.engine.strips[+m![1] - 1].values[k] as number) : undefined;
    };
    let midiFrame = false;
    this.app.midi.onChange = () => {
      if (midiFrame) return;
      midiFrame = true;
      requestAnimationFrame(() => {
        midiFrame = false;
        this.renderMidiStatus();
        if (($('#controller-dlg') as HTMLDialogElement).open) this.renderController(false);
      });
    };
    // highlight loaded tracks in the list when a deck loads something new
    let loaded = '';
    for (const d of this.app.engine.decks)
      d.on(() => {
        const now = this.app.engine.decks.map((x) => x.track?.id).join('|');
        if (now !== loaded) {
          loaded = now;
          this.library.renderRows(true);
        }
      });
    this.watchUpdates();
    this.meters = [$<HTMLCanvasElement>('#meter-0'), $<HTMLCanvasElement>('#meter-1'), $<HTMLCanvasElement>('#master-meter')];
    this.recBtn = $('#rec-btn');
    this.recTime = $('#rec-time');
    this.renderMidiStatus();
    this.syncControls();
    requestAnimationFrame(this.tickFn);
  }

  toast(msg: string, error = false): void {
    const t = $('#toast');
    t.textContent = msg;
    setClass(t, 'error', error);
    t.classList.add('show');
    clearTimeout((t as HTMLElement & { _h?: number })._h);
    (t as HTMLElement & { _h?: number })._h = window.setTimeout(() => t.classList.remove('show'), error ? 5000 : 2500);
  }

  private setPrefs(patch: Partial<Prefs>): void {
    this.prefs = { ...this.prefs, ...patch };
    savePrefs(this.prefs);
    applyPrefs(this.prefs);
    setText($('#layout-btn'), `Layout: ${this.prefs.compact ? 'Compact' : 'Full'}`);
    this.applyLibraryHeight();
  }

  // ================================================================== decks

  private control(control: string, value: number, kind: ControlKind = 'button'): void {
    this.app.handleControl({ control, kind, value });
  }

  private buildDeck(i: number): void {
    const deck = this.app.engine.decks[i];
    const root = $(`#deck-${i}`);
    const n = i + 1;
    root.innerHTML = `
      <div class="platter-col"${this.prefs.platters ? '' : ' hidden'}><canvas class="platter" title="Drag to scratch, scroll to nudge"></canvas></div>
      <div class="main-col">
        <div class="info">
          <div style="min-width:0">
            <div class="title">No track loaded</div>
            <div class="artist">Deck ${i === 0 ? 'A' : 'B'}</div>
          </div>
          <div class="bpm"><span class="big mono bpm-val">—</span> <span class="muted">BPM</span>
            <div class="muted mono bpm-orig"></div>
            <div class="bpm-tools"><button class="bpm-half" title="Halve the detected BPM">½</button><button class="bpm-double" title="Double the detected BPM">×2</button><button class="grid-here" title="Put a downbeat (bar line) at the playhead">GRID</button><button class="grid-early" title="Move the beat grid 10 ms earlier (Shift: 1 ms)">◂</button><button class="grid-late" title="Move the beat grid 10 ms later (Shift: 1 ms)">▸</button><button class="bpm-tap" title="Tap along with the beat (4+ taps) to set the BPM">TAP</button></div></div>
        </div>
        <canvas class="overview"></canvas>
        <div class="times mono"><span class="elapsed">0:00.0</span><span class="tempo-val muted"></span><span class="remain">-0:00.0</span></div>
        <div class="transport">
          <button class="cue" title="CUE (hold to preview)">CUE</button>
          <button class="play" title="Play / pause">▶ ❚❚</button>
          <button class="sync" title="Sync tempo and beat to the other deck">SYNC</button>
          <button class="rev" title="Reverse playback">REV</button>
          <button class="quant on" title="Quantize cues and loops to the beat grid">Q</button>
          <button class="eject" title="Eject: stop and unload this deck's track">⏏</button>
        </div>
        <div class="keyrow">
          <span class="label">KEY</span><span class="keychip mono" title="Key you hear now (Camelot · name)">—</span>
          <button class="key-down" title="Key down one semitone">♭</button>
          <button class="key-up" title="Key up one semitone">♯</button>
          <button class="key-reset" title="Back to the original key">0</button>
          <button class="key-sync" title="Key sync: shift the key to match the other deck (Camelot)">SYNC</button>
          <button class="keylock" title="Key lock (master tempo): tempo changes keep the pitch">LOCK</button>
        </div>
        <div class="keyrow partsrow" title="Cut parts of the track. A frequency + stereo split, not AI stem separation: VOCAL is everything in the centre of the mids.">
          <span class="label">PARTS</span>
          ${PARTS.map((p) => `<button class="on" data-part="${p.id}" title="${p.title} — click to cut / bring back">${p.name}</button>`).join('')}
        </div>
        <div class="perf">
          <div class="row">
            <span class="label">PADS</span>
            <select class="pad-mode" aria-label="Pad mode">
              <option value="hotcue">Hot cue</option>
              <option value="savedloop">Saved loop</option>
              <option value="padfx">Pad FX</option>
              <option value="beatloop">Beat loop</option>
              <option value="beatjump">Beat jump</option>
              <option value="sampler">Sampler</option>
            </select>
          </div>
          <div class="pads" style="margin:4px 0"></div>
          <div class="row loops">
            <span class="label">LOOP</span>
            ${BEATLOOP_PAD_SIZES.map((b) => `<button data-beatloop="${b}" title="${fmtBeats(b)}-beat loop">${fmtBeats(b)}</button>`).join('')}
          </div>
          <div class="row loops" style="margin-top:4px">
            <button class="loop-in" title="Loop in point">IN</button><button class="loop-out" title="Loop out point">OUT</button>
            <button class="reloop">RELOOP</button><button class="loop-half" title="Halve the loop">½</button><button class="loop-double" title="Double the loop">×2</button>
          </div>
          <div class="row loops" style="margin-top:4px">
            <span class="label">JUMP</span>
            <button data-jump="-16" title="Jump back 16 beats">◀16</button><button data-jump="-4" title="Jump back 4 beats">◀4</button><button data-jump="-1" title="Jump back 1 beat">◀1</button>
            <button data-jump="1" title="Jump forward 1 beat">1▶</button><button data-jump="4" title="Jump forward 4 beats">4▶</button><button data-jump="16" title="Jump forward 16 beats">16▶</button>
          </div>
        </div>
      </div>
      <div class="pitch">
        <select class="range" title="Pitch range">${TEMPO_RANGES.map((r) => `<option value="${r}">±${Math.round(r * 100)}%</option>`).join('')}</select>
        <span class="val mono">0.00%</span>
        <input class="pitch-fader vfader" aria-label="Tempo" type="range" min="-1" max="1" step="0.0005" value="0" title="Tempo (down = faster, like Pioneer)" />
        <button class="pitch-reset" title="Reset tempo">0</button>
        <button class="nudge-down" title="Nudge slower (hold)">◀◀</button>
        <button class="nudge-up" title="Nudge faster (hold)">▶▶</button>
      </div>`;

    const color = DECK_COLORS[i];
    const zoomCanvas = $<HTMLCanvasElement>(`#zoom-${i}`);
    const ui: DeckUI = {
      root,
      overview: new OverviewView($<HTMLCanvasElement>('canvas.overview', root), deck),
      zoom: new ZoomView(zoomCanvas, deck, color),
      platter: new PlatterView($<HTMLCanvasElement>('canvas.platter', root), deck, color),
      padMode: 'hotcue',
      pads: [],
      title: $('.title', root),
      artist: $('.artist', root),
      bpmVal: $('.bpm-val', root),
      bpmOrig: $('.bpm-orig', root),
      elapsed: $('.elapsed', root),
      remain: $('.remain', root),
      pitchVal: $('.val', root),
      tempoVal: $('.tempo-val', root),
      play: $('.play', root),
      cue: $('.cue', root),
      sync: $('.sync', root),
      rev: $('.rev', root),
      quant: $('.quant', root),
      reloop: $('.reloop', root),
      beatloops: Array.from(root.querySelectorAll<HTMLButtonElement>('[data-beatloop]')),
      fader: $<HTMLInputElement>('.pitch-fader', root),
      range: $<HTMLSelectElement>('.range', root),
      keychip: $('.keychip', root),
      keylock: $('.keylock', root),
    };
    this.decks.push(ui);

    const hold = (el: HTMLElement, control: string) => {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        el.setPointerCapture(e.pointerId);
        this.control(control, 1);
      });
      const up = () => this.control(control, 0);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      pressKeys(el, () => this.control(control, 1), up);
    };
    hold(ui.cue, `deck${n}.cue`);
    hold(ui.play, `deck${n}.play`);
    hold(ui.sync, `deck${n}.sync`);
    hold($('.nudge-down', root), `deck${n}.nudgeDown`);
    hold($('.nudge-up', root), `deck${n}.nudgeUp`);
    for (const [cls, control] of [
      ['.key-down', 'keyDown'],
      ['.key-up', 'keyUp'],
      ['.key-reset', 'keyReset'],
      ['.key-sync', 'keySync'],
      ['.keylock', 'keyLock'],
    ] as const) {
      $(cls, root).onclick = () => this.control(`deck${n}.${control}`, 1);
    }
    const mixMark = () => {
      const p = this.app.automix.enabled ? this.app.automix.plan : null;
      return p && p.deck === i ? p : null;
    };
    ui.overview.mixMark = mixMark;
    ui.zoom.mixMark = mixMark;
    const parts = this.app.engine.strips[i].parts;
    root.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => {
      b.onclick = () => {
        const p = b.dataset.part as Part;
        parts.set(p, !parts.on[p]);
        b.classList.toggle('on', parts.on[p]);
      };
    });
    ui.rev.onclick = () => deck.setReverse(!deck.reverse);
    $('.eject', root).onclick = () => {
      deck.pause();
      deck.unload();
    };
    ui.quant.onclick = () => {
      deck.quantize = !deck.quantize;
    };
    $('.bpm-half', root).onclick = () => deck.grid && void this.app.setDeckBpm(deck, deck.grid.bpm / 2);
    $('.bpm-double', root).onclick = () => deck.grid && void this.app.setDeckBpm(deck, deck.grid.bpm * 2);
    $('.grid-here', root).onclick = () => void this.app.setGridHere(deck);
    $('.grid-early', root).onclick = (e) => void this.app.nudgeGrid(deck, e.shiftKey ? -0.001 : -0.01);
    $('.grid-late', root).onclick = (e) => void this.app.nudgeGrid(deck, e.shiftKey ? 0.001 : 0.01);
    const taps: number[] = [];
    $('.bpm-tap', root).onclick = () => {
      const now = performance.now() / 1000;
      if (taps.length && now - taps[taps.length - 1] > 2) taps.length = 0; // a pause starts a new count
      taps.push(now);
      if (taps.length > 16) taps.shift();
      const bpm = tapBpm(taps);
      if (bpm) void this.app.setDeckBpm(deck, bpm);
    };
    ui.bpmVal.title = 'Click to type the exact BPM';
    ui.bpmVal.style.cursor = 'pointer';
    ui.bpmVal.tabIndex = 0;
    ui.bpmVal.setAttribute('role', 'button');
    ui.bpmVal.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation(); // not the global Enter = load to deck
        ui.bpmVal.click();
      }
    };
    ui.bpmVal.onclick = () => {
      if (!deck.track) return;
      const v = prompt('BPM of this track (the original, before tempo changes)', deck.grid ? String(deck.grid.bpm) : '');
      const bpm = v ? parseFloat(v.replace(',', '.')) : NaN;
      if (bpm >= 40 && bpm <= 300) void this.app.setDeckBpm(deck, bpm);
      else if (v) this.toast('Enter a BPM between 40 and 300.', true);
    };
    ui.beatloops.forEach((b) => {
      b.onclick = () => deck.beatloop(parseFloat(b.dataset.beatloop!));
    });
    root.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((b) => {
      b.onclick = () => deck.beatjump(parseFloat(b.dataset.jump!));
    });
    $('.loop-in', root).onclick = () => deck.loopIn();
    $('.loop-out', root).onclick = () => deck.loopOut();
    ui.reloop.onclick = () => deck.reloop();
    $('.loop-half', root).onclick = () => deck.loopResize(0.5);
    $('.loop-double', root).onclick = () => deck.loopResize(2);

    ui.range.value = String(deck.tempoRange);
    ui.range.onchange = () => deck.setTempoRange(parseFloat(ui.range.value));
    ui.fader.oninput = () => this.control(`deck${n}.tempo`, (parseFloat(ui.fader.value) + 1) / 2, 'knob');
    ui.fader.ondblclick = () => this.control(`deck${n}.tempo`, 0.5, 'knob');
    $('.pitch-reset', root).onclick = () => this.control(`deck${n}.tempo`, 0.5, 'knob');

    // pads
    const padsEl = $('.pads', root);
    for (let p = 0; p < HOTCUE_COUNT; p++) {
      const b = document.createElement('button');
      padsEl.appendChild(b);
      ui.pads.push(b);
      const padControl = () => `deck${n}.${ui.padMode}${p + 1}`;
      b.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (ui.padMode === 'hotcue' && e.shiftKey) {
          deck.clearHotcue(p);
          return;
        }
        if (ui.padMode === 'savedloop' && e.shiftKey) {
          deck.clearSavedLoop(p);
          return;
        }
        if (ui.padMode === 'sampler' && e.shiftKey) {
          this.app.sampler.stop(p);
          return;
        }
        if (ui.padMode === 'sampler' && !this.app.sampler.slots[p]) {
          this.pickSample(p);
          return;
        }
        b.setPointerCapture(e.pointerId);
        this.control(padControl(), 1);
      });
      const up = () => {
        if (ui.padMode === 'hotcue' || ui.padMode === 'padfx') this.control(padControl(), 0);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      pressKeys(
        b,
        () => (ui.padMode === 'sampler' && !this.app.sampler.slots[p] ? this.pickSample(p) : this.control(padControl(), 1)),
        up,
      );
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (ui.padMode === 'hotcue') deck.clearHotcue(p);
        else if (ui.padMode === 'savedloop') deck.clearSavedLoop(p);
        else if (ui.padMode === 'sampler') this.pickSample(p);
      });
    }
    const modeSel = $<HTMLSelectElement>('.pad-mode', root);
    modeSel.onchange = () => {
      ui.padMode = modeSel.value as PadMode;
    };

    // drag & drop a library row or an audio file onto the deck
    for (const target of [root, zoomCanvas]) {
      target.addEventListener('dragover', (e) => e.preventDefault());
      target.addEventListener('drop', (e) => {
        e.preventDefault();
        const id = e.dataTransfer?.getData('application/x-endodj-track');
        if (id) {
          void this.app.loadTrack(i, id);
          return;
        }
        const files = e.dataTransfer?.files;
        if (files && files.length) {
          const f = files[0];
          void this.app.library.importFiles(Array.from(files)).then(() => {
            const tid = [...this.app.library.tracks.values()].find(
              (t) => t.fileName === f.name && t.size === f.size && t.lastModified === f.lastModified,
            )?.id;
            if (tid) void this.app.loadTrack(i, tid);
          });
        }
      });
    }
  }

  private pickSample(slot: number): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        await this.app.sampler.loadFile(slot, f);
        this.toast(`Sample ${slot + 1}: ${f.name}`);
      } catch (e) {
        this.toast(`Could not load sample: ${(e as Error).message}`, true);
      }
    };
    input.click();
  }

  private renderDeck(ui: DeckUI, deck: Deck): void {
    setText(ui.title, deck.track?.title ?? 'No track loaded');
    setText(ui.artist, deck.track?.artist || (deck.track ? '' : `Deck ${deck.index === 0 ? 'A' : 'B'}`));
    setText(ui.bpmVal, deck.grid ? deck.effectiveBpm.toFixed(2) : '—');
    setText(ui.bpmOrig, deck.grid ? `orig ${deck.grid.bpm.toFixed(2)}` : deck.loaded ? 'analysing…' : '');
    const t = deck.time;
    setText(ui.elapsed, fmtTime(t));
    setText(ui.remain, '-' + fmtTime(deck.duration - t));
    const pct = (deck.tempoFactor - 1) * 100;
    setText(ui.pitchVal, `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`);
    setText(ui.tempoVal, deck.reverse ? 'REVERSE' : deck.synced ? 'SYNC' : '');
    setClass(ui.play, 'on', deck.playing);
    setClass(ui.cue, 'on', deck.loaded && Math.abs(t - deck.cuePoint) < 0.02);
    setClass(ui.sync, 'on', deck.synced);
    setClass(ui.rev, 'on', deck.reverse);
    setClass(ui.quant, 'on', deck.quantize);
    setClass(ui.reloop, 'on', deck.loopActive);
    for (const b of ui.beatloops) setClass(b, 'on', deck.loopActive && deck.loop?.beats === parseFloat(b.dataset.beatloop!));
    if (document.activeElement !== ui.fader) {
      const v = String(deck.tempoFader);
      if (ui.fader.value !== v) ui.fader.value = v;
    }
    if (ui.range.value !== String(deck.tempoRange)) ui.range.value = String(deck.tempoRange);
    this.renderKey(ui, deck);
    this.renderPads(ui, deck); // compact keeps the pad row too
  }

  private renderKey(ui: DeckUI, deck: Deck): void {
    const k = deck.effectiveKey;
    const shift = deck.keyShift;
    let text = '—';
    if (k) text = `${camelot(k)} ${keyName(k)}${shift ? ` (${shift > 0 ? '+' : ''}${shift})` : ''}`;
    else if (deck.loaded) text = deck.waveform ? 'no key' : '…';
    setText(ui.keychip, text);
    const other = this.app.engine.otherDeck(deck).effectiveKey;
    setClass(ui.keychip, 'match', !!k && !!other && camelotNumber(k) === camelotNumber(other));
    setClass(ui.keychip, 'shifted', shift !== 0);
    setClass(ui.keylock, 'on', deck.keyLock);
  }

  private renderPads(ui: DeckUI, deck: Deck): void {
    ui.pads.forEach((b, p) => {
      let label = '';
      let bg = '';
      switch (ui.padMode) {
        case 'hotcue': {
          const h = deck.hotcues[p];
          label = h === null ? `${p + 1}` : `${p + 1} · ${fmtTime(h)}`;
          bg = h === null ? '' : HOTCUE_COLORS[p];
          break;
        }
        case 'savedloop': {
          const l = deck.savedLoops[p];
          const active = !!l && deck.loopActive && deck.loop?.start === l.start && deck.loop?.end === l.end;
          label = l ? `${l.beats ? fmtBeats(l.beats) : '~'} · ${fmtTime(l.start)}` : deck.loop ? `save ${p + 1}` : `${p + 1}`;
          bg = l ? (active ? '#5cbf1e' : '#2a9d8f') : '';
          break;
        }
        case 'padfx': {
          const [type, beats] = PADFX[p];
          const name = type in DECK_FX_NAMES ? DECK_FX_NAMES[type as DeckFx] : EFFECT_TYPES.find((t) => t.id === type)?.name.split(' ')[0];
          label = `${name} ${fmtBeats(beats)}`;
          break;
        }
        case 'beatloop':
          label = `${fmtBeats(BEATLOOP_PAD_SIZES[p])} beat`;
          bg = deck.loopActive && deck.loop?.beats === BEATLOOP_PAD_SIZES[p] ? '#5cbf1e' : '';
          break;
        case 'beatjump': {
          const j = BEATJUMP_PAD_SIZES[p];
          label = j < 0 ? `◀ ${-j}` : `${j} ▶`;
          break;
        }
        case 'sampler': {
          const s = this.app.sampler.slots[p];
          label = s ? s.name.slice(0, 12) : `+ sample ${p + 1}`;
          bg = s ? (this.app.sampler.isPlaying(p) ? '#5cbf1e' : '#8a4fd8') : '';
          break;
        }
      }
      setText(b, label);
      if (b.style.background !== bg) b.style.background = bg;
      setClass(b, 'set', bg !== '');
    });
  }

  // ================================================================== mixer

  private buildMixer(): void {
    const eng = this.app.engine;
    const m = $('#mixer');
    const knob = (ch: number, param: string, label: string) =>
      `<label class="knob ${param}">${label}<input type="range" min="0" max="1" step="0.001" data-ch="${ch}" data-param="${param}" /></label>`;
    const channel = (ch: number) => `
      <div class="ch">
        ${knob(ch, 'trim', 'TRIM')}${knob(ch, 'high', 'HI')}${knob(ch, 'mid', 'MID')}${knob(ch, 'low', 'LOW')}${knob(ch, 'filter', 'FILTER')}
        <button class="pfl" data-ch="${ch}" title="Send this channel to your headphones">CUE</button>
        <div class="fader"><input class="vfader" aria-label="Channel ${ch === 0 ? 'A' : 'B'} volume" type="range" min="0" max="1" step="0.001" data-ch="${ch}" data-param="volume" /></div>
      </div>`;
    m.innerHTML = `
      <h3 class="section-title">Mixer</h3>
      <div class="channels">${channel(0)}<div class="meters"><canvas id="meter-0"></canvas><canvas id="meter-1"></canvas></div>${channel(1)}</div>
      <div class="xfader"><b style="color:var(--deck-a)">A</b><input id="xfader" aria-label="Crossfader" type="range" min="0" max="1" step="0.001" /><b style="color:var(--deck-b)">B</b>
        <select id="xf-curve" title="Crossfader curve" aria-label="Crossfader curve"><option value="smooth">Smooth</option><option value="linear">Linear</option><option value="sharp">Cut</option></select></div>
      <div class="xfader"><span class="label">Cue</span><input id="hp-mix" aria-label="Headphones cue and master blend" type="range" min="0" max="1" step="0.001" title="Headphones: cue / master blend" /><span class="label">Mst</span>
        <input id="hp-level" aria-label="Headphone level" type="range" min="0" max="1" step="0.001" title="Headphone level" style="max-width:56px" /></div>
      <div class="fx">
        <h3 class="section-title wide" style="justify-self:start">Beat FX</h3>
        <select id="fx-type" aria-label="Beat FX type">${EFFECT_TYPES.map((t) => `<option value="${t.id}">${t.name}</option>`).join('')}</select>
        <select id="fx-target" aria-label="Beat FX target"><option value="master">Master</option><option value="deck1">Deck A</option><option value="deck2">Deck B</option></select>
        <select id="fx-beats" aria-label="Beat FX length">${BEAT_FRACTIONS.map((b) => `<option value="${b}">${fmtBeats(b)} beat</option>`).join('')}</select>
        <button id="fx-on">FX ON</button>
        <label class="knob wide">LEVEL / DEPTH<input id="fx-level" type="range" min="0" max="1" step="0.001" /></label>
      </div>`;

    m.querySelectorAll<HTMLInputElement>('input[data-param]').forEach((inp) => {
      const ch = parseInt(inp.dataset.ch!, 10);
      const param = inp.dataset.param!;
      const controlName = param === 'high' ? 'eqHigh' : param === 'mid' ? 'eqMid' : param === 'low' ? 'eqLow' : param;
      inp.oninput = () => this.control(`deck${ch + 1}.${controlName}`, parseFloat(inp.value), 'knob');
      if (param !== 'volume') inp.ondblclick = () => this.control(`deck${ch + 1}.${controlName}`, 0.5, 'knob');
    });
    m.querySelectorAll<HTMLButtonElement>('button.pfl').forEach((b) => {
      b.onclick = () => this.control(`deck${parseInt(b.dataset.ch!, 10) + 1}.pfl`, 1);
    });
    const xf = $<HTMLInputElement>('#xfader');
    xf.oninput = () => this.control('mixer.crossfader', parseFloat(xf.value), 'knob');
    xf.ondblclick = () => this.control('mixer.crossfader', 0.5, 'knob');
    const curve = $<HTMLSelectElement>('#xf-curve');
    curve.onchange = () => eng.setCrossfaderCurve(curve.value as CrossfaderCurve);
    const hpMix = $<HTMLInputElement>('#hp-mix');
    const hpLevel = $<HTMLInputElement>('#hp-level');
    const hp = () => eng.setHeadphones(parseFloat(hpMix.value), parseFloat(hpLevel.value));
    hpMix.oninput = hp;
    hpLevel.oninput = hp;
    const fxType = $<HTMLSelectElement>('#fx-type');
    fxType.onchange = () => eng.fx.setType(fxType.value as EffectType);
    const fxTarget = $<HTMLSelectElement>('#fx-target');
    fxTarget.onchange = () => eng.fx.setTarget(fxTarget.value as FxTarget);
    const fxBeats = $<HTMLSelectElement>('#fx-beats');
    fxBeats.onchange = () => eng.fx.setBeats(parseFloat(fxBeats.value));
    $('#fx-on').onclick = () => this.control('fx.toggle', 1);
    const fxLevel = $<HTMLInputElement>('#fx-level');
    fxLevel.oninput = () => this.control('fx.level', parseFloat(fxLevel.value), 'knob');
  }

  /** Push engine state into the on-screen controls (after MIDI / automix changes). */
  syncControls(): void {
    const eng = this.app.engine;
    const set = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
      if (document.activeElement !== el && el.value !== v) el.value = v;
    };
    document.querySelectorAll<HTMLInputElement>('#mixer input[data-param]').forEach((inp) => {
      const strip = eng.strips[parseInt(inp.dataset.ch!, 10)];
      set(inp, String(strip.values[inp.dataset.param as 'trim']));
    });
    document
      .querySelectorAll<HTMLButtonElement>('#mixer button.pfl')
      .forEach((b) => setClass(b, 'on', eng.strips[parseInt(b.dataset.ch!, 10)].values.pfl));
    set($<HTMLInputElement>('#xfader'), String(eng.crossfader));
    set($<HTMLSelectElement>('#xf-curve'), eng.crossfaderCurve);
    set($<HTMLInputElement>('#hp-mix'), String(eng.headphoneMix));
    set($<HTMLInputElement>('#hp-level'), String(eng.headphoneLevel));
    set($<HTMLSelectElement>('#fx-type'), eng.fx.type);
    set($<HTMLSelectElement>('#fx-target'), eng.fx.target);
    set($<HTMLSelectElement>('#fx-beats'), String(eng.fx.beats));
    set($<HTMLInputElement>('#fx-level'), String(eng.fx.level));
    setClass($('#fx-on'), 'on', eng.fx.enabled);
    set($<HTMLInputElement>('#master-level'), String(eng.masterLevel));
  }

  private drawMeter(canvas: HTMLCanvasElement, level: number, horizontal = false): void {
    const resized = fitCanvas(canvas);
    let st = this.meterState.get(canvas);
    if (!st) this.meterState.set(canvas, (st = { px: -1, grad: null }));
    const W = canvas.width;
    const H = canvas.height;
    const db = 20 * Math.log10(Math.max(level, 1e-5));
    const v = Math.max(0, Math.min(1, (db + 48) / 48));
    const px = Math.round(v * (horizontal ? W : H));
    if (!resized && px === st.px) return; // same bar as last frame: nothing to paint
    st.px = px;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    if (px <= 0) return;
    if (resized || !st.grad) {
      st.grad = horizontal ? g.createLinearGradient(0, 0, W, 0) : g.createLinearGradient(0, H, 0, 0);
      st.grad.addColorStop(0, '#2fb4f5');
      st.grad.addColorStop(0.7, '#8fd63f');
      st.grad.addColorStop(1, '#ff5a4d');
    }
    g.fillStyle = st.grad;
    if (horizontal) g.fillRect(0, 0, px, H);
    else g.fillRect(0, H - px, W, px);
  }

  // ================================================================== top bar, splitter & dialogs

  private buildTopbar(): void {
    const eng = this.app.engine;
    $('#midi-status').onclick = () => this.openController();
    $('#settings-btn').onclick = () => void this.openSettings();
    const modeBtn = $('#mode-btn');
    const syncMode = () => modeBtn.setAttribute('aria-checked', String(this.prefs.mode === 'dark'));
    syncMode();
    modeBtn.onclick = () => {
      this.setPrefs({ mode: this.prefs.mode === 'dark' ? 'light' : 'dark' });
      syncMode();
    };
    document.querySelectorAll<HTMLButtonElement>('#settings-dlg .tabs button').forEach((b) => {
      b.onclick = () => void this.openSettings(b.dataset.tab as SettingsTab);
    });
    $('#help-btn').onclick = () => ($('#help-dlg') as HTMLDialogElement).showModal();
    const layout = $('#layout-btn');
    setText(layout, `Layout: ${this.prefs.compact ? 'Compact' : 'Full'}`);
    layout.onclick = () => this.setPrefs({ compact: !this.prefs.compact });
    const ml = $<HTMLInputElement>('#master-level');
    ml.oninput = () => eng.setMasterLevel(parseFloat(ml.value));
    $('#rec-btn').onclick = async () => {
      if (eng.recording) {
        const blob = await eng.stopRecording();
        const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
        download(`EndoDJ-mix-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`, blob);
        this.toast('Recording saved to your downloads.');
      } else {
        try {
          eng.startRecording();
          this.recStart = performance.now();
        } catch (e) {
          this.toast(`Recording failed: ${(e as Error).message}`, true);
        }
      }
    };
  }

  /** Drag the bar between the decks and the song list to resize the list. */
  private buildSplitter(): void {
    const split = $('#splitter');
    split.addEventListener('pointerdown', (e) => {
      split.setPointerCapture(e.pointerId);
      const startY = e.clientY;
      const startH = $('#library').getBoundingClientRect().height;
      const move = (ev: PointerEvent) => {
        const h = Math.max(120, Math.min(window.innerHeight - 120, startH - (ev.clientY - startY)));
        this.prefs.libraryHeight = Math.round(h);
        this.applyLibraryHeight();
      };
      const up = () => {
        split.removeEventListener('pointermove', move);
        split.removeEventListener('pointerup', up);
        split.removeEventListener('pointercancel', up);
        savePrefs(this.prefs);
      };
      split.addEventListener('pointermove', move);
      split.addEventListener('pointerup', up);
      split.addEventListener('pointercancel', up);
    });
    split.ondblclick = () => {
      this.prefs.libraryHeight = 0;
      this.applyLibraryHeight();
      savePrefs(this.prefs);
    };
    this.applyLibraryHeight();
  }

  private applyLibraryHeight(): void {
    const lib = $('#library');
    const h = this.prefs.libraryHeight;
    lib.style.flex = h > 0 ? `0 0 ${h}px` : '';
    // when the list is given a fixed height the console scrolls instead of the list shrinking
    $('#console').style.flex = h > 0 ? '1 1 0' : '';
    $('#console').style.minHeight = h > 0 ? '0' : '';
  }

  private renderMidiStatus(): void {
    const midi = this.app.midi;
    const el = $('#midi-status');
    const label = $('span', el);
    if (midi.error) {
      setText(label, 'MIDI unavailable');
      el.title = midi.error;
    } else if (midi.input) {
      setText(label, midi.input.name ?? 'Controller');
      el.title = 'Controller settings';
    } else {
      setText(label, 'No controller');
      el.title = 'Plug in your DDJ-FLX2';
    }
    setClass(el, 'connected', !!midi.input);
  }

  private openController(): void {
    this.renderController(true);
    ($('#controller-dlg') as HTMLDialogElement).showModal();
  }

  private learnableControls(): { control: string; kind: ControlKind }[] {
    const seen = new Map<string, ControlKind>();
    for (const c of learnableControls()) seen.set(c.control, c.kind);
    for (const b of this.app.midi.mapper.getBindings()) if (!seen.has(b.control)) seen.set(b.control, b.kind);
    return [...seen].map(([control, kind]) => ({ control, kind }));
  }

  // ------------------------------------------------------------------ controller test

  private ctlTest: { i: number; results: (StepResult | undefined)[]; pending: StepResult | null; done: boolean; advancing: boolean } | null = null;

  private startControllerTest(): void {
    const midi = this.app.midi;
    if (!midi.input) {
      this.toast('Connect the DDJ-FLX2 (and pick it as MIDI input) first.', true);
      return;
    }
    this.ctlTest = { i: 0, results: [], pending: null, done: false, advancing: false };
    midi.onTest = (raw, events) => {
      const t = this.ctlTest;
      if (!t || t.done || t.advancing) return; // a knob keeps sending while we move on
      const r = evaluate(FLX2_TEST_STEPS[t.i], raw, events);
      if (!r) return;
      if (r.status === 'pass') {
        t.results[t.i] = r;
        t.pending = null;
        t.advancing = true;
        this.renderControllerTest('✓');
        window.setTimeout(() => {
          t.advancing = false;
          this.stepControllerTest(1);
        }, 350);
      } else {
        t.pending = r;
        this.renderControllerTest();
      }
    };
    this.renderControllerTest();
  }

  private stepControllerTest(delta: number): void {
    const t = this.ctlTest;
    if (!t) return;
    t.pending = null;
    t.i = Math.max(0, t.i + delta);
    if (t.i >= FLX2_TEST_STEPS.length) {
      t.done = true;
      this.app.midi.onTest = null;
    }
    this.renderControllerTest();
  }

  stopControllerTest(): void {
    this.app.midi.onTest = null;
    if (this.ctlTest && !this.ctlTest.done) this.ctlTest = null;
  }

  private renderControllerTest(flash = ''): void {
    const box = document.querySelector<HTMLElement>('#ctl-test');
    const t = this.ctlTest;
    if (!box) return;
    if (!t) {
      box.innerHTML = '';
      return;
    }
    const midi = this.app.midi;
    if (t.done) {
      const report = testReport(midi.input?.name ?? '', t.results);
      box.innerHTML = `<h3>Test finished</h3><pre id="midi-monitor" class="mono" style="height:180px">${esc(report)}</pre>
        <div class="field"><button id="ct-copy">Copy report</button><button id="ct-save">Save report…</button>
        <span class="muted">Paste the report to your developer (or Claude) to fix the default mapping for everyone.</span></div>`;
      $('#ct-copy', box).onclick = () =>
        void navigator.clipboard.writeText(report).then(
          () => this.toast('Report copied.'),
          () => this.toast('Copy failed — use Save report instead.', true),
        );
      $('#ct-save', box).onclick = () => download('endodj-controller-test.txt', report);
      return;
    }
    const step = FLX2_TEST_STEPS[t.i];
    const p = t.pending;
    box.innerHTML = `
      <div class="warn" style="background:rgb(13 155 230 / 0.12);border-color:var(--accent)">
        <div class="label">Step ${t.i + 1} of ${FLX2_TEST_STEPS.length}</div>
        <p style="font-size:15px;margin:6px 0"><b>${esc(step.prompt)}</b> ${flash ? `<span style="color:var(--accent-2);font-weight:700">${flash}</span>` : ''}</p>
        ${
          p && p.status === 'mismatch'
            ? `<p>EndoDJ received <code class="mono">${esc(describeMidi(p.raw))}</code>, which is
                ${p.got === 'not mapped' ? 'not mapped to anything' : `mapped to <b>${esc(p.got)}</b>`}.</p>
               <button id="ct-fix" class="on">Use this for ${esc(step.control)}</button>`
            : '<p class="muted">Waiting for the controller…</p>'
        }
        <div class="field"><button id="ct-back">Back</button><button id="ct-skip">Skip</button><button id="ct-stop">Stop test</button></div>
      </div>`;
    $('#ct-back', box).onclick = () => this.stepControllerTest(-1);
    $('#ct-skip', box).onclick = () => {
      t.results[t.i] ??= { status: 'skipped' };
      this.stepControllerTest(1);
    };
    $('#ct-stop', box).onclick = () => {
      t.done = true;
      midi.onTest = null;
      this.renderControllerTest();
    };
    box.querySelector<HTMLButtonElement>('#ct-fix')?.addEventListener('click', () => {
      if (!p || p.status !== 'mismatch') return;
      midi.mapper.bindRaw(step.control, step.kind, p.raw);
      midi.saveBindings();
      t.results[t.i] = { status: 'fixed', raw: p.raw };
      this.stepControllerTest(1);
    });
  }

  private describeBinding(b: MidiBinding): string {
    const hex = (x: number) => '0x' + x.toString(16).toUpperCase().padStart(2, '0');
    const rel = b.kind === 'jog' ? ' (rel ±64)' : b.kind === 'encoder' ? ' (rel 2’s)' : '';
    return `${b.shift ? 'SHIFT + ' : ''}${b.type === 'note' ? 'Note' : 'CC'} ch${b.channel + 1} ${hex(b.number)}${b.lsb !== undefined ? `/${hex(b.lsb)}` : ''}${rel}${b.invert ? ' (inv)' : ''}`;
  }

  /** @param full rebuild everything (false = only status + monitor, keeps scroll position) */
  private renderController(full: boolean): void {
    const midi = this.app.midi;
    const body = $('#controller-body');
    if (full || !body.querySelector('#midi-monitor')) {
      const tempoInverted = midi.mapper.bindingsFor('deck1.tempo').some((b) => b.invert);
      const xfInverted = midi.mapper.bindingsFor('mixer.crossfader').some((b) => b.invert);
      const preset = midi.preset; // no input yet: the FLX2 defaults are loaded
      const tableOpen = !!body.querySelector<HTMLDetailsElement>('#map-details')?.open; // stay open across Learn
      const isFlx2 = preset?.id === 'ddj-flx2';
      body.innerHTML = `
        ${midi.error ? `<p class="error">${esc(midi.error)}</p>` : ''}
        <div class="field"><span>MIDI input</span><select id="midi-input"></select></div>
        ${
          !preset
            ? `<p class="warn">No built-in preset for <b>${esc(midi.input?.name ?? '')}</b>. Map it with <b>Learn</b> below:
                click Learn next to a control, then press the button or move the fader, knob or wheel. Learn SHIFT
                first; then hold SHIFT while learning to bind the shifted layer. Share the result with Export.</p>`
            : `<p class="warn">Preset: <b>${esc(preset.name)}</b> — <b>unverified on hardware</b>.${
                preset.id === 'ddj-flx2'
                  ? ` The controls match the official manual, but the MIDI numbers have not been verified on a real unit
                     yet. Run the controller test once: it checks every control and fixes mismatches in one click.`
                  : ' If a control does nothing, re-bind it with Learn below.'
              }</p>`
        }
        <div class="field" ${isFlx2 ? '' : 'hidden'}><button id="ctl-test-start" class="on">Test controller</button>
          <span class="muted">About 2 minutes. Your presses won't play anything while the test runs.</span></div>
        <div id="ctl-test"></div>
        <div class="field"><span>MIDI monitor</span><label class="inline"><input type="checkbox" id="midi-mon" ${midi.monitor ? 'checked' : ''}/> show incoming messages</label>
          <button id="midi-mon-clear">Clear</button></div>
        <pre id="midi-monitor" class="mono"></pre>
        <div class="field"><span>Tempo faders</span><label class="inline"><input type="checkbox" id="tempo-inv" ${tempoInverted ? 'checked' : ''}/> invert direction</label></div>
        <div class="field"><span>Crossfader</span><label class="inline"><input type="checkbox" id="xf-inv" ${xfInverted ? 'checked' : ''}/> invert direction</label>
          <span class="muted">tick or untick if the A side plays deck B</span></div>
        <div class="field"><span>Soft takeover</span><label class="inline"><input type="checkbox" id="soft-to" ${midi.softTakeover ? 'checked' : ''}/> faders and knobs wait until they reach the on-screen value</label></div>
        <h3>Mapping</h3>
        <div class="field"><button id="map-reset">${preset ? `Reset to ${esc(preset.name)} preset` : 'Clear mapping'}</button><button id="map-export">Export…</button><button id="map-import">Import…</button>
          <span id="learn-status" class="muted"></span></div>
        <details id="map-details" ${tableOpen || !preset ? 'open' : ''}><summary>All controls (${this.learnableControls().length})</summary>
          <table id="map-table"><thead><tr><th>Control</th><th>MIDI</th><th></th></tr></thead><tbody></tbody></table>
        </details>`;
      const sel = $<HTMLSelectElement>('#midi-input', body);
      sel.onchange = () => midi.selectInput(sel.value);
      $('#ctl-test-start', body).onclick = () => this.startControllerTest();
      this.renderControllerTest();
      const mon = $<HTMLInputElement>('#midi-mon', body);
      mon.onchange = () => {
        midi.monitor = mon.checked;
      };
      $('#midi-mon-clear', body).onclick = () => {
        midi.monitorLog = [];
        this.renderController(false);
      };
      const invert = (id: string, match: (control: string) => boolean) => {
        const box = $<HTMLInputElement>(id, body);
        box.onchange = () => {
          midi.mapper.setBindings(midi.mapper.getBindings().map((b) => (match(b.control) ? { ...b, invert: box.checked } : b)));
          midi.saveBindings();
          this.renderController(true);
        };
      };
      invert('#tempo-inv', (c) => /^deck\d\.tempo$/.test(c));
      invert('#xf-inv', (c) => c === 'mixer.crossfader');
      $('#map-reset', body).onclick = () => {
        if (confirm(preset ? `Replace your MIDI mapping with the ${preset.name} preset?` : 'Remove every binding for this controller?')) {
          midi.resetBindings();
          this.renderController(true);
        }
      };
      $<HTMLInputElement>('#soft-to', body).onchange = (e) => midi.setSoftTakeover((e.target as HTMLInputElement).checked);
      const fileName = (midi.input?.name ?? 'controller').replace(/[^\w-]+/g, '-').toLowerCase();
      $('#map-export', body).onclick = () => download(`endodj-mapping-${fileName}.json`, midi.exportBindings(), 'application/json');
      $('#map-import', body).onclick = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.onchange = async () => {
          const f = input.files?.[0];
          if (!f) return;
          try {
            midi.importBindings(await f.text());
            this.toast('Mapping imported.');
            this.renderController(true);
          } catch (e) {
            this.toast((e as Error).message, true);
          }
        };
        input.click();
      };
      const tbody = $('#map-table tbody', body);
      tbody.innerHTML = this.learnableControls()
        .map(({ control, kind }) => {
          const bs = midi.mapper.bindingsFor(control);
          return `<tr><td class="mono">${esc(control)}</td><td class="mono">${bs.map((b) => esc(this.describeBinding(b))).join('<br>') || '<span class="muted">—</span>'}</td>
            <td><button data-learn="${esc(control)}" data-kind="${kind}">Learn</button></td></tr>`;
        })
        .join('');
      tbody.querySelectorAll<HTMLButtonElement>('[data-learn]').forEach((b) => {
        b.onclick = () => {
          const control = b.dataset.learn!;
          midi.learn(control, b.dataset.kind as ControlKind, (bound) => {
            this.toast(`Learned ${control}: ${this.describeBinding(bound)}`);
            this.renderController(true);
          });
          setText($('#learn-status', body), `Move/press the control for ${control} on your controller${midi.mapper.shiftHeld ? ' (SHIFT layer)' : ''}… (Esc to cancel)`);
        };
      });
    }
    const sel = $<HTMLSelectElement>('#midi-input', body);
    const opts = ['<option value="">— none —</option>']
      .concat(midi.inputs().map((i) => `<option value="${esc(i.id)}">${esc(i.name ?? i.id)}</option>`))
      .join('');
    if (sel.innerHTML !== opts) sel.innerHTML = opts;
    sel.value = midi.input?.id ?? '';
    const monEl = $('#midi-monitor', body);
    monEl.textContent = midi.monitorLog.slice(-60).join('\n');
    monEl.scrollTop = monEl.scrollHeight;
  }

  private settingsTab: SettingsTab = 'general';

  private async openSettings(tab: SettingsTab = this.settingsTab, guide?: string): Promise<void> {
    this.settingsTab = tab;
    const dlg = $('#settings-dlg') as HTMLDialogElement;
    dlg.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => {
      setClass(b, 'on', b.dataset.tab === tab);
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    });
    const body = $('#settings-body');
    if (!dlg.open) dlg.showModal();
    if (tab === 'guides') {
      renderGuides(body, (selector) => this.spotlight(selector), guide);
      return;
    }
    if (tab === 'general') {
      this.renderGeneralSettings(body);
      return;
    }
    const eng = this.app.engine;
    const devices = await eng.listOutputDevices();
    if (this.settingsTab !== tab) return; // another tab was opened while the devices were listed
    const multiOk = eng.maxOutputChannels >= 4;
    body.innerHTML = `
      <h3>Audio output</h3>
      <div class="field"><span>Output device</span>
        ${
          eng.canSelectOutput
            ? `<select id="out-dev" aria-label="Output device">${devices.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || `Output ${i + 1}`)}</option>`).join('') || '<option value="">System default</option>'}</select>
               <button id="dev-names" title="Browsers hide device names until microphone permission is granted">Show names</button>`
            : '<span class="muted">Your browser uses the system default output.</span>'
        }</div>
      <div class="field"><span>Headphone cue routing</span><select id="out-mode">
        <option value="stereo">Stereo — master only</option>
        <option value="split">Split — left: headphones (cue), right: master (mono)</option>
        <option value="multi" ${multiOk ? '' : 'disabled'}>4 channels — 1/2 master, 3/4 headphones${multiOk ? '' : ' (device has < 4 outputs)'}</option>
      </select></div>
      <p class="muted">Device reports ${eng.maxOutputChannels} output channels. Sample rate ${eng.ctx.sampleRate} Hz, base latency ${Math.round(eng.ctx.baseLatency * 1000)} ms.</p>
      <h3>Mixing</h3>
      <div class="field"><span>Sampler volume</span><input id="smp-vol" aria-label="Sampler volume" type="range" min="0" max="1" step="0.01" value="${this.app.sampler.volume}" /></div>
      <div class="field"><span>Auto-gain</span><label class="inline"><input type="checkbox" id="auto-gain" ${this.app.autoGain ? 'checked' : ''}/> level every track to the same loudness (sets TRIM on load)</label></div>`;
    const mode = $<HTMLSelectElement>('#out-mode', body);
    mode.value = eng.outputMode;
    mode.onchange = () => eng.setOutputMode(mode.value as OutputMode);
    const dev = body.querySelector<HTMLSelectElement>('#out-dev');
    if (dev) {
      const cur = (eng.ctx as AudioContext & { sinkId?: string }).sinkId;
      if (typeof cur === 'string' && cur) dev.value = cur;
      dev.onchange = async () => {
        try {
          await eng.setOutputDevice(dev.value);
          this.toast('Output device changed.');
          void this.openSettings('audio');
        } catch (e) {
          this.toast((e as Error).message, true);
        }
      };
      $('#dev-names', body).onclick = async () => {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ audio: true });
          s.getTracks().forEach((t) => t.stop());
          void this.openSettings('audio');
        } catch {
          this.toast('Permission denied — device names stay hidden.', true);
        }
      };
    }
    $<HTMLInputElement>('#auto-gain', body).onchange = (e) => this.app.setAutoGain((e.target as HTMLInputElement).checked);
    const vol = $<HTMLInputElement>('#smp-vol', body);
    vol.oninput = () => this.app.sampler.setVolume(parseFloat(vol.value));
  }

  private renderGeneralSettings(body: HTMLElement): void {
    const p = this.prefs;
    body.innerHTML = `
      <h3>Look &amp; feel</h3>
      <div class="field"><span>Theme</span><select id="pref-theme">
        <option value="endo">Aero — sky, glass and bubbles</option>
        <option value="classic">Classic — plain dark</option></select></div>
      <div class="field"><span>Sky</span><label class="inline"><input type="checkbox" id="pref-dark" ${p.mode === 'dark' ? 'checked' : ''}/> night (also the switch in the top bar)</label></div>
      <div class="field"><span>Jog platters</span><label class="inline"><input type="checkbox" id="pref-platters" ${p.platters ? 'checked' : ''}/> round platters on the decks (drag to scratch)</label></div>
      <div class="field"><span>Layout</span><label class="inline"><input type="checkbox" id="pref-compact" ${p.compact ? 'checked' : ''}/> compact decks (bigger song list)</label></div>
      <div class="field"><span>Performance</span><label class="inline"><input type="checkbox" id="pref-lowfx" ${p.lowFx ? 'checked' : ''}/> reduce visual effects (for older laptops)</label></div>
      <h3>Library</h3>
      <div class="field"><span>Tracks</span><span>${this.app.library.tracks.size}</span></div>
      <h3>Spotify</h3>
      <div id="sp-settings"></div>
      <h3>Updates</h3>
      ${
        native
          ? `<div class="field"><span>EndoDJ ${esc(this.update?.current ?? '')}</span><span id="update-status">${esc(updateText(this.update))}</span></div>
             <div class="field"><span></span><button id="update-check">Check for updates</button>
               <button id="update-install" class="on" ${this.update?.status === 'ready' ? '' : 'hidden'}>Restart to update</button></div>
             <p class="muted">New versions download automatically in the background and install when you restart EndoDJ.</p>`
          : '<p class="muted">You are running the web version: reload the page to get the latest build.</p>'
      }
      <p class="muted">New here? Open the <b>Guides</b> tab for a walk-through of every part of EndoDJ.</p>`;
    this.library.spotify.renderSetup($('#sp-settings', body));
    const theme = $<HTMLSelectElement>('#pref-theme', body);
    theme.value = p.theme;
    theme.onchange = () => this.setPrefs({ theme: theme.value as Prefs['theme'] });
    const dark = $<HTMLInputElement>('#pref-dark', body);
    dark.onchange = () => {
      this.setPrefs({ mode: dark.checked ? 'dark' : 'light' });
      $('#mode-btn').setAttribute('aria-checked', String(dark.checked));
    };
    const platters = $<HTMLInputElement>('#pref-platters', body);
    platters.onchange = () => {
      this.setPrefs({ platters: platters.checked });
      document.querySelectorAll<HTMLElement>('.platter-col').forEach((c) => (c.hidden = !platters.checked));
    };
    const compact = $<HTMLInputElement>('#pref-compact', body);
    compact.onchange = () => this.setPrefs({ compact: compact.checked });
    const lowfx = $<HTMLInputElement>('#pref-lowfx', body);
    lowfx.onchange = () => this.setPrefs({ lowFx: lowfx.checked });
    body.querySelector<HTMLButtonElement>('#update-check')?.addEventListener('click', () => void native?.updates.check());
    body.querySelector<HTMLButtonElement>('#update-install')?.addEventListener('click', () => void native?.updates.install());
  }

  // ------------------------------------------------------------------ updates (desktop app)

  private update: UpdateState | null = null;

  private watchUpdates(): void {
    if (!native) return;
    const apply = (s: UpdateState | null) => {
      if (!s) return;
      this.update = { ...this.update, ...s };
      $('#update-btn').hidden = s.status !== 'ready';
      const box = document.querySelector<HTMLElement>('#update-status');
      if (box) setText(box, updateText(this.update));
      const install = document.querySelector<HTMLElement>('#update-install');
      if (install) install.hidden = s.status !== 'ready';
    };
    native.updates.onChange(apply);
    void native.updates.state().then(apply);
    $('#update-btn').onclick = () => void native!.updates.install();
  }

  /** Close Settings and point at a control for a few seconds ("Show me" in the guides). */
  private spotlight(selector: string): void {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el || el.offsetParent === null) {
      this.toast('That part is hidden right now — check Layout (top bar) or the platter setting.', true);
      return;
    }
    ($('#settings-dlg') as HTMLDialogElement).close();
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el.classList.remove('spotlight');
    void el.offsetWidth; // restart the animation
    el.classList.add('spotlight');
    window.setTimeout(() => el.classList.remove('spotlight'), 3000);
  }

  private buildDialogs(): void {
    $('#help-body').innerHTML = `
      <table>
        <tr><th></th><th>Deck A</th><th>Deck B</th></tr>
        <tr><td>Play / pause</td><td><kbd>X</kbd></td><td><kbd>.</kbd></td></tr>
        <tr><td>Cue</td><td><kbd>Z</kbd></td><td><kbd>,</kbd></td></tr>
        <tr><td>Sync</td><td><kbd>C</kbd></td><td><kbd>/</kbd></td></tr>
        <tr><td>Hot cues 1–4 (Shift = clear)</td><td><kbd>1</kbd>–<kbd>4</kbd></td><td><kbd>7</kbd>–<kbd>0</kbd></td></tr>
        <tr><td>Nudge slower / faster (hold)</td><td><kbd>A</kbd> / <kbd>S</kbd></td><td><kbd>K</kbd> / <kbd>L</kbd></td></tr>
        <tr><td>Beat jump −4 / +4</td><td><kbd>Q</kbd> / <kbd>W</kbd></td><td><kbd>O</kbd> / <kbd>P</kbd></td></tr>
        <tr><td>4-beat loop on/off</td><td><kbd>F</kbd></td><td><kbd>J</kbd></td></tr>
        <tr><td>Crossfader</td><td colspan="2"><kbd>←</kbd> / <kbd>→</kbd></td></tr>
        <tr><td>Browse library / load to free deck</td><td colspan="2"><kbd>↑</kbd> / <kbd>↓</kbd> / <kbd>Enter</kbd></td></tr>
      </table>
      <p class="muted">Mouse: drag the scrolling waveform to scrub (wheel = zoom), click the overview to seek, drag a platter to
        scratch, double-click a knob to reset it, right-click a hot cue pad to clear it, drag the bar above the song list to resize it.</p>`;
    $('#controller-dlg').addEventListener('close', () => {
      this.app.midi.cancelLearn();
      this.stopControllerTest();
    });
  }

  // ================================================================== keyboard

  private bindKeyboard(): void {
    const keys: Record<string, string> = {
      KeyX: 'deck1.play',
      KeyZ: 'deck1.cue',
      KeyC: 'deck1.sync',
      KeyA: 'deck1.nudgeDown',
      KeyS: 'deck1.nudgeUp',
      KeyQ: 'deck1.beatjumpBack',
      KeyW: 'deck1.beatjumpFwd',
      KeyF: 'deck1.beatloop5',
      Digit1: 'deck1.hotcue1',
      Digit2: 'deck1.hotcue2',
      Digit3: 'deck1.hotcue3',
      Digit4: 'deck1.hotcue4',
      Period: 'deck2.play',
      Comma: 'deck2.cue',
      Slash: 'deck2.sync',
      KeyK: 'deck2.nudgeDown',
      KeyL: 'deck2.nudgeUp',
      KeyO: 'deck2.beatjumpBack',
      KeyP: 'deck2.beatjumpFwd',
      KeyJ: 'deck2.beatloop5',
      Digit7: 'deck2.hotcue1',
      Digit8: 'deck2.hotcue2',
      Digit9: 'deck2.hotcue3',
      Digit0: 'deck2.hotcue4',
    };
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT') return (t as HTMLInputElement).type !== 'range' && (t as HTMLInputElement).type !== 'checkbox';
      return t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
    };
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.app.midi.cancelLearn();
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      let control = keys[e.code];
      if (control) {
        e.preventDefault();
        if (e.repeat) return;
        if (e.shiftKey && control.includes('.hotcue')) control = control.replace('.hotcue', '.hotcueClear');
        this.control(control, 1);
        return;
      }
      if ((e.target as HTMLInputElement).type === 'range' && e.code.startsWith('Arrow')) return; // the focused slider moves
      switch (e.code) {
        case 'ArrowLeft':
        case 'ArrowRight': {
          e.preventDefault();
          const d = e.code === 'ArrowLeft' ? -0.05 : 0.05;
          this.control('mixer.crossfader', Math.max(0, Math.min(1, this.app.engine.crossfader + d)), 'knob');
          break;
        }
        case 'ArrowUp':
        case 'ArrowDown':
          e.preventDefault();
          this.library.browse(e.code === 'ArrowUp' ? -1 : 1);
          break;
        case 'Enter':
          // the song list is hidden (Loop Lab / Visualizer), or Enter is pressing a focused button / link
          if (!this.library.listVisible || (e.target as HTMLElement).closest('button, a, summary')) break;
          e.preventDefault();
          this.app.loadSelectedToFreeDeck();
          break;
      }
    });
    window.addEventListener('keyup', (e) => {
      const control = keys[e.code];
      if (!control || isTyping(e)) return;
      if (control.endsWith('nudgeDown') || control.endsWith('nudgeUp') || control.endsWith('.cue') || control.includes('.hotcue')) {
        this.control(control, 0);
      }
    });
  }

  // ================================================================== render loop

  private tick(): void {
    const eng = this.app.engine;
    // canvases first, DOM text / class writes after: no layout is forced between them
    for (const ui of this.decks) {
      ui.overview.draw();
      ui.zoom.draw();
      if (this.prefs.platters) ui.platter.draw();
    }
    this.drawMeter(this.meters[0], meterLevel(eng.strips[0].meter, this.meterBuf));
    this.drawMeter(this.meters[1], meterLevel(eng.strips[1].meter, this.meterBuf));
    this.drawMeter(this.meters[2], meterLevel(eng.masterMeter, this.meterBuf), true);
    this.visuals.draw();
    eng.decks.forEach((deck, i) => this.renderDeck(this.decks[i], deck));
    setClass(this.recBtn, 'on', eng.recording);
    setText(this.recTime, eng.recording ? fmtTime((performance.now() - this.recStart) / 1000) : '');
    if (++this.frame % 15 === 0) this.syncControls();
    requestAnimationFrame(this.tickFn);
  }
}

function updateText(u: UpdateState | null): string {
  switch (u?.status) {
    case 'checking':
      return 'Checking for updates…';
    case 'current':
      return 'Up to date';
    case 'downloading':
      return `Downloading ${u.version ?? 'update'} (${u.percent}%)…`;
    case 'ready':
      return `Version ${u.version} is ready — restart to install`;
    case 'error':
      return `Could not check for updates: ${u.error}`;
    case 'dev':
      return 'Updates are off in development builds';
    default:
      return '';
  }
}
