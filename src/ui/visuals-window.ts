/**
 * The visuals window (second monitor): fullscreen visuals fed by the main EndoDJ window over a
 * BroadcastChannel. It has no audio or MIDI of its own, so the decks and Automix keep running there.
 */
import { native } from '../library/library';
import { FeedSource } from './viz/source';
import { VizStage } from './viz/stage';
import { VIZ_CHANNEL, type VizMessage } from './visuals-panel';

export function startVisualsWindow(): void {
  document.title = 'EndoDJ Visuals';
  document.body.className = 'visuals-window';
  document.body.innerHTML = `
    <canvas id="vw-a" role="img" aria-label="3D visuals moving with the music"></canvas>
    <canvas id="vw-b" aria-hidden="true"></canvas>
    <div id="vw-caption"><div class="now"></div><div class="next"></div></div>
    <div id="vw-wait">Waiting for EndoDJ… open the Visuals panel there and press “Show on screen”.</div>
    <div id="vw-bar">
      <button id="vw-full">Fullscreen</button>
      <button id="vw-close">Close</button>
      <span>Double-click: fullscreen · Esc: leave fullscreen</span>
    </div>`;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const channel = new BroadcastChannel(VIZ_CHANNEL);
  let source: FeedSource | null = null;
  let stage: VizStage | null = null;
  let beat: { phase: number; beat: number } | null = null;
  let full = false;

  channel.onmessage = (e: MessageEvent<VizMessage>) => {
    const m = e.data;
    if (m.type === 'settings') {
      const fresh = !source || source.sampleRate !== m.sampleRate;
      if (fresh) {
        source = new FeedSource(m.sampleRate);
        stage = new VizStage($<HTMLCanvasElement>('#vw-a'), $<HTMLCanvasElement>('#vw-b'), source);
      }
      stage!.off = m.off ?? []; // only for compiling the next scene ahead; the main window runs the cycle
      stage!.setMode(m.mode, !fresh); // the first scene cuts in, later changes crossfade
      stage!.calm = m.calm;
      $('#vw-caption').hidden = !m.info;
      $('#vw-wait').hidden = true;
    } else if (m.type === 'frame' && source) {
      source.push(m.freq, m.wave);
      beat = m.beat;
    } else if (m.type === 'info') {
      $('#vw-caption .now').textContent = m.now;
      $('#vw-caption .next').textContent = m.next;
    } else if (m.type === 'bye') {
      window.close(); // the main window closed or stopped the second screen
    }
  };
  // say hello until the main window answers (it may still be starting)
  const hello = () => channel.postMessage({ type: 'hello' } satisfies VizMessage);
  hello();
  const helloTimer = window.setInterval(() => (stage ? clearInterval(helloTimer) : hello()), 1500);
  window.addEventListener('beforeunload', () => channel.postMessage({ type: 'bye' } satisfies VizMessage));

  const setFull = async (on: boolean) => {
    full = on;
    if (native?.visuals) await native.visuals.setFullscreen(on);
    else if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen().catch(() => undefined);
    else if (!on && document.fullscreenElement) await document.exitFullscreen();
  };
  $('#vw-full').onclick = () => void setFull(!full);
  $('#vw-close').onclick = () => window.close();
  document.addEventListener('dblclick', () => void setFull(!full));
  document.addEventListener('fullscreenchange', () => (full = !!document.fullscreenElement));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') void setFull(false);
    if (e.key === 'f' || e.key === 'F') void setFull(!full);
  });
  // controls appear while the mouse moves, then get out of the way
  let hideTimer = 0;
  const showBar = () => {
    document.body.classList.add('show-bar');
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => document.body.classList.remove('show-bar'), 2500);
  };
  window.addEventListener('mousemove', showBar);
  showBar();
  if (native?.visuals) full = true; // the desktop app opens it fullscreen

  let last = performance.now();
  let cost = 0;
  const loop = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (stage) {
      stage.draw(beat, dt, cost);
      cost = performance.now() - now;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
