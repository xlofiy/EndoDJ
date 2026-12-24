/**
 * Visuals: a panel at the top of the window (in place of the scrolling waveforms), opened with the
 * Visuals button in the top bar or V. Shows decks, Automix countdown and the next queued tracks, can
 * fill the window (Expand) and can play on another monitor (desktop app: a fullscreen window on the
 * chosen display; browser: a window to drag there). The other window gets the sound analysis over
 * a BroadcastChannel, so Automix and the decks keep running here.
 */
import type { App } from '../app/app';
import { AUTOMIX_ID, native } from '../library/library';
import { findLoop } from '../loops/catalog';
import { LOOP_PREFIX } from '../app/suggest';
import { esc, type LibraryView } from './library-view';
import { AnalyserSource } from './viz/source';
import { isVizMode, VIZ_MODES, VizStage, type VizMode } from './viz/stage';
import { crossfaderGains, faderToGain } from '../audio/mixmath';
import { AUTO_COOLDOWN, autoChange, beatPosition, nextScene, type VizAuto } from './viz/vizmath';

export const VIZ_CHANNEL = 'endodj-visuals';

/** messages between the main window and the visuals window */
export type VizMessage =
  | { type: 'hello' }
  | { type: 'bye' }
  | { type: 'settings'; mode: VizMode; calm: boolean; sampleRate: number; info: boolean; off: string[] }
  | { type: 'frame'; freq: Uint8Array; wave: Float32Array; beat: { phase: number; beat: number } | null; dt: number }
  | { type: 'info'; now: string; next: string };

interface Display {
  id: number;
  label: string;
  width: number;
  height: number;
  primary: boolean;
  current: boolean;
}

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const VIZ_IDS = VIZ_MODES.map((m) => m.id);

export class VisualsPanel {
  private stage: VizStage | null = null;
  /** `off`: ids of the scenes left out of the cycle (by id, so scenes added later come in on) */
  private prefs: { mode: VizMode; calm: boolean; info: boolean; display: number | null; auto: VizAuto; off: string[] } = (() => {
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const base = { mode: 'bryce' as VizMode, calm, info: true, display: null as number | null, auto: 'song' as VizAuto, off: [] as string[] };
    try {
      const saved = JSON.parse(localStorage.getItem('endodj.viz.v2') ?? '{}') as Partial<typeof base>;
      const off = Array.isArray(saved.off) ? saved.off.filter((id): id is string => typeof id === 'string') : [];
      return { ...base, ...saved, mode: isVizMode(saved.mode) ? saved.mode : base.mode, off };
    } catch {
      return base;
    }
  })();
  private open = false;
  /** a visuals window (other monitor) is listening */
  private external = false;
  private channel: BroadcastChannel | null = typeof BroadcastChannel === 'function' ? new BroadcastChannel(VIZ_CHANNEL) : null;
  private popup: Window | null = null;
  private displays: Display[] = [];
  private beat = { phase: 0, beat: 0 };
  private lastFrame = 0;
  private lastCost = 0;
  private hudKey = '';
  /** what the auto-changer saw last frame: the on-air track and its beat */
  private autoTrack: string | null = null;
  private autoBeat = -1;
  private autoAt = -Infinity;

  constructor(
    private app: App,
    private library: LibraryView,
    private toast: (m: string, e?: boolean) => void,
  ) {}

