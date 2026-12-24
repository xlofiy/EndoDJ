/**
 * The visuals stage: analyses the sound once per frame and draws the chosen 3D scene. Two WebGL
 * canvases let one scene crossfade into the next (used by the auto-changer). Used by the panel in the
 * main window, the visuals window on a second monitor and the video capture.
 */
import { GLRenderer } from './gl';
import type { Scene, VizBeat, VizFrame } from './scene';
import { SCENES } from './scenes';
import type { VizSource } from './source';
import { bandLevels, beatPulse, nextScene } from './vizmath';

export type VizMode = string;
export type { VizBeat };

export const VIZ_MODES: { id: VizMode; name: string }[] = SCENES.map((s) => ({ id: s.id, name: s.name }));
export const isVizMode = (m: unknown): m is VizMode => SCENES.some((s) => s.id === m);
/** render height cap in pixels (the soft upscale is part of the look, like a 90s screensaver) */
const MAX_LINES = 720;
const sceneOf = (id: VizMode): Scene => SCENES.find((s) => s.id === id) ?? SCENES[0];
const SCENE_IDS = SCENES.map((s) => s.id);

interface Layer {
  canvas: HTMLCanvasElement;
  gl: GLRenderer;
  scene: Scene;
}

export class VizStage {
  calm = false;
  /** ids of the scenes left out of the cycle: the one compiled ahead is the next enabled one */
  off: readonly string[] = [];
  private frame: VizFrame;
  private lastBeat = -1;
  /** the level, smoothed over ~2 s: the scene clock's rate follows it */
  private pace = 0;
  /** the layer on screen, and the one fading in (during a crossfade) */
  private front: Layer;
  private back: Layer;
  private fade = -1; // 0…1 while crossfading, -1 otherwise
  /** 3D render scale (fraction of the canvas size): lowered automatically when frames get slow */
  private scale = 0.75;
  private slowFrames = 0;
  private fastFrames = 0;

  constructor(
    canvasA: HTMLCanvasElement,
    canvasB: HTMLCanvasElement,
    private source: VizSource,
    opts: { preserve?: boolean; scale?: number } = {},
  ) {
    this.front = { canvas: canvasA, gl: new GLRenderer(canvasA, opts.preserve), scene: SCENES[0] };
    this.back = { canvas: canvasB, gl: new GLRenderer(canvasB, opts.preserve), scene: SCENES[0] };
    canvasB.style.opacity = '0';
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

  /** can this computer draw the 3D visuals at all? */
  get webgl(): boolean {
    return !!this.front.gl.gl;
  }

  get mode(): VizMode {
    return this.fade >= 0 ? this.back.scene.id : this.front.scene.id;
  }

  /** Switch scene: crossfades when `smooth`, else cuts. */
  setMode(mode: VizMode, smooth = false): void {
    const scene = sceneOf(mode);
    if (scene.id === this.mode) return;
    if (!smooth) {
      this.front.scene = scene;
      this.fade = -1;
      this.back.canvas.style.opacity = '0';
      this.back.gl.warm(this.after(scene));
      return;
    }
    if (this.fade >= 0) this.finishFade(); // a change mid-fade: the half-faded scene takes over, no pop
    this.back.scene = scene;
    this.fade = 0;
  }

  private finishFade(): void {
    [this.front, this.back] = [this.back, this.front];
    this.front.canvas.style.opacity = '1';
    this.back.canvas.style.opacity = '0';
    this.front.canvas.style.zIndex = '0';
    this.back.canvas.style.zIndex = '1';
    this.fade = -1;
    // the next scene in the set will fade in on this layer: compile it now, between changes
    this.back.gl.warm(this.after(this.front.scene));
  }

  private after(scene: Scene): Scene {
    return sceneOf(nextScene(SCENE_IDS, this.off, scene.id, 1));
  }

  /** the canvas showing the current scene (video capture reads it) */
  get canvas(): HTMLCanvasElement {
    return this.fade >= 0 ? this.back.canvas : this.front.canvas;
  }

  /** `cost` (ms the last frame took) adapts the resolution so slower computers stay smooth */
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
    // scenes move a little faster with the energy of the music, eased so each kick does not surge the motion
    this.pace += (f.bands.level - this.pace) * Math.min(1, dt / 2);
    f.t += dt * (this.calm ? 0.7 : 0.85 + this.pace * 0.5);
    f.hue = (f.hue + dt * (this.calm ? 2 : 4 + f.bands.high * 30)) % 360;
    this.adapt(cost);
    this.render(this.front, f, beat);
    if (this.fade >= 0) {
      this.fade = Math.min(1, this.fade + dt / (this.calm ? 5 : 3));
      this.render(this.back, f, beat);
      this.back.canvas.style.opacity = String(this.fade);
      if (this.fade >= 1) this.finishFade(); // the new scene is fully in: it becomes the front layer
    }
  }

  private render(layer: Layer, f: VizFrame, beat: VizBeat | null): void {
    const c = layer.canvas;
    // at most MAX_LINES tall, scaled up by the browser: a 4K monitor costs no more than a laptop
    const k = this.scale * Math.min(1, MAX_LINES / Math.max(1, c.clientHeight));
    const w = Math.max(1, Math.round(c.clientWidth * k));
    const h = Math.max(1, Math.round(c.clientHeight * k));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    layer.gl.draw(c, layer.scene, f, beat?.beat ?? 0);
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
}
