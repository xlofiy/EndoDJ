import { describe, expect, it } from 'vitest';
import { challengeOf, Spotify, SpotifyError, type KV } from '../src/library/spotify';

class Mem implements KV {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

type Call = { url: string; init?: RequestInit };
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

function setup(responses: ((c: Call) => Response)[], t = { now: 1_000_000 }) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const c = { url: String(url), init };
    calls.push(c);
    const r = responses.shift();
    if (!r) throw new Error(`unexpected fetch ${url}`);
    return r(c);
  }) as typeof fetch;
  const store = new Mem();
  const session = new Mem();
  const sp = new Spotify(store, session, fetchFn, () => t.now);
  sp.clientId = '0123456789abcdef0123456789abcdef';
  return { sp, calls, store, session, t };
}

const tokenOk = (refresh?: string) => () => json(200, { access_token: 'AT', token_type: 'Bearer', expires_in: 3600, ...(refresh ? { refresh_token: refresh } : {}) });

async function connected(responses: ((c: Call) => Response)[] = [], t = { now: 1_000_000 }) {
  const s = setup([tokenOk('RT1'), ...responses], t);
  const url = new URL(await s.sp.startAuth('http://127.0.0.1:43821/callback'));
  await s.sp.finishAuth(`?code=C&state=${url.searchParams.get('state')}`);
  return s;
}

