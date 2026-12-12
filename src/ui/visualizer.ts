/**
 * Audio visualizer: original, beat-synced Canvas 2D visuals driven by the master output.
 * Five modes; everything is pre-allocated (particle pools, colour tables, buffers), so a frame
 * allocates nothing — it runs inside the UI's render loop.
 */
import { bandLevels, beatPulse, type Bands } from './vizmath';

export type VizMode = 'bubbles' | 'bars' | 'tunnel' | 'scope' | 'aurora';
export const VIZ_MODES: { id: VizMode; name: string }[] = [
  { id: 'bubbles', name: 'Aero Bubbles' },
  { id: 'bars', name: 'Spectrum' },
  { id: 'tunnel', name: 'Beat Tunnel' },
  { id: 'scope', name: 'Oscilloscope' },
  { id: 'aurora', name: 'Aurora' },
];

/** what the visuals follow: the beat of the deck on air (null when nothing plays) */
export interface VizBeat {
  phase: number; // 0…1 within the beat
  beat: number; // beat number (bars = beat / 4)
}

const BUBBLES = 70;
const RINGS = 12;
// hue → CSS colour, precomputed so frames do not build strings
const HUES: string[] = Array.from({ length: 360 }, (_, h) => `hsl(${h} 90% 62%)`);
const HUES_SOFT: string[] = Array.from({ length: 360 }, (_, h) => `hsla(${h} 90% 70% / 0.35)`);
// beat flash strengths (0…0.1 alpha in 11 steps), precomputed
const FLASH: string[] = Array.from({ length: 11 }, (_, i) => `rgba(120,200,255,${(i / 100).toFixed(2)})`);

interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  hue: number;
  alive: boolean;
}
interface Ring {
  r: number;
  hue: number;
  alive: boolean;
}

export class Visualizer {
  mode: VizMode = 'bubbles';
  /** softer motion, no flashes: for photosensitive viewers (prefers-reduced-motion) */
  calm = false;
  private freq: Uint8Array<ArrayBuffer>;
  private wave: Float32Array<ArrayBuffer>;
  private bands: Bands = { bass: 0, mid: 0, high: 0, level: 0 };
  private bubbles: Bubble[] = Array.from({ length: BUBBLES }, () => ({ x: 0, y: 0, r: 0, vy: 0, hue: 0, alive: false }));
  private rings: Ring[] = Array.from({ length: RINGS }, () => ({ r: 0, hue: 0, alive: false }));
  private lastBeat = -1;
  private hue = 190; // drifts slowly; aqua to start (Frutiger Aero)
  private seed = 1;
  private t = 0;

