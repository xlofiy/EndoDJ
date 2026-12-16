/// <reference lib="webworker" />
/** Web Worker: BPM/beat-grid detection and waveform computation off the UI thread. */
import { detectBeatGrid, mixToMono } from './bpm';
import { detectKey, keyName } from './key';
import { computeWaveform, firstSound } from './waveform';
import { anchorGrid } from './mixmath';
import { loudnessDb } from './loudness';

export interface AnalysisRequest {
  id: number;
  channels: Float32Array[];
  sampleRate: number;
  /** skip BPM detection when the result is already cached */
  skipBpm: boolean;
  /** skip key detection when the result is already cached */
  skipKey: boolean;
}

export interface AnalysisResponse {
  id: number;
  bpm: number;
  firstBeat: number;
  confidence: number;
  /** e.g. "Am"; null = no clear key (drums, noise) or skipped */
  key: string | null;
  /** programme loudness in dB, null for silence */
  loudness: number | null;
  waveform: { binsPerSec: number; peaks: Float32Array; lows: Float32Array };
  /** set when the analysis threw (e.g. out of memory on a very long file); the other fields are then empty */
  error?: string;
}

self.onmessage = (e: MessageEvent<AnalysisRequest>) => {
  const { id, channels, sampleRate, skipBpm, skipKey } = e.data;
  try {
    analyse(id, channels, sampleRate, skipBpm, skipKey);
  } catch (err) {
    // always answer, or the waiting load / Automix would hang forever
    const empty = { binsPerSec: 0, peaks: new Float32Array(0), lows: new Float32Array(0) };
    const res: AnalysisResponse = { id, bpm: 0, firstBeat: 0, confidence: 0, key: null, loudness: null, waveform: empty, error: String((err as Error)?.message ?? err) };
    (self as unknown as Worker).postMessage(res);
  }
};

function analyse(id: number, channels: Float32Array[], sampleRate: number, skipBpm: boolean, skipKey: boolean): void {
  const waveform = computeWaveform(channels, sampleRate);
  const grid = skipBpm ? { bpm: 0, firstBeat: 0, confidence: 0 } : detectBeatGrid(channels, sampleRate);
  // count bars / phrases from where the music starts (Automix cues there, sections and mix points use them)
  if (grid.bpm > 0) grid.firstBeat = anchorGrid(grid, firstSound(waveform)).firstBeat;
  const k = skipKey ? null : detectKey(mixToMono(channels), sampleRate).key;
  const res: AnalysisResponse = { id, ...grid, key: k ? keyName(k) : null, loudness: loudnessDb(channels, sampleRate), waveform };
  (self as unknown as Worker).postMessage(res, [waveform.peaks.buffer, waveform.lows.buffer]);
}
