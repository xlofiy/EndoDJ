/**
 * The visualizer stage: analyses the sound once per frame and draws the chosen style on a 2D or a
 * WebGL canvas (a canvas can only have one kind of context, so there are two, one shown at a time).
 * Used by the panel in the main window, the visuals window on a second monitor and video capture.
 */
import { Canvas2DRenderer, type Mode2D, type VizBeat, type VizFrame } from './canvas2d';
import { GLRenderer } from './gl';
import type { Mode3D } from './shaders';
import type { VizSource } from './source';
import { bandLevels, beatPulse } from './vizmath';

export type VizMode = Mode2D | Mode3D;
export type { VizBeat };

export const VIZ_MODES: { id: VizMode; name: string; kind: '3d' | '2d' }[] = [
  { id: 'bryce', name: 'Bryce Valley', kind: '3d' },
  { id: 'orbs', name: 'Chrome Orbs', kind: '3d' },
  { id: 'ocean', name: 'Aqua Waves', kind: '3d' },
  { id: 'hills', name: 'Bliss Hills', kind: '3d' },
  { id: 'glasstunnel', name: 'Glass Tunnel', kind: '3d' },
  { id: 'crystals', name: 'Crystal Garden', kind: '3d' },
  { id: 'swoosh', name: 'Vista Swoosh', kind: '2d' },
  { id: 'aurora', name: 'Aurora', kind: '2d' },
  { id: 'bubbles', name: 'Aero Bubbles', kind: '2d' },
  { id: 'bars', name: 'Spectrum', kind: '2d' },
  { id: 'tunnel', name: 'Beat Tunnel', kind: '2d' },
  { id: 'scope', name: 'Oscilloscope', kind: '2d' },
];
export const isVizMode = (m: unknown): m is VizMode => VIZ_MODES.some((x) => x.id === m);
const is3D = (m: VizMode): m is Mode3D => VIZ_MODES.find((x) => x.id === m)?.kind === '3d';

export class VizStage {
  mode: VizMode = 'bryce';
  calm = false;
  /** time runs from the stage's own clock unless the caller passes it (video capture) */
  private frame: VizFrame;
  private lastBeat = -1;
  private r2d = new Canvas2DRenderer();
  private gl: GLRenderer;
  /** 3D render scale (fraction of the canvas size): lowered automatically when frames get slow */
  private scale = 0.75;
  private slowFrames = 0;
  private fastFrames = 0;

  constructor(
    private c2d: HTMLCanvasElement,
    private cgl: HTMLCanvasElement,
    private source: VizSource,
    opts: { preserve?: boolean; scale?: number } = {},
  ) {
    this.gl = new GLRenderer(cgl, opts.preserve);
    if (opts.scale) this.scale = opts.scale;
    this.frame = {
      freq: new Uint8Array(source.bins),
      wave: new Float32Array(source.waveSize),
      bands: { bass: 0, mid: 0, high: 0, level: 0 },
      pulse: 0,
      onBeat: false,
      t: 0,
      dt: 0,
      hue: 190,
      calm: false,
    };
  }

  /** true when the chosen style is 3D and this computer can draw it */
  get webgl(): boolean {
    return !!this.gl.gl;
  }

  /**
   * Draw one frame. `cost` (ms the last frame took, if the caller measures it) adapts the 3D
   * resolution so slower computers stay smooth.
   */
  draw(beat: VizBeat | null, dt: number, cost = 0): void {
    const f = this.frame;
    this.source.getFreq(f.freq);
    this.source.getWave(f.wave);
    bandLevels(f.freq, this.source.sampleRate, f.bands);
    f.calm = this.calm;
    f.pulse = beat ? beatPulse(beat.phase) * (this.calm ? 0.3 : 1) : 0;
    f.onBeat = !!beat && beat.beat !== this.lastBeat;
    if (beat) this.lastBeat = beat.beat;
    f.dt = dt;
    // 3D scenes move a little faster with the energy of the music: they "breathe" with it
    f.t += dt * (this.calm ? 0.7 : 0.85 + f.bands.level * 0.5);
    f.hue = (f.hue + dt * (this.calm ? 2 : 4 + f.bands.high * 30)) % 360;
    const want3D = is3D(this.mode) && this.webgl;
    this.c2d.hidden = want3D;
    this.cgl.hidden = !want3D;
    if (want3D) {
      this.adapt(cost);
      const w = Math.max(1, Math.round(this.cgl.clientWidth * this.scale));
      const h = Math.max(1, Math.round(this.cgl.clientHeight * this.scale));
      if (this.cgl.width !== w || this.cgl.height !== h) {
        this.cgl.width = w;
        this.cgl.height = h;
      }
      if (this.gl.draw(this.cgl, this.mode as Mode3D, f, beat?.beat ?? 0)) return;
      this.c2d.hidden = false; // the shader failed on this GPU: show a 2D style instead
      this.cgl.hidden = true;
    }
    this.fit2d();
    this.r2d.draw(this.c2d, is3D(this.mode) ? 'aurora' : (this.mode as Mode2D), f);
  }

  /** drive the clock directly (video capture renders at a fixed frame rate) */
  setTime(t: number): void {
    this.frame.t = t;
  }

  private adapt(cost: number): void {
    if (!cost) return;
    if (cost > 28) this.slowFrames++;
    else if (cost < 12) this.fastFrames++;
    if (this.slowFrames > 20) {
      this.scale = Math.max(0.3, this.scale * 0.8);
      this.slowFrames = this.fastFrames = 0;
    } else if (this.fastFrames > 120) {
      this.scale = Math.min(1, this.scale * 1.15);
      this.slowFrames = this.fastFrames = 0;
    }
  }

  private fit2d(): void {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(this.c2d.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.c2d.clientHeight * dpr));
    if (this.c2d.width !== w || this.c2d.height !== h) {
      this.c2d.width = w;
      this.c2d.height = h;
    }
  }
}
