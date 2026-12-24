/**
 * AudioWorklet processor for one deck. Thin message wrapper around PlayerCore.
 * Loaded with audioContext.audioWorklet.addModule(url).
 */
import { PeakLimiter } from './limiter';
import { PlayerCore } from './player-core';

// Minimal typings for the AudioWorkletGlobalScope (not part of TS's DOM lib).
declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

export type DeckCommand =
  | { type: 'load'; channels: Float32Array[]; sampleRate: number }
  | { type: 'unload' }
  /** with `at`: start sample-accurately so that source frame `frame` is heard at AudioContext time `at` */
  | { type: 'play'; at?: number; frame?: number }
  | { type: 'pause' }
  | { type: 'seek'; frame: number }
  | { type: 'tempo'; value: number }
  | { type: 'bend'; value: number }
  | { type: 'scratch'; active: boolean; rate: number }
  | { type: 'loop'; start: number; end: number }
  | { type: 'loopOff' }
  | { type: 'key'; shift: number; keyLock: boolean }
  /** beat grid in source frames (beat 0 = none) */
  | { type: 'grid'; first: number; beat: number };

export interface DeckStatus {
  type: 'status';
  /** source frame */
  position: number;
  /** source frames per output frame */
  rate: number;
  playing: boolean;
  /** AudioContext time the status refers to */
  time: number;
  /** output frames between rendering `position` and hearing it (key shifter delay) */
  latency: number;
  /** commands handled before this report: the deck ignores reports older than its last command */
  seq: number;
}

const REPORT_EVERY_BLOCKS = 3;

class DeckProcessor extends AudioWorkletProcessor {
  private core = new PlayerCore();
  private blocks = 0;
  /** AudioContext frame right after the last rendered block: where `core.position` is */
  private frameNow = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<DeckCommand>) => this.command(e.data);
  }

  private seq = 0;

  private command(m: DeckCommand): void {
    this.seq++;
    const c = this.core;
    switch (m.type) {
      case 'load':
        c.load(m.channels, m.sampleRate, sampleRate);
        break;
      case 'unload':
        c.unload();
        break;
      case 'play':
        if (m.at !== undefined && m.frame !== undefined) c.playAt(m.frame, Math.round(m.at * sampleRate));
        else {
          c.playing = true;
          c.ended = false;
        }
        break;
      case 'pause':
        c.stop();
        break;
      case 'seek':
        c.seek(m.frame);
        break;
      case 'tempo':
        c.tempo = m.value;
        break;
      case 'bend':
        c.bend = m.value;
        break;
      case 'scratch':
        c.scratching = m.active;
        c.scratchRate = m.rate;
        break;
      case 'loop':
        c.loop = { start: m.start, end: m.end };
        break;
      case 'loopOff':
        c.loop = null;
        break;
      case 'key':
        c.keyShift = m.shift;
        c.keyLock = m.keyLock;
        break;
      case 'grid':
        c.grid = { first: m.first, beat: m.beat };
        break;
    }
    this.report();
  }

  private report(): void {
    const status: DeckStatus = {
      type: 'status',
      position: this.core.position,
      rate: this.core.rate,
      playing: this.core.playing,
      time: this.frameNow / sampleRate,
      latency: this.core.latency,
      seq: this.seq,
    };
    this.port.postMessage(status);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    if (out && out.length) {
      this.core.process(out[0], out.length > 1 ? out[1] : null, out[0].length, currentFrame);
      this.frameNow = currentFrame + out[0].length;
    }
    if (this.core.ended) {
      this.core.ended = false;
      this.port.postMessage({ type: 'ended' });
    }
    if (++this.blocks >= REPORT_EVERY_BLOCKS) {
      this.blocks = 0;
      this.report();
    }
    return true;
  }
}

registerProcessor('endodj-deck', DeckProcessor);

/** Master look-ahead limiter (`PeakLimiter`): stereo in → stereo out. */
class LimiterProcessor extends AudioWorkletProcessor {
  private lim = new PeakLimiter(sampleRate);

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const inp = inputs[0];
    const out = outputs[0];
    if (!out?.length) return true;
    // no input connected: silence (still runs the delay line out)
    for (let c = 0; c < out.length; c++) {
      if (inp?.[c]) out[c].set(inp[c]);
      else out[c].fill(0);
    }
    this.lim.process(out[0], out.length > 1 ? out[1] : null, out[0].length);
    return true;
  }
}
registerProcessor('endodj-limiter', LimiterProcessor);
