/** Types shared by the 3D visuals. */
import type { Bands } from './vizmath';

/** A 3D scene: one GLSL fragment shader body, appended to the shared COMMON header (see shaders.ts). */
export interface Scene {
  id: string;
  name: string;
  /** must define `void main()` and write gl_FragColor; may use everything in COMMON */
  glsl: string;
}

/** what the visuals follow: the beat of the deck on air (null when nothing plays) */
export interface VizBeat {
  phase: number; // 0…1 within the beat
  beat: number; // beat number (bars = beat / 4)
}

/** one frame of analysed sound (filled in place by the stage) */
export interface VizFrame {
  freq: Uint8Array<ArrayBuffer>;
  wave: Float32Array<ArrayBuffer>;
  bands: Bands;
  /** 1 on the beat, decaying until the next one (already softened in Calm mode) */
  pulse: number;
  onBeat: boolean;
  /** scene clock (s): runs a little faster when the music is energetic */
  t: number;
  dt: number;
  /** slowly drifting hue, 0…360 */
  hue: number;
  calm: boolean;
}
