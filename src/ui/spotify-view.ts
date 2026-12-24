/**
 * Library → Spotify: the user's Spotify playlists and song search, each song matched to the user's own files.
 * Metadata only: no Spotify audio is ever streamed, played, recorded or analysed. Thin DOM glue over
 * `library/spotify.ts` (API) and `library/spotify-match.ts` (matching).
 */
import type { App } from '../app/app';
import { AUTOMIX_ID, native } from '../library/library';
import { DESKTOP_REDIRECT, Spotify, SpotifyError, withoutAuthParams, type SpotifyPlaylist } from '../library/spotify';
import { buildIndex, matchSong, missingList, type LocalMatch, type MatchIndex, type SpotifySong } from '../library/spotify-match';
import { formatDuration } from '../library/export';
import { esc, OVERSCAN, ROW_H } from './library-view';
import { visibleRange } from './virtual';

export const SPOTIFY_VIEW = '__spotify__';

/** Where Spotify sends the browser back to: this page (never "localhost", which Spotify rejects). */
function redirectUri(): string {
  return native ? DESKTOP_REDIRECT : `${location.origin}${location.pathname}`;
}

/** the login exchange started on page load (browser build), awaited by the view for its message */
let redirectDone: Promise<void> | null = null;

/**
 * Browser build, on page load (before "Start EndoDJ"): Spotify redirected back here with a single-use code. Take it
 * out of the address bar at once and exchange it now, while it is fresh; a stale one (no login pending) is just removed.
 */
export function finishSpotifyRedirect(): void {
  const rest = withoutAuthParams(location.search);
  if (rest === null || native) return;
  const search = location.search;
  history.replaceState(null, '', `${location.pathname}${rest}${location.hash}`);
  const api = new Spotify(localStorage, sessionStorage);
  if (!api.hasPendingRedirect(search)) return;
  redirectDone = api.finishAuth(search);
  redirectDone.catch(() => {}); // reported by the view once the app has started
}

export class SpotifyView {
  readonly api = new Spotify(localStorage, sessionStorage);
  private playlists: SpotifyPlaylist[] | null = null;
  /** what the list shows: a playlist, or search results */
  private source: { kind: 'playlist'; playlist: SpotifyPlaylist } | { kind: 'search'; q: string; offset: number; total: number } | null = null;
  private songs: SpotifySong[] = [];
  private matches: (LocalMatch | null)[] = [];
  private msg = '';
  private busy = false;
  /** drops answers to requests the user has since replaced */
  private req = 0;
  private index: MatchIndex | null = null;
  /** the library changed since the last match (imports, and tags / lengths from background analysis) */
  private dirty = false;
  private lastMatch = 0;
  private timer = 0;
  private html = '';
  /** rows rendered for this window and match state ('' = render again) */
  private rowsKey = '';
  private matchVersion = 0;

  constructor(
    private app: App,
    private toast: (m: string, e?: boolean) => void,
    /** re-render the library (to switch to this view) */
    private open: () => void,
  ) {}

  private get root(): HTMLElement {
    return document.querySelector<HTMLElement>('#spotify')!;
  }

  /** Browser build: finish a login when Spotify redirected back to this page. */
  async init(): Promise<void> {
    this.app.library.on(() => (this.dirty = true));
    // virtual scrolling of the song table (long playlists): re-render the visible rows on scroll / resize
    this.root.addEventListener('scroll', () => this.renderRows(), { passive: true });
    new ResizeObserver(() => this.renderRows()).observe(this.root);
    if (!redirectDone) return;
    try {
      await redirectDone;
      redirectDone = null;
      this.toast('Connected to Spotify.');
      this.open();
    } catch (e) {
      this.toast((e as Error).message, true);
    }
  }

  private fail(e: unknown): void {
    this.msg = e instanceof SpotifyError ? e.message : `Spotify: ${(e as Error).message}`;
    this.busy = false;
    if (!this.api.connected) this.toast(this.msg, true); // login expired: the setup panel has no message line
    this.render();
  }

  private rematch(): void {
    if (this.dirty || !this.index) this.index = buildIndex(this.app.library.tracks.values());
    this.dirty = false;
    this.lastMatch = Date.now();
    this.matches = this.songs.map((s) => matchSong(s, this.index!));
    this.matchVersion++;
  }

