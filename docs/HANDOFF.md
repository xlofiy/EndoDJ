# EndoDJ — Development Handoff

Read this first when resuming work (human or AI).

## How to resume
```bash
git clone https://github.com/xlofiy/EndoDJ.git && cd EndoDJ
git checkout claude/epic-dijkstra-m4lk0o   # development branch (not merged to main yet)
npm install
npm test        # unit tests, all should pass
npm run dev     # open the printed URL in Chrome / Edge, click "Start EndoDJ"
npm run desktop # or run it as the desktop app (needs the Electron download)
```
Installers: see `docs/INSTALL.md` (built by `.github/workflows/desktop.yml`).

## Current state (end of session 1)
Working and verified end-to-end in headless Chromium (load → BPM → play → sync → loop → hot cue →
FX → history → automix crossfade), with no console errors:

- 2 decks (AudioWorklet player: variable speed, reverse, scratch, sample-accurate loops)
- BPM + beat-grid detection in a Web Worker (exact on test material, cached per track)
- CDJ-style CUE, 8 hot cues (saved per track), quantize, auto/manual loops, beat jump, nudge,
  pitch ranges ±6/10/16/50 %, sync (tempo + phase, half/double-time aware), BPM ½/×2, set grid
- Mixer: trim, 3-band EQ with kill, filter knob, faders, crossfader (smooth/linear/cut), meters
- Beat FX: echo, reverb, flanger, phaser, trans, bitcrusher on deck A / deck B / master
- Headphone cue routing: stereo, split cable, 4-channel interface
- Library (IndexedDB): folder import (Chrome/Edge), file import, drag & drop, search/sort,
  playlists/setlists, session history, TXT/M3U/CSV export, BPM batch analysis
- Automix from the "Automix queue" playlist, mix recording (WebM/Opus), sampler (8 slots)
- Web MIDI with DDJ-FLX2 default mapping, MIDI monitor, MIDI Learn, mapping import/export,
  LED feedback, keyboard shortcuts

## Session 2 additions
- **Loop Lab** (`src/loops/`): `dsp.ts` (pure synthesis toolkit), `catalog.ts` (18 loops + 8 FX,
  rendered deterministically), `loop-worker.ts` (renders off the UI thread), `looplab.ts` (cache,
  preview, deck/pad loading). Free sample sites were unreachable from the build environment, so all
  sounds are synthesised in code (MIT, no licence questions). Tests check every loop renders cleanly
  and that auto-BPM finds its exact tempo.
- **BPM detection rewrite** (`src/audio/bpm.ts`): metrical comb scan over three 10-s windows +
  octave rule. The old autocorrelation stage mis-read busy drum loops (e.g. 106.67 for 128).
- **UI**: new theme (`src/style.css`, `src/ui/prefs.ts`), round platters (`src/ui/platter-view.ts`),
  virtualised library + Loop Lab view (`src/ui/library-view.ts`), compact layout + splitter,
  redraw-skipping canvases. Verified at 60 fps with 20 000 tracks, both decks + platters running.
- **Desktop app** (`electron/`): `main.cjs` (app:// origin, permissions, native pickers, path-guarded
  file reads), `preload.cjs`, `paths.cjs` (tested). Packaging config lives in `package.json` → `build`.
  The Electron binary could not be downloaded in the build environment, so the desktop app itself
  was verified only through CI builds — **test-run the installer on a real machine**.

