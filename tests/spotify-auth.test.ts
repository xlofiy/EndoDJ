import { describe, expect, it } from 'vitest';
// @ts-ignore — no Node typings in this project
import http from 'node:http';
// @ts-ignore — CommonJS module of the Electron main process
import { authorize } from '../electron/spotify-auth.cjs';

const AUTH = 'https://accounts.spotify.com/authorize?client_id=x&state=S1&redirect_uri=http%3A%2F%2F127.0.0.1%3A43821%2Fcallback';

function get(url: string): Promise<number> {
  return new Promise((resolve, reject) => http.get(url, (r: { resume(): void; statusCode?: number }) => (r.resume(), resolve(r.statusCode ?? 0))).on('error', reject));
}

/** start a login; returns the URL "opened in the browser" and the login's result */
async function start(port: number, timeoutMs = 2000) {
  let opened!: (u: string) => void;
  const openedUrl = new Promise<string>((r) => (opened = r));
  const result = authorize(AUTH, { openExternal: (u: string) => opened(u), port, timeoutMs }) as Promise<{ query: string; redirectUri: string }>;
  return { opened: await openedUrl, result };
}

describe('desktop Spotify login (loopback redirect)', () => {
  it('only accepts Spotify authorize URLs with a state', async () => {
    await expect(authorize('https://evil.example/authorize?state=a', { openExternal: () => {} })).rejects.toThrow(/Spotify/);
    await expect(authorize('https://accounts.spotify.com/authorize', { openExternal: () => {} })).rejects.toThrow(/state/);
  });

  it('receives the callback with the right state, ignores others, then closes', async () => {
    const { opened, result } = await start(0);
    const redirect = new URL(opened).searchParams.get('redirect_uri')!;
    expect(redirect).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    const base = redirect.replace('/callback', '');
    expect(await get(`${base}/favicon.ico`)).toBe(404);
    expect(await get(`${redirect}?code=C&state=WRONG`)).toBe(404);
    expect(await get(`${redirect}?code=C&state=S1`)).toBe(200);
    expect(await result).toEqual({ query: '?code=C&state=S1', redirectUri: redirect });
    await expect(get(`${redirect}?code=C&state=S1`)).rejects.toThrow(); // server closed
  });

  it('falls back to another port when the registered one is busy', async () => {
    const busy = http.createServer();
    await new Promise<void>((r) => busy.listen(0, '127.0.0.1', () => r()));
    const port = (busy.address() as { port: number }).port;
    const { opened, result } = await start(port);
    const redirect = new URL(opened).searchParams.get('redirect_uri')!;
    expect(redirect).not.toContain(`:${port}/`);
    await get(`${redirect}?error=access_denied&state=S1`);
    expect((await result).query).toBe('?error=access_denied&state=S1');
    busy.close();
  });

  it('times out', async () => {
    const { result } = await start(0, 50);
    await expect(result).rejects.toThrow(/timed out/);
  });
});