  private async loadPlaylists(): Promise<void> {
    const id = ++this.req;
    this.busy = true;
    this.msg = 'Loading your playlists…';
    this.render();
    try {
      const list = await this.api.playlists();
      if (id !== this.req) return;
      this.playlists = list;
      this.msg = list.length ? '' : 'No playlists on this Spotify account.';
      this.busy = false;
      this.render();
    } catch (e) {
      if (id === this.req) this.fail(e);
    }
  }

  private async showPlaylist(p: SpotifyPlaylist): Promise<void> {
    const id = ++this.req;
    this.source = { kind: 'playlist', playlist: p };
    this.songs = [];
    this.matches = [];
    this.busy = true;
    this.msg = `Loading “${p.name}”…`;
    this.render();
    try {
      const songs = await this.api.playlistSongs(p.id, (n, total) => {
        if (id !== this.req) return;
        this.msg = `Loading “${p.name}”: ${n} of ${total}…`;
        this.render();
      });
      if (id !== this.req) return;
      this.songs = songs;
      this.rematch();
      this.msg = songs.length ? '' : 'This playlist has no songs.';
      this.busy = false;
      this.render();
    } catch (e) {
      if (id === this.req) this.fail(e);
    }
  }

  /** Search Spotify songs (Enter in the library search box). */
  async search(q: string, offset = 0): Promise<void> {
    q = q.trim();
    if (!q || !this.api.connected) return;
    const id = ++this.req;
    this.busy = true;
    this.msg = `Searching Spotify for “${q}”…`;
    this.render();
    try {
      const res = await this.api.search(q, offset);
      if (id !== this.req) return;
      this.source = { kind: 'search', q, offset, total: res.total };
      this.songs = res.songs;
      this.rematch();
      this.msg = res.songs.length ? '' : `No Spotify songs for “${q}”.`;
      this.busy = false;
      this.render();
    } catch (e) {
      if (id === this.req) this.fail(e);
    }
  }

  /** Called on every library render: rebuilds the DOM only when something changed; re-matches when files were added or removed. */
  render(): void {
    const root = this.root;
    if (!this.api.connected) {
      if (this.html !== 'setup') this.renderSetup(root, true); // keep the Client ID field (focus) across library updates
      this.html = 'setup';
      return;
    }
    if (this.playlists === null && !this.busy && !this.msg) void this.loadPlaylists();
    if (this.songs.length && this.dirty) {
      // background analysis changes the library every few seconds: re-match at most every 2 s, and once after the last change
      const wait = 2000 - (Date.now() - this.lastMatch);
      if (wait <= 0) this.rematch();
      else if (!this.timer)
        this.timer = window.setTimeout(() => {
          this.timer = 0;
          if (!this.root.hidden) this.render();
        }, wait);
    }
    const src = this.source;
    const found = this.matches.filter(Boolean).length;
    const pager =
      src?.kind === 'search'
        ? `<button id="sp-prev" ${src.offset ? '' : 'disabled'}>◂ Previous</button><span class="muted">${src.offset + 1}–${src.offset + this.songs.length} of ${src.total}</span><button id="sp-next" ${src.offset + 10 < Math.min(src.total, 1000) ? '' : 'disabled'}>Next ▸</button>`
        : '';
    const html = `
      <div class="sp-head">
        <label>Playlist <select id="sp-playlist" aria-label="Spotify playlist"><option value="">${this.playlists ? 'Choose a playlist…' : 'Loading…'}</option>${(this.playlists ?? [])
          .map((p) => `<option value="${esc(p.id)}" ${src?.kind === 'playlist' && src.playlist.id === p.id ? 'selected' : ''}>${esc(p.name)} (${p.total})</option>`)
          .join('')}</select></label>
        <button id="sp-reload" title="Reload your Spotify playlists">⟳</button>
        ${src?.kind === 'playlist' && src.playlist.url.startsWith('https://open.spotify.com/') ? `<a href="${esc(src.playlist.url)}" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a>` : ''}
        <span class="muted">or type in the search box above and press Enter to search Spotify</span>
        <span class="sep"></span>
        <button id="sp-disconnect" title="Log out of Spotify in EndoDJ and delete the stored login">Disconnect</button>
      </div>
      <p class="sp-msg ${this.busy ? '' : 'err'}" role="${this.busy ? 'status' : 'alert'}" ${this.msg ? '' : 'hidden'}>${esc(this.msg)}</p>
      ${
        this.songs.length
          ? `<div class="sp-actions">
              <b>${found} of ${this.songs.length}</b><span class="muted">in your library</span>
              <button id="sp-new" ${found ? '' : 'disabled'}>Add matches to a new playlist</button>
              <button id="sp-queue" ${found ? '' : 'disabled'}>Add matches to Automix queue</button>
              <button id="sp-copy" ${found < this.songs.length ? '' : 'disabled'}>Copy missing list</button>
              ${pager}
            </div>
            <table class="sp-table"><thead><tr><th scope="col" style="width:52px">#</th><th scope="col">Spotify song</th><th scope="col" style="width:64px">Length</th><th scope="col" style="width:40%">Your file</th></tr></thead>
            <tbody id="sp-rows"><tr class="spacer"><td colspan="4" style="height:${this.songs.length * ROW_H}px"></td></tr></tbody></table>`
          : ''
      }
      <p class="note">Song and playlist names from <b>Spotify</b>. EndoDJ only reads names and lengths to find your own files — it never plays, records or analyses Spotify audio.</p>`;
    if (html === this.html) return this.renderRows(); // library re-renders often: keep the DOM (focus, scroll) when nothing changed
    this.html = html;
    root.innerHTML = html;
    this.rowsKey = '';
    this.renderRows();
    const sel = root.querySelector<HTMLSelectElement>('#sp-playlist')!;
    sel.onchange = () => {
      const p = this.playlists?.find((x) => x.id === sel.value);
      if (p) void this.showPlaylist(p);
    };
    root.querySelector<HTMLButtonElement>('#sp-reload')!.onclick = () => void this.loadPlaylists();
    root.querySelector<HTMLButtonElement>('#sp-disconnect')!.onclick = () => this.disconnect();
    root.querySelector<HTMLButtonElement>('#sp-prev')?.addEventListener('click', () => src?.kind === 'search' && void this.search(src.q, Math.max(0, src.offset - 10)));
    root.querySelector<HTMLButtonElement>('#sp-next')?.addEventListener('click', () => src?.kind === 'search' && void this.search(src.q, src.offset + 10));
    root.querySelector<HTMLButtonElement>('#sp-new')?.addEventListener('click', () => void this.addToNewPlaylist());
    root.querySelector<HTMLButtonElement>('#sp-queue')?.addEventListener('click', () => void this.addTo(AUTOMIX_ID, 'the Automix queue'));
    root.querySelector<HTMLButtonElement>('#sp-copy')?.addEventListener('click', () => {
      const text = missingList(this.songs.filter((_, i) => !this.matches[i]));
      navigator.clipboard.writeText(text).then(
        () => this.toast('Missing songs copied (one “Artist - Title” per line).'),
        () => this.toast('Could not copy to the clipboard.', true),
      );
    });
  }