describe('Spotify PKCE login', () => {
  it('builds the authorize URL', async () => {
    const { sp, session } = setup([]);
    const url = new URL(await sp.startAuth('http://127.0.0.1:43821/callback'));
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    const q = url.searchParams;
    expect(q.get('client_id')).toBe('0123456789abcdef0123456789abcdef');
    expect(q.get('response_type')).toBe('code');
    expect(q.get('redirect_uri')).toBe('http://127.0.0.1:43821/callback');
    expect(q.get('scope')).toBe('playlist-read-private playlist-read-collaborative');
    expect(q.get('code_challenge_method')).toBe('S256');
    const pending = JSON.parse(session.getItem('endodj.spotify.pending')!);
    expect(pending.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(q.get('code_challenge')).toBe(await challengeOf(pending.verifier));
    expect(q.get('state')).toBe(pending.state);
    expect(url.toString()).not.toContain(pending.verifier);
  });

  it('RFC 7636 test vector', async () => {
    expect(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('needs a Client ID', async () => {
    const { sp } = setup([]);
    sp.clientId = '';
    await expect(sp.startAuth('http://127.0.0.1:1/callback')).rejects.toBeInstanceOf(SpotifyError);
  });

  it('exchanges the code with the verifier and the redirect actually used', async () => {
    const { sp, calls, session } = setup([tokenOk('RT1')]);
    const url = new URL(await sp.startAuth('http://127.0.0.1:43821/callback'));
    const { verifier } = JSON.parse(session.getItem('endodj.spotify.pending')!);
    await sp.finishAuth(`?code=CODE&state=${url.searchParams.get('state')}`, 'http://127.0.0.1:50000/callback');
    expect(calls[0].url).toBe('https://accounts.spotify.com/api/token');
    const body = new URLSearchParams(String(calls[0].init!.body));
    expect(Object.fromEntries(body)).toEqual({
      grant_type: 'authorization_code',
      code: 'CODE',
      redirect_uri: 'http://127.0.0.1:50000/callback',
      client_id: '0123456789abcdef0123456789abcdef',
      code_verifier: verifier,
    });
    expect((calls[0].init!.headers as Record<string, string>).Authorization).toBeUndefined(); // no client secret
    expect(sp.connected).toBe(true);
    expect(session.getItem('endodj.spotify.pending')).toBeNull();
  });

  it('rejects a callback with the wrong state, and a declined login', async () => {
    const { sp, calls } = setup([]);
    await sp.startAuth('http://127.0.0.1:43821/callback');
    await expect(sp.finishAuth('?code=X&state=evil')).rejects.toThrow(/state/);
    expect(calls).toHaveLength(0);
    const url = new URL(await sp.startAuth('http://127.0.0.1:43821/callback'));
    await expect(sp.finishAuth(`?error=access_denied&state=${url.searchParams.get('state')}`)).rejects.toThrow(/declined/);
    expect(sp.connected).toBe(false);
  });

  it('detects the browser redirect', async () => {
    const { sp } = setup([]);
    expect(sp.hasPendingRedirect('?code=a&state=b')).toBe(false);
    await sp.startAuth('http://127.0.0.1:5173/');
    expect(sp.hasPendingRedirect('?code=a&state=b')).toBe(true);
    expect(sp.hasPendingRedirect('?visuals=1')).toBe(false);
  });

  it('strips only the login answer from the address bar', async () => {
    const { withoutAuthParams } = await import('../src/library/spotify');
    expect(withoutAuthParams('?code=abc&state=xyz')).toBe('');
    expect(withoutAuthParams('?error=access_denied&state=xyz')).toBe('');
    expect(withoutAuthParams('?foo=1&code=abc&state=xyz')).toBe('?foo=1');
    expect(withoutAuthParams('?visuals=1')).toBeNull();
    expect(withoutAuthParams('?code=abc')).toBeNull(); // not Spotify's answer (no state)
    expect(withoutAuthParams('')).toBeNull();
  });

  it('Disconnect clears the tokens; a new Client ID too', async () => {
    const { sp, store } = await connected();
    sp.disconnect();
    expect(sp.connected).toBe(false);
    expect(store.getItem('endodj.spotify.tokens')).toBeNull();
    const b = await connected();
    b.sp.clientId = 'ffffffffffffffffffffffffffffffff';
    expect(b.sp.connected).toBe(false);
  });
});

describe('Spotify API calls', () => {
  it('refreshes an expiring token once, keeps a rotated refresh token', async () => {
    const t = { now: 1_000_000 };
    const s = await connected([tokenOk('RT2'), () => json(200, { items: [], next: null }), () => json(200, { items: [], next: null })], t);
    t.now += 3600_000;
    await Promise.all([s.sp.playlists(), s.sp.playlists()]);
    const refreshes = s.calls.filter((c) => c.url.endsWith('/api/token')).slice(1);
    expect(refreshes).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(String(refreshes[0].init!.body)))).toEqual({
      grant_type: 'refresh_token',
      refresh_token: 'RT1',
      client_id: '0123456789abcdef0123456789abcdef',
    });
    expect(JSON.parse(s.store.getItem('endodj.spotify.tokens')!).refresh).toBe('RT2');
  });

  it('keeps the refresh token when the response has none; invalid_grant disconnects', async () => {
    const t = { now: 1_000_000 };
    const s = await connected([tokenOk(), () => json(200, { items: [], next: null }), () => json(400, { error: 'invalid_grant' })], t);
    t.now += 3600_000;
    await s.sp.playlists();
    expect(JSON.parse(s.store.getItem('endodj.spotify.tokens')!).refresh).toBe('RT1');
    t.now += 3600_000;
    await expect(s.sp.playlists()).rejects.toThrow(/Connect again/);
    expect(s.sp.connected).toBe(false);
  });

  it('retries once after a 401 with a fresh token', async () => {
    const s = await connected([() => json(401, {}), tokenOk(), () => json(200, { items: [], next: null })]);
    await s.sp.playlists();
    expect(s.calls.map((c) => c.url.replace(/\?.*/, ''))).toEqual([
      'https://accounts.spotify.com/api/token',
      'https://api.spotify.com/v1/me/playlists',
      'https://accounts.spotify.com/api/token',
      'https://api.spotify.com/v1/me/playlists',
    ]);
  });

  it('pages through playlists and playlist items (item, or the older track field)', async () => {
    const tr = (name: string) => ({ id: name, type: 'track', name, duration_ms: 1000, artists: [{ name: 'A' }], external_urls: { spotify: `https://open.spotify.com/track/${name}` } });
    const s = await connected([
      () => json(200, { items: [{ id: 'p1', name: 'One', items: { total: 3 } }], next: 'https://api.spotify.com/v1/me/playlists?offset=50&limit=50' }),
      () => json(200, { items: [{ id: 'p2', name: 'Two', tracks: { total: 1 } }, null], next: null }),
      () => json(200, { items: [{ item: tr('a') }, { item: null }], next: 'https://api.spotify.com/v1/playlists/p1/items?offset=100&limit=100', total: 3 }),
      () => json(200, { items: [{ track: tr('b') }, { item: { ...tr('ep'), type: 'episode' } }], next: null, total: 3 }),
    ]);
    expect(await s.sp.playlists()).toEqual([
      { id: 'p1', name: 'One', total: 3, url: '' },
      { id: 'p2', name: 'Two', total: 1, url: '' },
    ]);
    const progress: number[] = [];
    const songs = await s.sp.playlistSongs('p1', (n) => progress.push(n));
    expect(songs.map((x) => x.name)).toEqual(['a', 'b']);
    expect(songs[0]).toEqual({ id: 'a', name: 'a', artists: ['A'], durationMs: 1000, url: 'https://open.spotify.com/track/a' });
    expect(progress).toEqual([1, 2]);
    expect(s.calls[3].url).toBe('https://api.spotify.com/v1/playlists/p1/items?limit=100');
    expect((s.calls[3].init!.headers as Record<string, string>).Authorization).toBe('Bearer AT');
  });

  it('searches tracks 10 at a time', async () => {
    const s = await connected([() => json(200, { tracks: { items: [], total: 0 } })]);
    await s.sp.search('daft punk', 10);
    const u = new URL(s.calls[1].url);
    expect(u.pathname).toBe('/v1/search');
    expect(Object.fromEntries(u.searchParams)).toEqual({ q: 'daft punk', type: 'track', limit: '10', offset: '10' });
  });

  it('plain errors for 429, 403 and 404', async () => {
    const s = await connected([
      () => json(429, {}, { 'Retry-After': '7' }),
      () => json(429, { error: { status: 429, message: 'Too many requests', reason: 'QUOTA_EXCEEDED' } }),
      () => json(403, { error: { status: 403, message: 'Check settings on https://developer.spotify.com/dashboard, the user may not be registered.' } }),
      () => json(404, { error: { status: 404, message: 'Not found' } }),
    ]);
    await expect(s.sp.search('x')).rejects.toMatchObject({ kind: 'rate', retryAfter: 7, message: expect.stringContaining('in 7 s') });
    await expect(s.sp.search('x')).rejects.toMatchObject({ kind: 'rate', retryAfter: null, message: expect.stringContaining('quota') });
    await expect(s.sp.playlists()).rejects.toMatchObject({ kind: 'forbidden', message: expect.stringContaining('User Management') });
    await expect(s.sp.playlistSongs('x')).rejects.toMatchObject({ kind: 'notfound' });
  });
});