  init(): void {
    $('#viz-btn').onclick = () => this.setOpen(!this.open);
    const sel = $<HTMLSelectElement>('#viz-mode');
    sel.innerHTML = VIZ_MODES.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
    sel.onchange = () => this.setMode(sel.value as VizMode);
    const auto = $<HTMLSelectElement>('#viz-auto');
    auto.onchange = () => this.save({ auto: auto.value as VizAuto });
    $('#viz-prev').onclick = () => this.step(-1);
    $('#viz-next-style').onclick = () => this.step(1);
    const list = $('#viz-scenes-list');
    list.innerHTML = VIZ_MODES.map((m) => `<label><input type="checkbox" value="${m.id}" /> ${esc(m.name)}</label>`).join('');
    list.onchange = (e) => {
      const box = e.target as HTMLInputElement;
      const off = box.checked ? this.prefs.off.filter((id) => id !== box.value) : [...this.prefs.off, box.value];
      if (VIZ_MODES.every((m) => off.includes(m.id))) {
        box.checked = true; // never zero scenes in the cycle
        this.toast('Keep at least one scene ticked.');
        return;
      }
      this.save({ off });
    };
    $('#viz-scenes').onclick = () => $<HTMLDialogElement>('#viz-scenes-dlg').showModal();
    $('#viz-scenes-all').onclick = () => this.save({ off: [] });
    const calm = $<HTMLInputElement>('#viz-calm');
    calm.onchange = () => this.save({ calm: calm.checked });
    const info = $<HTMLInputElement>('#viz-info-on');
    info.onchange = () => this.save({ info: info.checked });
    $('#viz-big').onclick = () => this.setBig(!$('#visuals').classList.contains('big'));
    $('#viz-close').onclick = () => this.setOpen(false);
    $('#viz-open-queue').onclick = () => this.library.openQueue();
    $<HTMLSelectElement>('#viz-screen').onchange = (e) => this.save({ display: Number((e.target as HTMLSelectElement).value) || null });
    $('#viz-output').onclick = () => void (this.external ? this.closeExternal() : this.openExternal());
    this.channel?.addEventListener('message', (e: MessageEvent<VizMessage>) => {
      if (e.data.type === 'hello') {
        this.external = true;
        this.sendSettings();
        this.sendInfo();
      } else if (e.data.type === 'bye') {
        this.external = false;
      }
      this.renderControls();
    });
    native?.visuals?.onClosed(() => {
      this.external = false;
      this.renderControls();
    });
    window.addEventListener('beforeunload', () => this.channel?.postMessage({ type: 'bye' } satisfies VizMessage));
    // V opens / closes the panel, Esc shrinks it (not while typing, not under a dialog)
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      const typing = (t.tagName === 'INPUT' && !['checkbox', 'range', 'radio'].includes((t as HTMLInputElement).type)) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
      if (typing || e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' && $('#visuals').classList.contains('big')) {
        this.setBig(false);
        e.preventDefault();
      } else if (e.key === 'v' || e.key === 'V') {
        this.setOpen(!this.open);
        e.preventDefault();
      }
    });
    window.setInterval(() => {
      this.updateHud();
      if (this.external) this.sendInfo();
    }, 500);
    this.renderControls();
  }

  private save(patch: Partial<VisualsPanel['prefs']>): void {
    this.prefs = { ...this.prefs, ...patch };
    try {
      localStorage.setItem('endodj.viz.v2', JSON.stringify(this.prefs));
    } catch {
      /* storage unavailable */
    }
    this.renderControls();
    this.sendSettings();
  }

  private setMode(mode: VizMode): void {
    this.save({ mode });
  }

  private step(d: number): void {
    this.setMode(nextScene(VIZ_IDS, this.prefs.off, this.prefs.mode, d));
  }

  private setOpen(open: boolean): void {
    this.open = open;
    $('#visuals').hidden = !open;
    $('#waveforms').hidden = open; // the panel takes the scrolling waveforms' place
    $('#viz-btn').classList.toggle('on', open);
    $('#viz-btn').setAttribute('aria-pressed', String(open));
    if (!open) this.setBig(false);
    if (open) void this.loadDisplays();
    this.hudKey = '';
    this.updateHud();
  }

  private setBig(big: boolean): void {
    const v = $('#visuals');
    v.classList.toggle('big', big);
    $('#viz-big').setAttribute('aria-pressed', String(big));
    $('#viz-big').textContent = big ? 'Shrink' : 'Expand';
  }

  private renderControls(): void {
    $<HTMLSelectElement>('#viz-mode').value = this.prefs.mode;
    $<HTMLInputElement>('#viz-calm').checked = this.prefs.calm;
    $<HTMLSelectElement>('#viz-auto').value = this.prefs.auto;
    $<HTMLInputElement>('#viz-info-on').checked = this.prefs.info;
    document.querySelectorAll<HTMLInputElement>('#viz-scenes-list input').forEach((b) => (b.checked = !this.prefs.off.includes(b.value)));
    const out = $('#viz-output');
    out.textContent = this.external ? 'Stop second screen' : native?.visuals ? 'Show on screen' : 'Open in a window';
    out.classList.toggle('on', this.external);
    $('#viz-btn').classList.toggle('live', this.external);
  }

  /** monitors (desktop app: real names and sizes; browser: the Window Management API if allowed) */
  private async loadDisplays(): Promise<void> {
    const sel = $<HTMLSelectElement>('#viz-screen');
    if (native?.visuals) {
      this.displays = (await native.visuals.displays()) ?? [];
    } else {
      sel.hidden = true; // a browser can only open a window: drag it to the other monitor
      $('#viz-screen-label').hidden = true;
      return;
    }
    // default: a monitor other than the one EndoDJ is on
    const pick = this.prefs.display ?? this.displays.find((d) => !d.current)?.id ?? this.displays[0]?.id ?? null;
    sel.innerHTML = this.displays
      .map((d, i) => `<option value="${d.id}">${i + 1}. ${esc(d.label)} — ${d.width}×${d.height}${d.current ? ' (this window)' : ''}${d.primary ? ' · main' : ''}</option>`)
      .join('');
    if (pick !== null) sel.value = String(pick);
    if (this.displays.length < 2) sel.title = 'Only one monitor is connected: the visuals open fullscreen on it (Esc in the visuals to leave fullscreen)';
  }

  private async openExternal(): Promise<void> {
    if (native?.visuals) {
      await this.loadDisplays();
      const id = Number($<HTMLSelectElement>('#viz-screen').value);
      if (!(await native.visuals.open(Number.isFinite(id) ? id : null))) this.toast('Could not open the visuals window.', true);
      return; // the window says hello when it is ready
    }
    this.popup = window.open(`${location.pathname}?visuals=1`, 'endodj-visuals', 'popup,width=1280,height=720');
    if (!this.popup) this.toast('The browser blocked the window: allow pop-ups for EndoDJ.', true);
    else this.toast('Drag the visuals window to the other monitor, then double-click it for fullscreen.');
  }

  private closeExternal(): void {
    if (native?.visuals) void native.visuals.close();
    this.popup?.close();
    this.channel?.postMessage({ type: 'bye' } satisfies VizMessage);
    this.external = false;
    this.renderControls();
  }

  private sendSettings(): void {
    if (!this.external || !this.channel) return;
    const sr = this.app.engine.ctx.sampleRate;
    this.channel.postMessage({ type: 'settings', mode: this.prefs.mode, calm: this.prefs.calm, info: this.prefs.info, sampleRate: sr, off: this.prefs.off } satisfies VizMessage);
  }

  private nowNext(): { now: string; next: string } {
    const onAir = this.onAir();
    const now = onAir?.track ? `${onAir.track.title}${onAir.track.artist ? ` — ${onAir.track.artist}` : ''}` : '';
    const chip = $('#am-chip');
    return { now, next: this.app.automix.enabled ? chip.textContent ?? '' : '' };
  }

  /** the deck the audience hears most: channel fader × crossfader, among the playing decks */
  private onAir() {
    const eng = this.app.engine;
    const xf = crossfaderGains(eng.crossfader, eng.crossfaderCurve);
    let best: (typeof eng.decks)[number] | undefined;
    let loudest = -1;
    eng.decks.forEach((d, i) => {
      const g = faderToGain(eng.strips[i].values.volume) * xf[i];
      if (d.playing && d.track && g > loudest) [best, loudest] = [d, g];
    });
    return best;
  }

  private sendInfo(): void {
    if (!this.channel) return;
    this.channel.postMessage({ type: 'info', ...this.nowNext() } satisfies VizMessage);
  }

  /** decks, Automix status and the next queued tracks (twice a second while open) */
  private updateHud(): void {
    if (!this.open) return;
    const lib = this.app.library;
    const eng = this.app.engine;
    $('.viz-info').hidden = !this.prefs.info;
    const deckLine = (i: number) => {
      const d = eng.decks[i];
      const t = d.track;
      const state = d.playing ? '▶' : t ? '❚❚' : '—';
      return `<div class="viz-deck deck-${i}"><b>${i ? 'B' : 'A'}</b> ${state} ${t ? `${esc(t.title)} <span class="muted">${esc(t.artist)}${d.grid ? ` · ${d.effectiveBpm.toFixed(1)} BPM` : ''}</span>` : '<span class="muted">empty</span>'}</div>`;
    };
    const q = lib.playlist(AUTOMIX_ID);
    const upcoming = q ? q.trackIds.slice(q.cursor ?? 0, (q.cursor ?? 0) + 5) : [];
    const name = (id: string) => {
      if (id.startsWith(LOOP_PREFIX)) return `＋ ${esc(findLoop(id.slice(LOOP_PREFIX.length))?.name ?? 'loop')} <span class="muted">(layer)</span>`;
      const r = lib.tracks.get(id);
      return r ? `${esc(r.title)} <span class="muted">${esc(r.artist)}${r.bpm > 0 ? ` · ${r.bpm.toFixed(0)}` : ''}</span>` : '<span class="muted">missing track</span>';
    };
    const status = this.app.automix.enabled ? $('#am-chip').textContent || 'Automix on' : 'Automix off — switch it on in the Automix queue';
    const decks = deckLine(0) + deckLine(1);
    const queue = upcoming.length ? upcoming.map((id) => `<li>${name(id)}</li>`).join('') : '<li class="muted">The queue is empty</li>';
    const key = `${decks}\n${status}\n${queue}`;
    if (key === this.hudKey) return; // keep the DOM still when nothing changed
    this.hudKey = key;
    $('.viz-decks').innerHTML = decks;
    $('.viz-next').textContent = status;
    $('.viz-queue').innerHTML = queue;
  }

  /** one frame: draws the panel when it is open, and feeds the visuals window when one listens */
  private sendFreq: Uint8Array<ArrayBuffer> | null = null;
  private sendWave: Float32Array<ArrayBuffer> | null = null;

  draw(): void {
    if (!this.open && !this.external) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    const deck = this.onAir();
    const beat = deck?.grid ? beatPosition(deck.grid, deck.time, this.beat) : null;
    // the auto-changer: a continuing set of scenes that moves on with the music
    const track = deck?.track?.id ?? null;
    const beatNo = beat ? beat.beat : -1;
    const since = (now - this.autoAt) / 1000;
    if (autoChange(this.prefs.auto, this.autoTrack, track, this.autoBeat, beatNo, since)) {
      this.step(1);
      this.autoAt = now;
    }
    if (since >= AUTO_COOLDOWN) {
      // during the cooldown keep the old track: a change that sticks still counts once it is over
      if (track) this.autoTrack = track;
      this.autoBeat = beatNo;
    }
    if (!this.stage) {
      this.stage = new VizStage($<HTMLCanvasElement>('#viz-a'), $<HTMLCanvasElement>('#viz-b'), new AnalyserSource(this.app.engine.masterMeter));
      this.stage.off = this.prefs.off;
      this.stage.setMode(this.prefs.mode); // the first scene cuts in, later changes crossfade
      if (!this.stage.webgl) this.toast('This computer cannot draw the 3D visuals: WebGL is turned off or not supported by the graphics driver.', true);
    }
    if (this.open && $('#visuals').clientWidth) {
      this.stage.setMode(this.prefs.mode, true);
      this.stage.off = this.prefs.off;
      this.stage.calm = this.prefs.calm;
      this.stage.draw(beat, dt, this.lastCost);
      this.lastCost = performance.now() - now;
    }
    if (this.external && this.channel) {
      const m = this.app.engine.masterMeter;
      const freq = (this.sendFreq ??= new Uint8Array(m.frequencyBinCount)); // reused: postMessage clones it
      const wave = (this.sendWave ??= new Float32Array(m.fftSize));
      m.getByteFrequencyData(freq);
      m.getFloatTimeDomainData(wave);
      this.channel.postMessage({ type: 'frame', freq, wave, beat: beat ? { phase: beat.phase, beat: beat.beat } : null, dt } satisfies VizMessage);
    }
  }
}
