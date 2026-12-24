/**
 * Spotify Web API client: Authorization Code with PKCE (no client secret), token refresh, paged reads.
 * Metadata only — EndoDJ never streams, plays, records or analyses Spotify audio (the Developer Policy forbids
 * mixing Spotify content, and the audio is DRM-protected). `fetch` and storage are injected so it is unit-tested.
 */
import type { SpotifySong } from './spotify-match';

export const SCOPES = 'playlist-read-private playlist-read-collaborative';
/** Desktop app: register exactly this in the Spotify dashboard (the app listens on it during login). */
export const DESKTOP_REDIRECT = 'http://127.0.0.1:43821/callback';
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';

/**
 * The page's query without Spotify's login answer (`code`, `state`, `error`), or null when there is none.
 * The code is single-use but must never stay in the address bar (history, screenshots, shared links).
 */
export function withoutAuthParams(search: string): string | null {
  const q = new URLSearchParams(search);
  if (!q.has('state') || !(q.has('code') || q.has('error'))) return null;
  for (const k of ['code', 'state', 'error', 'error_description']) q.delete(k);
  const rest = q.toString();
  return rest ? `?${rest}` : '';
}

const K_CLIENT = 'endodj.spotify.clientId';
const K_TOKENS = 'endodj.spotify.tokens';
const K_PENDING = 'endodj.spotify.pending';

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

interface Tokens {
  access: string;
  refresh: string;
  expiresAt: number;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  total: number;
  url: string;
}