  constructor(private analyser: AnalyserNode) {
    this.freq = new Uint8Array(analyser.frequencyBinCount);
    this.wave = new Float32Array(analyser.fftSize);
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Draw one frame. `dt` = seconds since the last frame; `beat` = null when nothing plays. */
  draw(canvas: HTMLCanvasElement, beat: VizBeat | null, dt: number): void {
    const g = canvas.getContext('2d');
    if (!g) return;
    const W = canvas.width;
    const H = canvas.height;
    this.analyser.getByteFrequencyData(this.freq);
    bandLevels(this.freq, this.analyser.context.sampleRate, this.bands);
    const pulse = beat ? beatPulse(beat.phase) * (this.calm ? 0.3 : 1) : 0;
    const onBeat = !!beat && beat.beat !== this.lastBeat;
    if (beat) this.lastBeat = beat.beat;
    this.t += dt;
    this.hue = (this.hue + dt * (this.calm ? 2 : 4 + this.bands.high * 30)) % 360;

    // fade the previous frame instead of clearing: soft trails
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = this.mode === 'scope' ? 'rgba(2,10,26,0.35)' : 'rgba(2,10,26,0.25)';
    g.fillRect(0, 0, W, H);
    // additive glow for lines and bars; bubbles blend normally so they read as glass, not white blobs
    g.globalCompositeOperation = this.mode === 'bubbles' ? 'source-over' : 'lighter';
    switch (this.mode) {
      case 'bars':
        this.drawBars(g, W, H, pulse);
        break;
      case 'tunnel':
        this.drawTunnel(g, W, H, pulse, onBeat, dt);
        break;
      case 'scope':
        this.drawScope(g, W, H, pulse);
        break;
      case 'aurora':
        this.drawAurora(g, W, H, pulse);
        break;
      default:
        this.drawBubbles(g, W, H, pulse, onBeat, dt);
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** glossy bubbles rising; each beat releases a burst sized by the bass */
  private drawBubbles(g: CanvasRenderingContext2D, W: number, H: number, pulse: number, onBeat: boolean, dt: number): void {
    const { bass, high, level } = this.bands;
    const spawn = onBeat ? 3 + Math.round(bass * 6) : this.rnd() < level * 0.25 ? 1 : 0;
    for (let s = 0; s < spawn; s++) {
      const b = this.bubbles.find((x) => !x.alive);
      if (!b) break;
      b.alive = true;
      b.x = this.rnd() * W;
      b.y = H + 20;
      b.r = (8 + this.rnd() * 30 + bass * 40) * (H / 600);
      b.vy = (60 + this.rnd() * 90 + high * 120) * (H / 600);
      b.hue = (this.hue + this.rnd() * 60) % 360;
    }
    for (const b of this.bubbles) {
      if (!b.alive) continue;
      b.y -= b.vy * dt * (1 + pulse * 0.8);
      b.x += Math.sin((b.y + b.r) * 0.01) * 0.6;
      if (b.y < -b.r * 2) {
        b.alive = false;
        continue;
      }
      const r = b.r * (1 + pulse * 0.15);
      g.fillStyle = HUES_SOFT[Math.floor(b.hue)];
      g.beginPath();
      g.arc(b.x, b.y, r, 0, Math.PI * 2);
      g.fill();
      // rim and highlight: the glassy Aero look
      g.strokeStyle = HUES[Math.floor(b.hue)];
      g.lineWidth = Math.max(1, r * 0.06);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.ellipse(b.x - r * 0.35, b.y - r * 0.4, r * 0.32, r * 0.18, -0.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** mirrored spectrum bars, log-spaced, flashing on the beat */
  private drawBars(g: CanvasRenderingContext2D, W: number, H: number, pulse: number): void {
    const n = 48;
    const bins = this.freq.length;
    const barW = W / n;
    const mid = H / 2;
    for (let i = 0; i < n; i++) {
      // log spacing: low bars get few bins, high bars many
      const a = Math.floor(Math.pow(bins, i / n));
      const b = Math.max(a + 1, Math.floor(Math.pow(bins, (i + 1) / n)));
      let v = 0;
      for (let k = a; k < b && k < bins; k++) v = Math.max(v, this.freq[k]);
      const h = (v / 255) * mid * (0.85 + pulse * 0.15);
      const hue = Math.floor((this.hue + i * 4) % 360);
      g.fillStyle = HUES[hue];
      g.fillRect(i * barW + 1, mid - h, barW - 2, h * 2);
      g.fillStyle = 'rgba(255,255,255,0.25)'; // gloss on the upper half
      g.fillRect(i * barW + 1, mid - h, barW - 2, h * 0.5);
    }
    if (pulse > 0.6 && !this.calm) {
      g.fillStyle = FLASH[Math.min(10, Math.round((pulse - 0.6) * 25))];
      g.fillRect(0, 0, W, H);
    }
  }

  /** a ring launched on every beat flies outward; bars of the spectrum ride around it */
  private drawTunnel(g: CanvasRenderingContext2D, W: number, H: number, pulse: number, onBeat: boolean, dt: number): void {
    const cx = W / 2;
    const cy = H / 2;
    const maxR = Math.hypot(cx, cy);
    if (onBeat) {
      const ring = this.rings.find((r) => !r.alive);
      if (ring) {
        ring.alive = true;
        ring.r = 10;
        ring.hue = this.hue;
      }
    }
    const speed = maxR * (0.35 + this.bands.bass * 0.6);
    for (const ring of this.rings) {
      if (!ring.alive) continue;
      ring.r += speed * dt * (0.4 + ring.r / maxR);
      if (ring.r > maxR) {
        ring.alive = false;
        continue;
      }
      g.strokeStyle = HUES[Math.floor(ring.hue)];
      g.lineWidth = 2 + (ring.r / maxR) * 10;
      g.beginPath();
      g.arc(cx, cy, ring.r, 0, Math.PI * 2);
      g.stroke();
    }
    const spokes = 64;
    const r0 = Math.min(W, H) * (0.12 + pulse * 0.04);
    for (let i = 0; i < spokes; i++) {
      const v = this.freq[Math.floor((i / spokes) * this.freq.length * 0.5)] / 255;
      const ang = (i / spokes) * Math.PI * 2 + this.t * 0.2;
      g.strokeStyle = HUES[Math.floor((this.hue + i * 3) % 360)];
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      g.lineTo(cx + Math.cos(ang) * (r0 + v * r0 * 1.6), cy + Math.sin(ang) * (r0 + v * r0 * 1.6));
      g.stroke();
    }
  }

  /** the waveform itself as a glowing line, thicker on the beat */
  private drawScope(g: CanvasRenderingContext2D, W: number, H: number, pulse: number): void {
    this.analyser.getFloatTimeDomainData(this.wave);
    const n = this.wave.length;
    const mid = H / 2;
    g.strokeStyle = HUES[Math.floor(this.hue)];
    g.lineWidth = 2 + pulse * 4;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W;
      const y = mid + this.wave[i] * mid * 0.9;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  }

  /** flowing ribbons: bass bends them, highs make them ripple */
  private drawAurora(g: CanvasRenderingContext2D, W: number, H: number, pulse: number): void {
    const { bass, mid, high } = this.bands;
    const steps = 80;
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = HUES_SOFT[Math.floor((this.hue + k * 35) % 360)];
      g.lineWidth = (H / 30) * (1 + bass + pulse * 0.6);
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * W;
        const p = i / steps;
        const y =
          H * (0.3 + k * 0.13) +
          Math.sin(p * 6 + this.t * (0.6 + k * 0.2)) * H * 0.08 * (0.5 + bass) +
          Math.sin(p * 23 + this.t * 3) * H * 0.02 * high +
          Math.sin(p * 2 - this.t * 0.4 + k) * H * 0.05 * mid;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
  }
}
