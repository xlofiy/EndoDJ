'use strict';
/**
 * Spotify login for the desktop app: opens Spotify's authorize page in the system browser and receives the
 * redirect on a short-lived HTTP server bound to 127.0.0.1 (Spotify allows http only on loopback IPs, never
 * "localhost"). The server answers one /callback with the request's `state`, then closes; it also closes on
 * timeout. Only the query string goes back to the page, which checks `state` again and swaps the code for tokens
 * (PKCE: the verifier never leaves the page).
 */
const http = require('node:http');

const PORT = 43821; // keep in sync with DESKTOP_REDIRECT in src/library/spotify.ts
const DONE_PAGE =
  '<!doctype html><meta charset="utf-8"><title>EndoDJ</title><body style="font:16px system-ui;padding:40px">' +
  '<h1>EndoDJ is connected</h1><p>You can close this tab and go back to EndoDJ.</p></body>';

let active = null; // { cancel() } of the login in progress

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server.address().port);
    });
  });
}

/**
 * @param {string} url Spotify authorize URL built by the page (its redirect_uri is replaced with the one used here)
 * @param {{ openExternal: (url: string) => Promise<void> | void, port?: number, timeoutMs?: number }} opts
 * @returns {Promise<{ query: string, redirectUri: string }>}
 */
async function authorize(url, { openExternal, port = PORT, timeoutMs = 5 * 60 * 1000 }) {
  const u = new URL(String(url));
  if (u.protocol !== 'https:' || u.host !== 'accounts.spotify.com' || u.pathname !== '/authorize') throw new Error('Not a Spotify authorize URL');
  const state = u.searchParams.get('state');
  if (!state) throw new Error('The authorize URL has no state');
  if (active) active.cancel();

  const server = http.createServer();
  let actual;
  try {
    actual = await listen(server, port);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    actual = await listen(server, 0); // PKCE accepts any port on a registered loopback path
  }
  const redirectUri = `http://127.0.0.1:${actual}/callback`;
  u.searchParams.set('redirect_uri', redirectUri);

  return new Promise((resolve, reject) => {
    const finish = (err, value) => {
      clearTimeout(timer);
      server.close();
      if (active === login) active = null;
      if (err) reject(err);
      else resolve(value);
    };
    const login = { cancel: () => finish(new Error('Login cancelled: another login started.')) };
    active = login;
    const timer = setTimeout(() => finish(new Error('Spotify login timed out. Press Connect to try again.')), timeoutMs);
    server.on('request', (req, res) => {
      const r = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method !== 'GET' || r.pathname !== '/callback' || r.searchParams.get('state') !== state) {
        res.writeHead(404, { 'Content-Type': 'text/plain', Connection: 'close' }).end('Not found'); // e.g. favicon, or a stray request
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' }).end(DONE_PAGE);
      finish(null, { query: r.search, redirectUri });
    });
    Promise.resolve(openExternal(u.toString())).catch((e) => finish(e));
  });
}

module.exports = { authorize, PORT };
