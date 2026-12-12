/** Runs a 3D scene's fragment shader on a full-screen triangle (WebGL 1, no dependencies). */
import type { Scene, VizFrame } from './scene';
import { COMMON, VERTEX } from './shaders';

interface Program {
  prog: WebGLProgram;
  u: Record<'uRes' | 'uTime' | 'uBass' | 'uMid' | 'uHigh' | 'uLevel' | 'uPulse' | 'uBeat' | 'uHue', WebGLUniformLocation | null>;
}

export class GLRenderer {
  readonly gl: WebGLRenderingContext | null;
  private programs = new Map<string, Program | null>();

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
    if (this.programs.has(scene.id)) return this.programs.get(scene.id)!;
    const gl = this.gl!;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader error');
      return sh;
    };
    let p: Program | null = null;
    try {
      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, COMMON + scene.glsl));
      gl.bindAttribLocation(prog, 0, 'aPos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link error');
      const names = ['uRes', 'uTime', 'uBass', 'uMid', 'uHigh', 'uLevel', 'uPulse', 'uBeat', 'uHue'] as const;
      p = { prog, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)])) as Program['u'] };
    } catch (e) {
      console.error(`Visual "${scene.name}" is not supported on this graphics card:`, e);
    }
    this.programs.set(scene.id, p);
    return p;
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