  /** Only the rows in (and around) the view: a playlist can have thousands of songs. */
  private renderRows(): void {
    const tbody = this.root.querySelector<HTMLElement>('#sp-rows');
    if (!tbody || this.root.hidden) return;
    const src = this.source;
    const lib = this.app.library;
    // rows start below the header blocks, which scroll with them
    const top = this.root.getBoundingClientRect().top - tbody.getBoundingClientRect().top;
    const n = this.songs.length;
    const [first, last] = visibleRange(top, this.root.clientHeight || 400, n, ROW_H, OVERSCAN);
    const key = `${first}:${last}:${n}:${this.matchVersion}`;
    if (key === this.rowsKey) return;
    this.rowsKey = key;
    const row = (s: SpotifySong, i: number) => {
      const m = this.matches[i];
      const rec = m ? lib.tracks.get(m.id) : undefined;
      return `<tr class="${rec ? '' : 'missing'}">
        <td class="num">${i + 1 + (src?.kind === 'search' ? src.offset : 0)}</td>
        <td>${s.url.startsWith('https://open.spotify.com/') ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="Open in Spotify">${esc(s.name)}</a>` : esc(s.name)}<span class="muted"> · ${esc(s.artists.join(', '))}</span></td>
        <td class="num">${s.durationMs ? formatDuration(s.durationMs / 1000) : ''}</td>
        <td>${
          rec
            ? `<span title="${esc(rec.fileName)}">${esc(rec.artist ? `${rec.artist} – ${rec.title}` : rec.title)}</span> <span class="sp-conf" title="Match confidence">${Math.round(m!.confidence * 100)} %</span>`
            : '<span class="sp-missing">missing</span>'
        }</td></tr>`;
    };
    const parts = [`<tr class="spacer"><td colspan="4" style="height:${first * ROW_H}px"></td></tr>`];
    for (let i = first; i < last; i++) parts.push(row(this.songs[i], i));
    parts.push(`<tr class="spacer"><td colspan="4" style="height:${(n - last) * ROW_H}px"></td></tr>`);
    tbody.innerHTML = parts.join('');
  }

  private matchedIds(): string[] {
    return [...new Set(this.matches.filter((m): m is LocalMatch => !!m).map((m) => m.id))];
  }

  private async addTo(playlistId: string, name: string): Promise<void> {
    const ids = this.matchedIds();
    await this.app.library.addToPlaylist(playlistId, ids);
    this.toast(`Added ${ids.length} tracks to ${name}.`);
  }

  private async addToNewPlaylist(): Promise<void> {
    const src = this.source;
    const name = prompt('New playlist name', src?.kind === 'playlist' ? src.playlist.name : `Spotify · ${src?.q ?? ''}`);
    if (!name) return;
    const p = await this.app.library.createPlaylist(name);
    await this.addTo(p.id, `“${name}” (under Playlists)`);
  }

  private disconnect(): void {
    this.api.disconnect();
    this.playlists = null;
    this.source = null;
    this.songs = [];
    this.matches = [];
    this.msg = '';
    this.req++;
    this.toast('Disconnected from Spotify. The stored login was deleted.');
    this.open();
  }

  private async connect(): Promise<void> {
    try {
      const url = await this.api.startAuth(redirectUri());
      if (native?.spotify) {
        this.toast('Log in to Spotify in your browser, then come back here.');
        const r = await native.spotify.authorize(url);
        await this.api.finishAuth(r.query, r.redirectUri);
        this.toast('Connected to Spotify.');
        this.playlists = null;
        this.msg = '';
        this.open();
      } else {
        if (this.app.engine.decks.some((d) => d.playing) && !confirm('Spotify login reloads EndoDJ and stops the music. Continue?')) return;
        location.assign(url);
      }
    } catch (e) {
      this.toast((e as Error).message, true);
    }
  }

  /** Client ID, setup steps, Connect / Disconnect: in Settings → General and in this view before connecting. */
  renderSetup(box: HTMLElement, inView = false): void {
    const redirect = redirectUri();
    const localhost = !native && location.hostname === 'localhost';
    box.innerHTML = `
      <div class="sp-setup">
        ${inView ? '<h3>Spotify</h3>' : ''}
        <p>Bring in your Spotify playlists and find the songs <b>in your own music files</b>. EndoDJ only reads song names;
          it never plays, records or analyses Spotify audio (Spotify does not allow DJ apps to use it).</p>
        <ol>
          <li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">developer.spotify.com/dashboard</a>,
            log in and <b>Create app</b> (any name; tick <b>Web API</b>).</li>
          <li>Add this <b>Redirect URI</b>: <code>${esc(redirect)}</code> <button type="button" data-copy="${esc(redirect)}">Copy</button>
            ${localhost ? '<br><b class="sp-missing">Spotify does not accept “localhost”: open EndoDJ at 127.0.0.1 instead (same port).</b>' : ''}</li>
          <li>Copy the app’s <b>Client ID</b> and paste it here, then press Connect.</li>
        </ol>
        <div class="field"><span>Client ID</span><input class="sp-client" aria-label="Spotify Client ID" spellcheck="false" autocomplete="off" value="${esc(this.api.clientId)}" placeholder="32 letters and digits" />
          ${this.api.connected ? '<button type="button" class="sp-disc">Disconnect</button>' : '<button type="button" class="sp-conn on">Connect</button>'}</div>
        <p class="muted">Apps on Spotify’s Personal tier: the app owner needs Spotify Premium, and other people’s accounts must be added under
          <b>User Management</b> in the dashboard. Disconnect deletes the login stored in EndoDJ.</p>
      </div>`;
    const input = box.querySelector<HTMLInputElement>('.sp-client')!;
    input.onchange = () => {
      this.api.clientId = input.value;
      this.renderSetup(box, inView);
    };
    box.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = (e) =>
      void navigator.clipboard.writeText((e.currentTarget as HTMLElement).dataset.copy!).then(() => this.toast('Redirect URI copied.'), () => this.toast('Could not copy.', true));
    box.querySelector<HTMLButtonElement>('.sp-conn')?.addEventListener('click', () => {
      this.api.clientId = input.value;
      void this.connect().then(() => !inView && this.api.connected && this.renderSetup(box)); // Settings: show Disconnect
    });
    box.querySelector<HTMLButtonElement>('.sp-disc')?.addEventListener('click', () => {
      this.disconnect();
      this.renderSetup(box, inView);
    });
  }
}