export class SpotifyError extends Error {
  constructor(
    message: string,
    readonly kind: 'auth' | 'rate' | 'forbidden' | 'notfound' | 'other',
    /** seconds, for 'rate' (null when Spotify does not say or the browser hides the header) */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** RFC 7636 S256 challenge of a verifier. */
export async function challengeOf(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

interface ApiTrack {
  id: string | null;
  type?: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  external_urls?: { spotify?: string };
  is_local?: boolean;
}

function song(t: ApiTrack | null | undefined): SpotifySong | null {
  if (!t || (t.type && t.type !== 'track') || !t.name) return null; // removed tracks are null; skip episodes
  return {
    id: t.id ?? `local:${t.name}`,
    name: t.name,
    artists: (t.artists ?? []).map((a) => a.name).filter(Boolean),
    durationMs: t.duration_ms ?? 0,
    url: t.external_urls?.spotify ?? '',
  };
}

export class Spotify {
  private refreshing: Promise<string> | null = null;

  constructor(
    private store: KV,
    /** survives the browser redirect to Spotify and back (sessionStorage) */
    private session: KV,
    private fetchFn: typeof fetch = (...a) => fetch(...a),
    private now: () => number = Date.now,
  ) {}

  get clientId(): string {
    return this.store.getItem(K_CLIENT) ?? '';
  }

  set clientId(id: string) {
    const v = id.trim();
    if (v !== this.clientId) this.disconnect(); // tokens belong to the old app
    if (v) this.store.setItem(K_CLIENT, v);
    else this.store.removeItem(K_CLIENT);
  }

  get connected(): boolean {
    return !!this.tokens();
  }

  /** Forget the tokens (the Client ID stays). */
  disconnect(): void {
    this.store.removeItem(K_TOKENS);
    this.session.removeItem(K_PENDING);
  }

  private tokens(): Tokens | null {
    try {
      const t = JSON.parse(this.store.getItem(K_TOKENS) ?? 'null') as Tokens | null;
      return t && typeof t.access === 'string' && typeof t.refresh === 'string' ? t : null;
    } catch {
      return null;
    }
  }

  /** Step 1: the URL to send the user to. Keeps the verifier and state for step 2. */
  async startAuth(redirectUri: string): Promise<string> {
    if (!/^[0-9a-z]{16,64}$/i.test(this.clientId)) throw new SpotifyError('Paste your app’s Client ID first (letters and digits, from the Spotify dashboard).', 'auth');
    const verifier = random(48); // 64 chars
    const state = random(16);
    this.session.setItem(K_PENDING, JSON.stringify({ verifier, state, redirectUri }));
    const q = new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      state,
      scope: SCOPES,
      code_challenge_method: 'S256',
      code_challenge: await challengeOf(verifier),
    });
    return `${ACCOUNTS}/authorize?${q}`;
  }

  /** Is this page load the return from Spotify's login (browser build)? */
  hasPendingRedirect(search: string): boolean {
    const q = new URLSearchParams(search);
    return !!this.session.getItem(K_PENDING) && q.has('state') && (q.has('code') || q.has('error'));
  }

  /**
   * Step 2: check `state` and swap the code for tokens. `redirectUri` overrides the one from step 1 (the desktop app
   * falls back to another port when the registered one is busy).
   */
  async finishAuth(search: string, redirectUri?: string): Promise<void> {
    const pending = JSON.parse(this.session.getItem(K_PENDING) ?? 'null') as { verifier: string; state: string; redirectUri: string } | null;
    this.session.removeItem(K_PENDING);
    const q = new URLSearchParams(search);
    if (!pending || q.get('state') !== pending.state) throw new SpotifyError('Spotify login did not match this request (state check failed). Try Connect again.', 'auth');
    const err = q.get('error');
    if (err) throw new SpotifyError(err === 'access_denied' ? 'Spotify access was declined.' : `Spotify login failed: ${err}`, 'auth');
    const code = q.get('code');
    if (!code) throw new SpotifyError('Spotify sent no authorization code.', 'auth');
    await this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri ?? pending.redirectUri,
      client_id: this.clientId,
      code_verifier: pending.verifier,
    });
  }

  private async tokenRequest(body: Record<string, string>): Promise<string> {
    const res = await this.fetchFn(`${ACCOUNTS}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
    if (!res.ok || !json.access_token) {
      if (json.error === 'invalid_grant') {
        this.disconnect();
        throw new SpotifyError('Your Spotify login has expired or was revoked. Press Connect again.', 'auth');
      }
      if (json.error === 'invalid_client') throw new SpotifyError('Spotify rejected the Client ID. Check it in Settings → Spotify.', 'auth');
      if (res.status === 429) throw new SpotifyError('Spotify is rate-limiting logins. Try again in a minute.', 'rate', retryAfter(res));
      throw new SpotifyError(`Spotify login failed (${json.error_description ?? json.error ?? res.status}).`, 'auth');
    }
    const refresh = json.refresh_token ?? body.refresh_token ?? this.tokens()?.refresh; // the response may rotate it
    if (!refresh) throw new SpotifyError('Spotify sent no refresh token.', 'auth');
    this.store.setItem(K_TOKENS, JSON.stringify({ access: json.access_token, refresh, expiresAt: this.now() + (json.expires_in ?? 3600) * 1000 }));
    return json.access_token;
  }

  /** A valid access token, refreshed shortly before it expires (one refresh at a time). */
  private async accessToken(force = false): Promise<string> {
    const t = this.tokens();
    if (!t) throw new SpotifyError('Not connected to Spotify.', 'auth');
    if (!force && t.expiresAt - this.now() > 60_000) return t.access;
    this.refreshing ??= this.tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: this.clientId }).finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** GET an API path (or a full `next` URL from Spotify) with the user's token. */
  async get<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith(`${API}/`) ? pathOrUrl : `${API}${pathOrUrl}`;
    let res = await this.fetchFn(url, { headers: { Authorization: `Bearer ${await this.accessToken()}` } });
    if (res.status === 401) res = await this.fetchFn(url, { headers: { Authorization: `Bearer ${await this.accessToken(true)}` } });
    if (res.ok) return (await res.json()) as T;
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; reason?: string } };
    const msg = body.error?.message ?? '';
    if (res.status === 401) {
      this.disconnect();
      throw new SpotifyError('Spotify no longer accepts this login. Press Connect again.', 'auth');
    }
    if (res.status === 429) {
      const s = retryAfter(res);
      const quota = body.error?.reason === 'QUOTA_EXCEEDED' ? ' (your app’s request quota is used up)' : '';
      throw new SpotifyError(`Spotify rate limit reached${quota}. Try again ${s ? `in ${s} s` : 'in a minute'}.`, 'rate', s);
    }
    if (res.status === 403)
      throw new SpotifyError(
        /registered/i.test(msg)
          ? 'Spotify refused: this Spotify account is not on your app’s allowlist. Add it under User Management in the Spotify dashboard (or log in with the app owner’s account).'
          : `Spotify refused access${msg ? ` (“${msg}”)` : ''}. Personal-tier apps need the app owner to have Spotify Premium, and some playlists cannot be read by apps.`,
        'forbidden',
      );
    if (res.status === 404) throw new SpotifyError('Spotify cannot show this playlist to apps (Spotify’s own editorial playlists are not available).', 'notfound');
    throw new SpotifyError(`Spotify error ${res.status}${msg ? `: ${msg}` : ''}.`, 'other');
  }

  /** All of the user's playlists (owned and followed). */
  async playlists(): Promise<SpotifyPlaylist[]> {
    type Page = { items: ({ id: string; name: string; items?: { total: number }; tracks?: { total: number }; external_urls?: { spotify?: string } } | null)[]; next: string | null };
    const out: SpotifyPlaylist[] = [];
    for (let next: string | null = '/me/playlists?limit=50'; next; ) {
      const page: Page = await this.get<Page>(next);
      for (const p of page.items) if (p) out.push({ id: p.id, name: p.name, total: p.items?.total ?? p.tracks?.total ?? 0, url: p.external_urls?.spotify ?? '' });
      next = page.next;
    }
    return out;
  }

  /** Every song in a playlist, 100 per request; `onPage` reports progress. */
  async playlistSongs(id: string, onPage?: (loaded: number, total: number) => void): Promise<SpotifySong[]> {
    type Page = { items: { item?: ApiTrack | null; track?: ApiTrack | null }[]; next: string | null; total: number };
    const out: SpotifySong[] = [];
    for (let next: string | null = `/playlists/${encodeURIComponent(id)}/items?limit=100`; next; ) {
      const page: Page = await this.get<Page>(next);
      for (const it of page.items) {
        const s = song(it.item ?? it.track); // `track` is the field's name before the February 2026 rename
        if (s) out.push(s);
      }
      onPage?.(out.length, page.total);
      next = page.next;
    }
    return out;
  }

  /** Search Spotify songs (10 per page: Spotify's current maximum). */
  async search(query: string, offset = 0): Promise<{ songs: SpotifySong[]; total: number }> {
    const q = new URLSearchParams({ q: query.slice(0, 250), type: 'track', limit: '10', offset: String(offset) });
    const res = await this.get<{ tracks: { items: ApiTrack[]; total: number } }>(`/search?${q}`);
    return { songs: res.tracks.items.map(song).filter((s): s is SpotifySong => !!s), total: res.tracks.total };
  }
}

function retryAfter(res: Response): number | null {
  const s = parseInt(res.headers.get('Retry-After') ?? '', 10);
  return Number.isFinite(s) && s >= 0 ? s : null;
}