## Session 3 additions
- **Ponytail** (https://github.com/dietrichgebert/ponytail, MIT): its agent ruleset lives in
  `AGENTS.md` (loaded by `CLAUDE.md`), so every future AI session follows it. A Ponytail-style audit
  was run; fixed: duplicate per-deck track memory, per-track startup reads, silent Loop Lab load
  failures, untested deck logic (`tests/deck.test.ts`), dead `removeTrack` (now wired), MIDI monitor
  redraw rate.
- **Key**: `src/audio/key.ts` (harmonic-folded chromagram + EDM key profiles, Camelot, key-sync
  math), `src/audio/pitch-shift.ts` (granular pitch shifter in the worklet → key shift independent of
  tempo, key lock). Deck key row: chip, ♭/♯/0, KEY SYNC, KEY LOCK (also MIDI-learnable). Loop Lab
  loops auto-match the playing deck's BPM **and** key.
- **CC0 sounds**: 5 loops + 12 FX from OpenGameArt in `public/loops/`, credited in
  `docs/THIRD_PARTY.md` with how they were cut and verified. Freesound needs an API key (not set up).
- **Look**: superseded in session 4 by the Frutiger Aero redesign.

## Session 4 additions
- **Frutiger Aero redesign** (`src/style.css`, rewritten): design tokens, light glass panels over a CSS
  sky (`#sky` in `index.html`: sun, moon, stars, clouds, bubbles, hill). `data-mode="light|dark"`
  switches day/night (top-bar switch + General settings). Persona/scene styling, emoji and inline hint
  text removed. Platters are on by default (prefs key bumped to `endodj.prefs.v2`).
- **Guides** (`src/ui/guides.ts`, tested): 14 guides with inline-SVG diagrams; the Camelot wheel and
  crossfader curves are generated from `key.ts` / `mixmath.ts`. "Show me" closes Settings and
  highlights the control (`.spotlight`). Settings now has General / Audio / Guides tabs.

## Session 6 additions
- **Native MIDI** (`electron/midi-bridge.cjs`, tested): the desktop app talks to the controller through
  RtMidi (`@julusian/midi`, prebuilt binaries unpacked from the asar; CI checks they are in the app)
  in the main process. Auto-connects to the FLX2, reconnects on hot-plug, opens the matching output
  for LEDs. The page never opens Web MIDI ports in the desktop app (Windows: one program per port);
  it falls back to Web MIDI only if the native MIDI system cannot start. `src/midi/midi.ts` handles
  both paths.
- **Library**: BPM / key / length analysed automatically in the background (`App.analyseLibrary`);
  sub-folders of imported folders in the sidebar (`src/library/folders.ts`, tested).
- **Automix / Suggestions / Auto-set** (`src/app/suggest.ts`, tested): Automix controls live in the
  Automix queue view; Suggestions ranks tracks by tempo (half/double aware), Camelot key and genre
  folder, and offers Loop Lab loops of the folder's genre; Auto-set builds a set from a folder and
  inserts drum-loop bridges (queue ids `loop:<id>`, loaded through `App.loadTrack`) where tracks clash.
- **Waveforms**: beat ticks, numbered bar lines and gold 8-bar phrase lines; sections strip on the
  overview (`src/audio/sections.ts`, tested) — click it to jump to intro / drop / break / outro.
- **Effects**: ping-pong, wah, tremolo, distortion, noise sweep; deck effects brake, backspin and
  slip beat roll (`Deck.spinDown` / `Deck.roll`, tested), on the Pad FX pads.
- **PARTS** (`src/audio/parts.ts`): cut bass / vocal (centre of the mids) / instru (sides) / hats per
  deck. Linkwitz-Riley crossovers + mid/side; flat with all parts on (measured in the browser). Not AI
  stem separation — see ROADMAP.
- **Loops**: 20 more synthesised loops (two per genre plus Hardstyle and Jersey Club, four each).
- **Automix v2** (`src/app/automix.ts`): `startQueue()` puts track 1 on A and track 2 on B (odd tracks A,
  even B); `loop:` queue entries are *layers* — no deck, played over the next transition via an
  AudioBufferSourceNode synced to the outgoing deck's tempo and next bar. Suggestions is a tab of the
  Automix view, seeded from deck A/B (excludes decks, queue and history). Auto-sets are saved as
  playlists; Save set / Load set in the Automix bar.
- **Eurobeat**: 3 CC0 loops (MintoDog, OpenGameArt) + 2 synthesised.
- **Session 7**: Auto-set is random among near-best picks (new set per press, `rng` injectable for tests), optional
  second folder (alternates groups), no auto-save; Automix bass-swaps (low EQ) halfway through each blend, layers
  run 16 bars over the next song, the finished deck loads the next track at once; compact layout keeps 8 small pads;
  Loop Lab list grouped by genre (FX last) with a sampler-pad strip (+ Pad / drag onto a pad); 11 more loops,
  12 more FX one-shots (91 sounds).
- **Session 8**: Automix plans each mix-out (`src/app/mixplan.ts`, tested: outro start, else last 8-bar phrase that
  fits; never past the end), blend styles 'layer' (both songs at full level through the middle, 8/16/32 bars) or
  'fade', key matching, loop layer on every mix; plan shown as a gold MIX zone on zoom + overview and a countdown in
  the Automix bar; settings persisted (`endodj.automix.v1`). Library rescans the added folders (start-up, window
  focus, ⟳) — desktop via `endodj:rescan`, browser via stored directory handles. FLX2 crossfader inverted by default
  (user report on real hardware) with a one-time migration of saved mappings and a Controller-settings toggle.
  Aero genre (1 CC0 + 5 synthesised loops, 4 one-shots). Automix bar no longer rebuilt when unchanged.
- **Automix Mixing energy** (setting `energy`, default `'calm'`; old saved settings load as Calm): **Calm** is the
  plan above, unchanged (`planMixOut`, pinned by tests). **Aggressive** (`planAggressive` in `src/app/mixplan.ts`,
  tested) needs both beat grids: blend = half of Calm's as 4/8/16 bars; the blend *ends* where the outgoing track's
  next drop ends (≥ 8 bars after it came in; no drop: 4 phrases later; never later than Calm); the incoming deck is
  cued one blend before its first drop (after its intro; else its first beat), half/double-time aware, so its drop
  lands on `swapAt` (= blend end), where a timer swaps the bass and slams the crossfader; quicker 'layer' curve
  (in/out over the first/last eighth). Seeked past the plan by over a beat: plans again from there (same rules). Tracks too short for the blend: Calm plan. Sound untested by ear.
- **Automix alignment** (beta-tested on the real engine in headless Chromium with 6 synthetic tracks, harness kept
  outside the repo): kick offset between decks was 3–103 ms, now < 1 ms in both modes. Fixes: the incoming deck starts
  sample-accurately on the audio clock (`Deck.playAt` / `PlayerCore.playAt`); the key shifter's grains are locked to the
  beat grid so every beat gets the same delay, which `audibleTimeAt` / `alignPhase` account for; a late start lands
  `cue + lateness` in (`followerStart`, `syncRatio`, half/double time); fresh analyses count bars from the first sound
  (`anchorGrid`, `firstSound`). Grids stored before that are re-anchored once on load (`reanchorStored`, persisted as
  `TrackRecord.anchored`): never one marked `gridEdited` (set by every grid-editor save), only when the stored first beat
  lies in silence before the first sound, and by whole bars only for legacy `bpmConfidence === 1` grids (maybe hand-set).
  A manual skip blends at once and lands on the outgoing deck's phrase (incoming deck just started) or bars
  (`alignPhase(leader, period)`). Aggressive's crossfader slam is scheduled on the audio clock with the bass swap
  (`Engine.setCrossfader(x, at)`). A late start (e.g. "From the top" near a track's end) starts the next track at most a
  phrase into its intro (`lateCue`), bars aligned, blending over what is left. Automix key shifts stay within −5…+2
  semitones (`harmonicShift`): shifting up, the key shifter leaves faint ghost copies of transients (-28 dB at +2, -11 dB
  at +5). Half/double time is unit-tested only (a late start into a half-time track steps by two leader phrases, `lateCue`).
- **Session 15 (audio / Automix robustness)**: edited grids (◂ ▸, GRID here, BPM edits) are anchored by whole bars at
  the first sound (`anchorBars` in `App.setGrid`; edited grids saved before are moved once on load), so phrases, mix
  points and sections no longer shift by whole bars after a nudge; Automix cues on the downbeat nearest the first sound.
  Master: compressor → look-ahead peak limiter at -1 dBFS (`src/audio/limiter.ts`, worklet `endodj-limiter`, 72-frame
  latency, tested); measured on an OfflineAudioContext: two hot decks + loop + echo at master max went from +1.9 dBFS
  (+4.2 with trim/EQ maxed) to -1.0 dBFS / -0.26 dBTP, bit-identical below the ceiling (a 0 dBFS track at default
  levels peaked at -0.52 dBFS before and is now held at -1). Filter knob centre is a
  low-pass at Nyquist / high-pass at 0 Hz (exact pass-throughs, `filterNodeSetting`): the all-pass flipped polarity on
  engage and a high-pass engaged from 20 kHz dropped out. Automix glides the crossfader across each 100 ms tick
  (`Engine.glideCrossfader`; was a staircase). EQ kill unchanged: -37…-40 dB at the band extremes (low 60 Hz -37,
  mid 1 kHz -40, high 10 kHz -37), shelving slopes between. Automix: a load that throws switches Automix off with a message (no
  unhandled rejections), a cued track removed from the queue is replaced by the next one. Not checked by ear.
- **Session 9**: the Automix queue keeps its items; `PlaylistRecord.cursor` marks the next one (`src/library/queue.ts`,
  tested, keeps the cursor on the same item through edits); played rows dimmed, deck rows marked, ⇥ play next,
  From the top, top-bar status chip. Loading onto a playing deck replaces its track (swap after decoding); ⏏ eject.
  Automix blends at once when the DJ starts the other deck, picks the on-air deck by crossfader side, lands a
  running blend cleanly before a new Auto-set, and waits for an in-progress load.
- **Session 10**: title / artist from tags (`extractTags` in `src/library/artwork.ts`, tested incl. real ffmpeg
  MP3/FLAC/M4A); loudness measured in the analysis worker (`src/audio/loudness.ts`, tested) and applied as TRIM on
  load (Settings → Audio → Auto-gain, `endodj.autogain`). Existing libraries are re-analysed once in the
  background for loudness and tags (`TrackRecord.loudness`, `tagged`).
- **Session 11**: saved loops per track (`Deck.savedLoop` / `clearSavedLoop`, `TrackRecord.savedLoops`, pad mode
  "Saved loop", controls `deckN.savedloopN` / `savedloopClearN`, tested); beat-grid editing (`nudgeGrid`, `downbeatAt`,
  `tapBpm` in mixmath, tested; ◂ ▸ TAP and click-to-type BPM; GRID and BPM changes now keep bar alignment);
  library filters (`src/library/filters.ts`, tested: BPM range with half/double, Camelot or fits-deck key, ≈A/≈B).
- **Session 12**: Visualizer tab (`VISUALS_VIEW` in library-view; `src/ui/visualizer.ts` 5 original Canvas 2D modes,
  pooled / pre-allocated; `src/ui/vizmath.ts` tested). Drawn from `engine.masterMeter` in the UI render loop only while
  the tab is open; HUD with decks, Automix status and the next 5 queue items; Expand = fixed under the top bar (one
  monitor), Esc / V keys, Calm (prefers-reduced-motion). VirtualDJ visuals are proprietary and Milkdrop preset packs
  have unclear authorship, so nothing third-party is bundled.
- **Session 13**: visuals moved to the top (`src/ui/visuals-panel.ts`, top-bar button, replaces the zoom strip while
  open). `src/ui/viz/`: `stage.ts` (one analysis per frame, 2D or WebGL canvas, adaptive 3D resolution),
  `canvas2d.ts` (2D styles incl. Vista Swoosh), `gl.ts` + `shaders.ts` (6 raymarched GLSL ES 1.0 scenes, original,
  Bryce / Frutiger Aero inspired), `source.ts` (analyser or fed frames). Second monitor: Electron IPC
  `endodj:displays` / `visuals-open` / `visuals-close` / `visuals-fullscreen` opens `index.html?visuals=1`
  fullscreen on the chosen display; the page (`visuals-window.ts`) gets frames over BroadcastChannel
  `endodj-visuals`; in a browser it is a popup.
- **Session 14**: 2D styles (`canvas2d.ts`) and Glass Tunnel removed. A scene is `{ id, name, glsl }`
  (`src/ui/viz/scene.ts`): its GLSL defines `main()` and is appended to `COMMON` in `shaders.ts` (uniforms, noise,
  `aeroSky`, `clouds`, `lookAt`). The registry `src/ui/viz/scenes/index.ts` lists them in auto-change order; the
  original five live in `shaders.ts`, the rest one per file in `scenes/`. `VizStage` has two WebGL canvases and
  crossfades (`setMode(id, true)`), and pre-compiles the next scene after a fade. Auto-change: `autoChange()` in
  `vizmath.ts` (tested; 30 s cooldown so a rocking crossfader does not flick scenes), driven from
  `visuals-panel.ts` by the loudest playing deck (channel fader × crossfader). All scenes were checked only in
  SwiftShader (software); the heaviest (Harmony Glass, Eco City) took ~150 ms per 640×360 frame there.
- **Session 14b**: clipping pass with a 40-frame, 0–292 s sweep per scene (Bryce Valley camera over a wider lake
  with terrain look-ahead; Chrome Orbs 60° apart at one speed, floor fog to sky; Crystal Garden above the crystals;
  Bubble Meadow highlight shoulder). Bliss Hills removed (too close to Aurora Hill). 9 scenes without a horizon
  from frutigeraeroarchive.org research (inspiration only, nothing bundled): Blue Marble, Nebula Burst, Glass
  Eclipse, Chrome Ripple, Dewdrop, Green Core, Tower Ascent, Oceanscraper, Sliced Globe. The `SCENES` order
  alternates composition and light/dark, since the auto-changer plays it in order. GLSL must stay ASCII
  (some drivers reject other bytes even in comments). Known: in Calm mode the beat-phase scenes (Dolphin Bay,
  Tower Ascent, Oceanscraper, Sliced Globe) ease less smoothly because the pulse is scaled ×0.3 (fixed in 15).
- **Session 15** (swarm: 2 bug hunts, 2 optimisers, 2 scene builders, 1 icon designer):
  - Menu dead after the first scene change: the crossfade's z-index 1 canvas covered the HUD; `.viz-hud` (and
    the second-screen bar/caption) now sit at z-index 2, canvases are `pointer-events: none`.
  - Render height capped at 720 lines (`MAX_LINES` in stage.ts) before the adaptive scale.
  - User direction: no light source may follow the beat (sun, flare, glints, windows, cores); the beat is one
    smooth swell of a few percent, continuous in Calm. All 29 scenes follow it.
  - Speed (SwiftShader ms, 640x360): Bryce 373→28, Eco City 167→43, Harmony Glass 167→34, Floating Islands
    157→50, Aero Reef 135→35, Bubble Meadow 135→41, Aurora 112→44, Inside the Computer 84→22, Oceanscraper
    72→29, Green Core 60→23. Tricks: exact box hits per grid cell instead of sphere tracing, march only inside
    the height band where geometry can be, `fbm3` in loops, bounding tests, fewer samples. Not measured on a GPU.
  - 6 new perspective-led Bryce scenes (inspired by frutigeraeroarchive.org Vista/blue_and_green galleries):
    Alpine Mirror, Archipelago, Mesa Pool, Cloud Sea, Primitive Shore, Glass Canyon (~25-45 ms). Each eases
    between 2-3 framings (wide skim, telephoto, god's-eye tilt, dolly zoom). 29 scenes total.
  - New app icon (build/icon.svg/png, public/orb.svg shared by favicon and in-app `.orb`): glossy aqua record.
  - Engine fixes: eject during load, analysis worker always answers, Automix tail replay at end of queue,
    Automix off mid-load, IndexedDB writes resolve on commit, visuals window reopen, MIDI unplugged port.
  - UI fixes: Automix "Load set…" worked once; deck controls covered at 1024-1199 px; Enter on focused buttons.
  - Open: after using a `<select>` it keeps focus, so V/deck shortcuts are ignored until you click elsewhere
    (deliberate typing protection; product decision). Harmony Glass, Aero Reef, Mesa Pool, Cloud Sea, Glass
    Canyon, Aurora, Bubble Meadow, Eco City, Floating Islands are still 34-50 ms in SwiftShader.
- **Fixes**: BPM low-band ripple (40-60 Hz kicks could pull the tempo to 3/4); a track loaded while
  background analysis ran lost its beat grid; Web Audio low/high-pass Q is in dB.
- **Aero loops, set 2** (`src/loops/catalog.ts`, all synthesised): 12 more, 18 Aero beat loops in all. Drums (no key,
  so Auto-set uses them as bridges): Downtempo Break 88, Mallsoft Tops 96 and Glossy Shaker Tops 112 (no kick, for layering
  over a song; `tame()` soft-clips their noise peaks to match level), City Pop Groove 104, Future Funk Disco 118, Y2K Pop
  Beat 126, Hyperpop Glitter Drums 150, Bubblegum Bounce 160. Keyed: Vapor Glass Pad 90 Fm (beatless), City Pop Keys 108
  Dm, Water Drop Rhythm 100 Eb, Bubbly Hyper Arp 155 Bb. Tests: seamless wrap, Aero RMS band (-17…-9 dB), every song
  tempo 80–175 has an Aero drum loop within 15 % via `syncTempo`; renders cached per loop (loops suite 52 s → 29 s).
  Not checked by ear. Automix layers (`startLayer`) still use raw `playbackRate` (no half/double time, no key shift).
- **Loop Lab set 4** (all synthesised): 20 loops, one drum + one tonal per genre — Tech House Groove 125, Future Rave
  Lead 126 Fm, Bleep & Bass 135 Em, Hardcore Rave Drums 145, Hard Techno Groove 145, Dub Techno Chords 126 Cm, Eurobeat
  Disco Drums 160, Eurobeat Octave Lead 156 Bm, Glossy 2-Step 132, Marimba Groove 112 C, Hardstyle Groove 150, Anthem
  Chords 150 Gm, Jersey Club Pluck 140 Gm, Jersey Sliding 808 140 Fm, Electro House Drums 130, Crunkcore Trance Lead
  140 C#m, Ragga Jungle Break 170, Chiptune Shred 180 Am, Digicore Drums 150, Nightcore Supersaw 165 E. `dsp.ts` gained
  `reverb` (Freeverb-style), `echo` (ping-pong) and `varispeed` (cubic playhead); all wrap the seam on loops.
  `wetPart()` in the catalogue puts reverb on one part only. Lessons: reverb on an off-beat lead, a dotted-8th echo
  or a 3-3-2 riff can pull auto-BPM off the kick (fix: dry the part or lift the kick); a distorted kick is a bass note,
  tune it to the key (Anthem Chords read as Am until the kick moved from 55 to 49 Hz). FX rebuilt in place (same ids):
  Air Horn (3 blasts, formant, room), Riser 4 / 8 bars @ 128 (7.5 / 15 s; noise + rising saw + flutter), Downlifter,
  Impact, Sub Drop, Reverse Cymbal (with its room); Tape Stop / Rewind / new Backspin play a 2-bar phrase through
  `varispeed` (phrase kept under ~5 kHz so 3.5x does not alias). Lifted buried leads (Big Room, Euphoric, Eurobeat
  Brass, Trance Gate), builds got a rising saw bed, hats/cymbals low-passed (tops centroid 14 → 9 kHz), last naive
  oscillators replaced by PolyBLEP. Tests: PolyBLEP alias ≥ 10 dB under naive, varispeed, FX shapes (3 horn blasts,
  riser brighter/louder, tape stop/backspin slow to silence), per-genre BPM ranges, drums + keyed tonal per genre.
  Aero beat-loop cap 18 → 20. Not checked by ear.
- **One-shot loudness**: `masterBus` now matches synthesised one-shots (kind `sfx`) to `SFX_LOUDNESS_DB` = -14 dB
  gated 400 ms loudness (`loudnessDb`, the deck auto-gain's measure) instead of peak-normalising them, still capped by
  the soft limiter and the true-peak trim: was -19.0 … -2.4 dB, now -15.4 … -14.0 (test: every one within ±3 dB).
  Bundled FX files are not re-encoded; `bundledSfxGain` only pulls ones more than 6 dB over the target down to it
  after decoding (Power Up -5.9, Foghorn -6.8 → -14). Quiet files (Rewinding -44, Vinyl Start -30) are left alone:
  a boost would need limiting.

- **Visuals round (37 scenes)**: 4 new perspective-led scenes, each easing between 3 framings (~150 s cycle):
  Chrome Sun (`chrome-sun.ts`: gold-chrome sphere over the sea, glass orbs with gloss caps on a tilted ring; skim /
  god's eye / telephoto, ~17-21 ms), Glass Aquarium (`glass-aquarium.ts`: fish vortex as 6 rings, only the 2 fish
  nearest where the ray crosses each ring are tested; caustics, shafts, domes; eye of the vortex / floor vista / from
  the surface, ~50-56 ms, the heaviest), Aurora City (`aurora-city.ts`: dusk lagoon city, cell-walked towers,
  dithered aurora layers; canal skim / tilt up / high glide, ~30-45 ms), Bubble Lift (`bubble-lift.ts`: rising on a
  spiral rail round a spire through periodic cloud decks; up / out / down, ~30 ms). Reworked: Aurora Hill (low over
  the lake, moon, darker hills, no hatching dither), Bubble Meadow (camera in the grass, bigger bubbles, far downs),
  Harmony Glass (brighter, light fan, bokeh; centre light no longer follows the bass), Crystal Garden (long low view,
  sparse field, refraction tint, mirrored crystals; 37 -> ~45 ms), Aqua Waves (light through crests, foam, softer
  glints), Aero Home (low hero shots, shoulder). Timings: SwiftShader 640x360.
- **Clipping pass**: every scene now keeps ≤ ~0.5 % of pixels at 255 (384x216, t = 7…149 s, silent / moderate / loud;
  before: Dolphin Bay 4.4 %, Chrome Plaza 4.7, Tower Ascent 5.0, Green Core 4.1, Glass Eclipse 1.3, Aqua Waves 0.7).
  `cfRoll` reaches 255 at a max channel of ~1.57, so the fix is in the terms: `aeroSky(rd, disc)` overload (old
  `aeroSky(rd)` = disc 5) lets Dolphin Bay / Chrome Plaza draw a soft warm sun (red/green only, pow 600 profile) under their own flare and Aqua Waves
  reflect the sky without a second sun under its glints; Tower Ascent's sun, flare, glint and wall reflections no
  longer scale with bass / highs (rolled last); Green Core's plasma core is steady with a shoulder; Glass Eclipse's
  corona no longer follows the bass. Beat flashes (`col *= 1 + 0.03 * uPulse`) in Alpine Mirror, Archipelago and Mesa
  Pool became the house half-beat swell; Harmony Glass's bass spin nudge 0.6 → 0.15; the scene clock's rate follows a
  ~2 s smoothed level (`VizStage.pace`) so kicks no longer surge the motion. Heart Tunnel peaks at 0.51 % in one frame (cyan ring blue channel; not touched).

## Spotify import (metadata only)
- **What:** Library → **Spotify** lists the user's playlists (`GET /me/playlists`, 50 per page) and searches songs
  (`GET /search?type=track`, 10 per page: the current maximum). A playlist's songs (`GET /playlists/{id}/items`, 100
  per page, rows are `item`, or `track` before the February 2026 rename) are matched to the user's **own** files;
  matches go to a new playlist or the Automix queue, "Copy missing list" copies `Artist - Title` lines.
- **Audio is never used.** EndoDJ never streams, plays, records or analyses Spotify audio, and never reads
  `preview_url`: the Spotify Developer Policy says "Do not permit any device or system to segue, mix, re-mix, or
  overlap any Spotify Content with any other audio content", and the audio is DRM-protected. Spotify metadata is kept
  in memory only; each song links back to Spotify (policy: metadata must link to the Spotify Service).
- **Code:** `src/library/spotify-match.ts` (pure, tested: normalise, version-aware title cleaning, index by title,
  artist/length checks, correct over greedy), `src/library/spotify.ts` (PKCE, token refresh, paging, error texts;
  `fetch`/storage injected, tested with mocks), `electron/spotify-auth.cjs` (loopback login, tested),
  `src/ui/spotify-view.ts` (view + setup panel, also in Settings → General).
- **Auth:** Authorization Code with PKCE, no client secret; the user's own Client ID; scopes `playlist-read-private
  playlist-read-collaborative` (Liked Songs not added). Desktop: redirect `http://127.0.0.1:43821/callback`
  (`DESKTOP_REDIRECT`; Spotify allows http only on loopback IPs, never `localhost`); main opens the system browser and
  answers one `/callback` with the right `state` on a 127.0.0.1-only server (falls back to a free port: PKCE accepts
  any loopback port on a registered path), 5 min timeout. Browser build: redirect back to `origin + pathname`, so
  open the dev server at `http://127.0.0.1:5173/`, not localhost (`npm run dev -- --host 127.0.0.1` if Vite
  listens on `::1` only). Tokens in localStorage (`endodj.spotify.tokens`),
  refreshed before expiry (rotated refresh tokens kept); `invalid_grant` / repeated 401 clear them; Disconnect deletes them.
- **Setup (user):** developer.spotify.com/dashboard → Create app (Web API) → add the Redirect URI shown in EndoDJ →
  paste the Client ID in Settings → General → Spotify → Connect. Personal-tier apps: the owner needs Premium, other
  accounts go on the app's User Management allowlist (else 403 "user may not be registered", shown as such).
  Spotify's own editorial playlists return 404 to apps (shown as such). 429: shows Retry-After only if the browser can
  read it (Spotify's CORS headers did not expose it in a probe), else "try again in a minute"; `QUOTA_EXCEEDED` is named.
  Matches are recomputed (at most every 2 s) when the library changes, e.g. as background analysis fills in lengths/tags.
  The redirect's one-time code is removed from the address bar and exchanged on page load (`finishSpotifyRedirect` in
  `main.ts`, before the Start click). The song table is virtualised (`src/ui/virtual.ts`, shared with the library table;
  a mocked 5000-song playlist keeps ~32 rows in the DOM).
- **Verified:** unit tests; headless Chromium against mocked Spotify endpoints (redirect login, 150-song playlist
  over two pages, matches, new playlist, Automix queue, missing list, 404, 429, search paging, Disconnect).
  **A real Spotify login was never done** (no Client ID in the build environment), nor the desktop loopback login
  inside Electron.

## DDJ-FLX2 facts (from the official manual DRI1917A, downloaded from downloads.support.alphatheta.com)
- Per deck: jog (top = scratch, outer = bend, SHIFT + top = search), 8 pads, SHIFT, CUE (SHIFT = start),
  PLAY/PAUSE, BEAT SYNC (SHIFT + BEAT SYNC → pads 1-4 pick Hot Cue / Pad FX / Beat Loop / Sampler), TEMPO.
- Mixer: MASTER CUE, EQ HI/MID/LOW, CFX, headphone CUE, channel faders, SMART FADER, crossfader. Master and
  headphone levels are analog. No trim, loop buttons, browse/LOAD or Beat FX section.
- Audio: built-in interface, 44.1/48 kHz, separate MASTER and PHONES outputs (rekordbox shows
  "DDJ-FLX2 : MASTER" / "DDJ-FLX2 : PHONES").
- The official "DDJ-FLX2 List of MIDI messages" (downloads.support.alphatheta.com, see Presets below)
  confirms every number in `src/midi/ddj-flx2.ts`; it also lists MASTER CUE = 96 63 (not bound yet). Still
  **run Controller → Test controller with the hardware and paste the report into a session** to confirm.

## ⚠️ Hardware verification checklist (needs the real DDJ-FLX2)
Nothing below has been tested on the physical controller yet:
1. **MIDI mapping** (`src/midi/ddj-flx2.ts`) — controls match the manual; numbers match the official
   MIDI list. Run Controller → **Test controller**, fix mismatches in one click, then update
   `ddj-flx2.ts` from the report (or the exported mapping) so the defaults are right.
2. **Tempo fader direction** — toggle "invert direction" in the Controller dialog if needed.
3. **Jog wheel resolution** — `JOG_TICKS_PER_REV` in `src/audio/deck.ts` (720 assumed).
   If scratching moves too fast/slow, adjust it.
4. **Audio output** — does the OS expose the FLX2's sound card with 4 output channels?
   If yes, Settings → "4 channels" gives headphone cueing on the controller's headphone jack.
5. **LEDs** — do the play/cue/hot-cue LEDs follow the app state?
6. **Native MIDI on Windows** — the desktop app should show "DDJ-FLX2" in the top bar right after start,
   without any browser permission prompt. If it says another program uses the port, close rekordbox /
   Serato / VirtualDJ.

## Tech choices (and why)
- **TypeScript + Vite, no UI framework** — fast to build, easy to read, runs in any Chromium browser.
- **Web Audio API** for the mixer/effects graph, **AudioWorklet** (`src/audio/deck-processor.ts`)
  for the decks so we get sample-accurate variable-speed playback, reverse and scratching.
- **Web MIDI API** for the DDJ-FLX2 (Chrome/Edge only — Firefox/Safari don't support it well).
- **IndexedDB** for the library (track records, cues, playlists, history, file handles).
  Audio files are never copied; the File System Access API keeps handles to them.

## Code map
| Path | What |
|------|------|
| `src/main.ts` | Entry point (start button → App + UI) |
| `src/app/app.ts` | Glue: loading/analysis, control-event dispatcher (MIDI, keyboard, screen) |
| `src/app/automix.ts` | Automix (queue → load, sync, crossfade) |
| `src/app/sampler.ts` | 8-slot sampler |
| `src/app/suggest.ts` | Mix suggestions, genre from folder names, Auto-set (pure, tested) |
| `src/audio/parts.ts` | PARTS splitter (bass / vocal / instru / hats) |
| `src/audio/sections.ts` | Intro / drop / break / outro detection (pure, tested) |
| `src/audio/engine.ts` | AudioContext, channel strips, FX unit, output routing, recorder |
| `src/audio/deck.ts` | Deck transport logic (cue, hot cues, loops, jog, sync) |
| `src/audio/deck-processor.ts` | AudioWorklet wrapper around `player-core.ts` |
| `src/audio/player-core.ts` | Playback DSP (pure, tested) |
| `src/audio/bpm.ts` | BPM + beat-grid detection (pure, tested) |
| `src/audio/key.ts` | Key detection, Camelot, key-sync math (pure, tested) |
| `src/audio/pitch-shift.ts` | Real-time pitch shifter for key shift / key lock (pure, tested) |
| `src/audio/waveform.ts` / `analysis-worker.ts` | Waveform summary + analysis worker |
| `src/audio/effects.ts` | Beat FX implementations |
| `src/audio/mixmath.ts` | Crossfader/EQ/filter laws, sync & quantize math (pure, tested) |
| `src/library/*` | IndexedDB, library model, export formats (tested) |
| `src/midi/mapping.ts` | MIDI → control engine, 14-bit, jog decoding, MIDI Learn (tested) |
| `src/midi/ddj-flx2.ts` | Default DDJ-FLX2 mapping (**unverified on hardware**) |
| `src/midi/midi.ts` | MIDI device handling (native bridge in the desktop app, else Web MIDI), per-device mappings |
| `src/midi/learn.ts` | Generic MIDI Learn detection (14-bit, relative styles), mapping files, soft-takeover, learnable controls (tested) |
| `src/midi/presets.ts` | Built-in controller presets picked by port name, each with its source document |
| `src/midi/pioneer.ts` | Pioneer/AlphaTheta preset specs + `pioneerBindings()` builder (**unverified on hardware**) |
| `src/midi/hercules.ts`, `src/midi/reloop.ts`, `src/midi/denon.ts`, `src/midi/ni.ts` | Hercules DJControl Compact / Inpulse 200 / 500, Reloop Mixtour, Denon DJ MC4000 / MCX8000, NI Kontrol X1 presets (**unverified on hardware**) |
| `src/ui/*` | DOM UI, library/Loop Lab view, canvas waveform + platter renderers, prefs |
| `src/loops/*` | Loop Lab synthesis, catalogue, worker, runtime |
| `electron/*` | Desktop app main process, preload, file-access rules, native MIDI bridge |
| `tests/` | Vitest unit tests |

## Control ids
`deck{1,2}.{play,cue,sync,syncOff,reverse,start,shift,jogTouch,jogScratch,jogBend,jogSeek,tempo,
volume,trim,eqHigh,eqMid,eqLow,filter,pfl,load,loopIn,loopOut,reloop,loopHalve,loopDouble,
nudgeDown,nudgeUp,beatjumpBack,beatjumpFwd,hotcueN,hotcueClearN,beatloopN,beatjumpN,samplerN}`,
`mixer.crossfader`, `browser.{scroll,push}`, `fx.{toggle,beatDown,beatUp,next,level}`.
These are the contract between MIDI, keyboard and UI (`App.handleControl`).

## Other MIDI controllers (generic Learn + presets)
- **Any board:** Controller settings → Learn next to a control, then press / move it. Learn takes a short
  burst: CC n followed by CC n+32 (n < 32) becomes a 14-bit MSB/LSB binding; for jogs/browse the values
  pick the encoding (near 64 → 64-centred `jog`, near 1/127 → two's complement `encoder`); a single
  7-bit message settles after 600 ms. Learn SHIFT first, then hold it while learning: the binding gets
  `shift: true` (software shift layer). Unflagged bindings fire in any shift state, so hardware-shift
  boards (FLX2) are unchanged. Not supported: sign-bit relative encoders, pitch-bend faders, SysEx.
- **Per device:** mappings are stored under `endodj.midi.bindings.v2:<normalised port name>`. Load order:
  saved → (FLX2 or unknown board: the older global `endodj.midi.bindings.v1`, incl. its crossfader
  migration) → preset → empty (Learn). No device connected: the FLX2 defaults, as before.
- **Export/Import:** `{ format: "endodj-mapping", version: 2, device, bindings }`; bare arrays from older
  exports still import. Import validates every entry (`parseMappingFile`).
- **Soft takeover** (Controller settings, off by default): knobs/faders wait until they reach the on-screen value.
- **Presets:** only from the manufacturer's official MIDI document, cited in each preset's `source`.
  AlphaTheta's "List of MIDI messages" PDFs download directly from
  `https://downloads.support.alphatheta.com/software_info/dj-controllers/<MODEL>/<MODEL>_MIDI_Message_List_E1.pdf`
  (newer boards: `_MIDI_message_List_`), while support.alphatheta.com itself answers 403 to scripted clients.
  Built in: DDJ-FLX2 (`ddj-flx2.ts`; the official list confirms its numbers and also has MASTER CUE = 96 63,
  still unbound) and DDJ-FLX4, DDJ-400, DDJ-200, DDJ-REV1, DDJ-SB3, DDJ-SX3, DDJ-GRV6, DDJ-800, DDJ-1000,
  DDJ-FLX6 and DDJ-FLX10, all generated by `pioneerBindings()` in `pioneer.ts` from a small per-board
  spec, with the skipped controls listed next to each spec. Decks 1-2 only (no deck 3/4 layers). Pioneer boards
  have a hardware SHIFT layer, so SHIFT variants are separate notes, not `shift: true`. Every preset is
  `verified: false` (**none tested on hardware**), and the port-name patterns are guesses (each must match
  one board only, see `tests/presets.test.ts`). Lists exist but are not yet mapped: DDJ-REV5, DDJ-REV7 (Serato
  layouts), DDJ-XP2 (pads only). No list found for FLX6-GT, SB2, RB, SR2, 1000SRT, FLX5, WEGO4, RR, RZ, RX,
  SZ2 or RZX. Never copy Mixxx or other GPL mappings.
- **Other brands** (own module per brand, same rules: manufacturer document only, `source`, skipped list,
  `verified: false`; checked 2026-12):
  - `hercules.ts`: **DJControl Compact** (Hercules "DJControl Compact MIDI Mapping Version 1.1",
    ts.hercules.com/download/sound/manuals/DJC_Compact/DJC_Compact_MIDI_Mapping.pdf; the document writes "9x"
    without a channel, channel 1 assumed; EQ skipped, its direction text is unclear) and **DJControl Inpulse 200**
    (Guillemot "List of MIDI commands" V1.0, .../DJC_Inpulse200/DJControlInpulse200_MIDI_Commands_V_1_0.pdf; pads
    skipped because the modes are only called MODE1-4, SHIFT+buttons skipped because deck A and B are both
    listed on 94 xx) and **DJControl Inpulse 500** (Guillemot "MIDI COMMANDS" © 2022,
    .../DJC_Inpulse500/DJControlInpulse500_MIDI_Commands.pdf; pads skipped, modes are only "Mode 1-8"; jog touch
    skipped, listed as CC B1 08 like the tempo MSB). All three have a hardware SHIFT layer; jogs and browse are two's complement (`encoder`), so
    jog speed per tick may differ from Pioneer boards — tune on hardware.
  - `reloop.ts`: **Reloop Mixtour** (Reloop "MIXTOUR MIDI MAP", www.reloop.com/media/custom/upload/Reloop-Mixtour_MIDI-Map.pdf):
    mixer strip, LOAD, headphone cue, crossfader, TRAX press; TRAX rotate skipped (encoding not stated).
  - `denon.ts` (documents linked from www.denondj.com/downloads.html, files on cdn.inmusicbrands.com/denondj/):
    **MC4000** (MC4000 User Guide v1.2, "MIDI Commands", MC4000/MC4000-User-Guide-v1.2_00.pdf: deck ch 1/2,
    pads/loops ch 5/6, browser/crossfader ch 16; jog = CC 6 two's complement, bound to `jogScratch` plus the
    Platter Touch note; pitch fader MSB CC 41 / LSB CC 9) and **MCX8000** ("MCX8000 MIDI Command List" v1.0,
    MCX8000/Denon_DJ_MCX8000_MIDI_Command_List_v1.0.pdf: decks 1-2 only; Platter and Select encoders skipped,
    the list gives no encoding; pads = hot cues in every pad mode; pitch MSB CC 119 / LSB CC 9).
  - `ni.ts`: **TRAKTOR KONTROL X1** (first model, MIDI mode = SHIFT+HOTCUE) from 9.4 "Default MIDI Mapping Table"
    of docs.native-instruments.com/pdf-guides/traktor/traktor_kontrol_x1_manual_english.pdf (the table is a
    picture of the Controller Editor; CC numbers only, channel 1 assumed): transport, loop in/out, beat jump.
    The X1 MK2 and F1 manuals have no MIDI table (the F1 uses an NHL-based map); S-series manuals not checked.
  - Not added: Inpulse 300 (no exact MIDI PDF URL found; support.hercules.com answers a Cloudflare challenge
    to scripted clients). Roland DJ-707M "MIDI Implementation Chart" (roland.com download is a form that
    requires accepting Roland's EULA — a person has to fetch it). Denon DJ, found but not yet mapped: MC6000MK2 (MC6000Mk2/MC6000MK2_MIDI_Command_List.zip, an xlsx:
    "n = MIDI CH 0 to 3" with no deck-to-channel table in the rows read — its meter rows put mixer CH2 on 0xB2,
    so n is not simply the deck; pitch fader is Pitch Bend, unsupported), MC2000 / MC3000 owner's manuals
    (legacy/mc2000, legacy/mc3000: "MIDI command list" with "0x9n"; the MC2000 "Range of MIDI CH1/CH2" table
    and the MC3000 "MIDI channel assignment" figure were not read yet — next candidates), LC6000 PRIME
    (single-deck add-on, LC6000-PRIME-MIDI-Specification-v1.0.pdf, all on channel 1, jog CC 55 two's complement;
    open question: which EndoDJ deck a single-deck unit should drive), DN-HC1000S / DN-SC2000 manuals. Numark, Akai: numark.com / akaipro.com are not
    allowlisted, so only a cdn.inmusicbrands.com-restricted search was run (it found no DJ-controller MIDI table).
    Behringer CMD, Rane: no manufacturer MIDI table found.
- One controller at a time (native bridge and Web MIDI both open a single input).

## Design rules
- Keep DSP / math / mapping logic in **pure modules** with unit tests; keep Web Audio / DOM glue thin.
- Never claim hardware behaviour that hasn't been verified on a real DDJ-FLX2.

## Suggested next steps (in order)
1. Hardware verification checklist above.
2. Key detection + Camelot display (`src/audio/key.ts`, run in the analysis worker).
3. Key lock / master tempo: WSOLA time-stretch inside `player-core.ts`.
4. Read ID3/MP4 tags for title/artist/artwork.
5. Desktop packaging (Electron or Tauri) so it runs as an app without a dev server.
6. End-to-end test suite with Playwright (scripts used in session 1 are described below).

## How session 1 was verified
- `npm test` — unit tests for BPM detection, player core, mixer/sync math, MIDI mapping, exports.
- A Playwright script against `npm run build && npx vite preview` that imports two generated
  click tracks (124 & 128 BPM), loads them, checks BPM (exact), plays, syncs (tempo factor
  0.96875, phase error < 0.01 beat), checks audio reaches the master bus, loops, hot cues, FX,
  history, MIDI control dispatch, and an automix transition.

## Progress log
- Session 1: complete v0.1 feature set (see "Current state"); hardware verification pending.
- Session 2: Loop Lab, BPM detection rewrite, new theme/platters/compact layout, virtualised list,
  Electron desktop app + CI installers.
- Session 3: Ponytail rules + audit fixes, key detection / shift / lock / sync, bundled CC0 loops & FX,
  Aero Scene (Vista) theme.
- Session 4: Frutiger Aero redesign with day/night sky, platters by default, Settings tabs + Guides.
- Session 5: cover art on platters; FLX2 mapping aligned with the official manual (Pad FX mode, sampler
  stop, MASTER CUE; removed controls the FLX2 lacks); guided controller test with one-click fixes;
  auto-update from GitHub Releases.
- Session 6: native MIDI bridge; automatic analysis; folder tree; Automix in the library, Suggestions,
  Auto-set; beat/bar/phrase markers and sections; more effects and deck effects; PARTS; 20 loops
  incl. Hardstyle and Jersey Club; BPM and load-race fixes; tidier decks.
