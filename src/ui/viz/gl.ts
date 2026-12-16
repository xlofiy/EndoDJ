/** Runs a 3D scene's fragment shader on a full-screen triangle (WebGL 1, no dependencies). */
import type { Scene, VizFrame } from './scene';
import { COMMON, VERTEX } from './shaders';

interface Program {
  prog: WebGLProgram;
  used: number;
  u: Record<'uRes' | 'uTime' | 'uBass' | 'uMid' | 'uHigh' | 'uLevel' | 'uPulse' | 'uBeat' | 'uHue', WebGLUniformLocation | null>;
}

export class GLRenderer {
  readonly gl: WebGLRenderingContext | null;
  private programs = new Map<string, Program | null>();
  private vert: WebGLShader | null = null;
  private tick = 0;
  /** compiled programs kept per canvas; crossfades need 2, the rest is a warm cache for quick switching */
  private static readonly MAX_PROGRAMS = 8;

  /** @param preserve keep the image after drawing (needed to read frames back for video capture) */
  constructor(canvas: HTMLCanvasElement, preserve = false) {
    this.gl = canvas.getContext('webgl', { antialias: false, depth: false, preserveDrawingBuffer: preserve, powerPreference: 'high-performance' });
    const gl = this.gl;
    if (!gl) return;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers the screen
  }

  /** compile on first use; null (and logged) if the shader does not compile on this GPU */
  private program(scene: Scene): Program | null {
    if (this.programs.has(scene.id)) {
      const hit = this.programs.get(scene.id)!;
      if (hit) hit.used = ++this.tick;
      return hit;
    }
    const gl = this.gl!;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader error');
      return sh;
    };
    let p: Program | null = null;
    let prog: WebGLProgram | null = null;
    let frag: WebGLShader | null = null;
    try {
      this.vert ??= compile(gl.VERTEX_SHADER, VERTEX); // shared by every scene, compiled once
      frag = compile(gl.FRAGMENT_SHADER, COMMON + scene.glsl);
      const pr = (prog = gl.createProgram()!);
      gl.attachShader(pr, this.vert);
      gl.attachShader(pr, frag);
      gl.bindAttribLocation(pr, 0, 'aPos');
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) ?? 'link error');
      const names = ['uRes', 'uTime', 'uBass', 'uMid', 'uHigh', 'uLevel', 'uPulse', 'uBeat', 'uHue'] as const;
      p = { prog: pr, used: ++this.tick, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(pr, n)])) as Program['u'] };
    } catch (e) {
      if (prog) gl.deleteProgram(prog);
      console.error(`Visual "${scene.name}" is not supported on this graphics card:`, e);
    }
    if (frag) gl.deleteShader(frag); // a linked program keeps its own copy
    this.evict();
    this.programs.set(scene.id, p);
    return p;
  }

  /** free the least recently drawn programs beyond the cap (failed scenes stay as null so they are not retried) */
  private evict(): void {
    const gl = this.gl!;
    while (this.programs.size >= GLRenderer.MAX_PROGRAMS) {
      let oldKey: string | null = null;
      let oldUsed = Infinity;
      for (const [k, v] of this.programs) if (v && v.used < oldUsed) { oldUsed = v.used; oldKey = k; }
      if (oldKey === null) return;
      gl.deleteProgram(this.programs.get(oldKey)!.prog);
      this.programs.delete(oldKey);
    }
  }

  /** compile a scene ahead of time, so the stall is not in the middle of a crossfade */
  warm(scene: Scene): void {
    if (this.gl) this.program(scene);
  }

  /** false when WebGL or this scene's shader is unavailable */
  draw(canvas: HTMLCanvasElement, scene: Scene, f: VizFrame, beat: number): boolean {
    const gl = this.gl;
    if (!gl) return false;
    const p = this.program(scene);
    if (!p) return false;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(p.prog);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(p.u.uRes, canvas.width, canvas.height);
    gl.uniform1f(p.u.uTime, f.t);
    gl.uniform1f(p.u.uBass, f.bands.bass);
    gl.uniform1f(p.u.uMid, f.bands.mid);
    gl.uniform1f(p.u.uHigh, f.bands.high);
    gl.uniform1f(p.u.uLevel, f.bands.level);
    gl.uniform1f(p.u.uPulse, f.pulse);
    gl.uniform1f(p.u.uBeat, beat);
    gl.uniform1f(p.u.uHue, f.hue / 360);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
}
