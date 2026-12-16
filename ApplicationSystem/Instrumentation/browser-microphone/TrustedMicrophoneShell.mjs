// Fixed top-level shell for a sandboxed workspace and a separate microphone origin.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function startTrustedMicrophoneShell({ now = Date.now, lifetimeMs = 30000 } = {}) {
  if (typeof now !== 'function' || !Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000 || lifetimeMs > 300000) throw TypeError('Invalid shell lifetime.');
  const script = await readFile(new URL('./trusted-shell/shell.js', import.meta.url));
  const css = await readFile(new URL('./trusted-shell/shell.css', import.meta.url));
  const tickets = new Map(), reloadSessions = new Map(); let closed = false;
  const server = http.createServer((req, res) => {
    const port = server.address()?.port, host = req.headers.host;
    if (!port || ![`localhost:${port}`, `127.0.0.1:${port}`].includes(host)) return res.writeHead(403).end();
    const shellOrigin = `http://${host}`;
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (req.url === '/shell.js' || req.url === '/shell.css') {
      const body = req.url === '/shell.js' ? script : css;
      res.setHeader('Content-Type', req.url === '/shell.js' ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8');
      return res.end(body);
    }
    let item = reloadSessions.get(req.url);
    if (!item) {
      item = tickets.get(req.url); tickets.delete(req.url);
      if (item && item.expires > now() && item.shellOrigin === shellOrigin && (!req.headers['sec-fetch-dest'] || req.headers['sec-fetch-dest'] === 'document')) {
        for (const [key, value] of reloadSessions) if (value.expires <= now()) reloadSessions.delete(key);
        if (reloadSessions.size >= 128) return res.writeHead(503).end();
        const reloadPath = `/workspace/${randomBytes(32).toString('hex')}`;
        item = { ...item, reloadPath, expires: now() + 12 * 60 * 60 * 1000 };
        reloadSessions.set(reloadPath, item);
      }
    }
    if (!item || item.expires <= now() || item.shellOrigin !== shellOrigin) return res.writeHead(404).end();
    if (req.headers['sec-fetch-dest'] && req.headers['sec-fetch-dest'] !== 'document') return res.writeHead(403).end();
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'self'; frame-src ${item.workspaceOrigin} http://*.localhost:*; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`);
    res.setHeader('Permissions-Policy', 'microphone=*, camera=(), display-capture=(), geolocation=(), fullscreen=()');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // Both origins are constructed from validated loopback hosts and numeric ports.
    return res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nodevision</title><link rel="stylesheet" href="/shell.css"></head><body data-workspace-origin="${item.workspaceOrigin}" data-shell-origin="${shellOrigin}" data-reload-path="${item.reloadPath}"><iframe id="workspace" title="Nodevision workspace" sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" allow="microphone 'none'"></iframe><div id="recording-bar" hidden><span id="recording-bar-status" role="status">Microphone authorized. Set the WAV options, then choose Review recording.</span><button id="review-recording" type="button">Review recording</button></div><section id="microphone" hidden aria-label="Microphone recording"><button id="edit-settings" type="button" hidden>Edit recording settings</button><iframe id="recorder" title="Microphone recording" allow="microphone"></iframe></section><section id="activation-guard" hidden aria-label="Prepare microphone panel"><div><p id="activation-status">Preparing the microphone panel…</p><button id="continue-microphone" type="button" disabled>Continue to microphone</button></div></section><script src="/shell.js"></script></body></html>`);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  server.unref();
  return Object.freeze({
    get port() { return server.address()?.port; },
    launch(workspaceOrigin) {
      if (closed) throw Error('Microphone shell unavailable.');
      const url = new URL(workspaceOrigin);
      if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) || !url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('A local workspace origin is required.');
      const shellOrigin = `http://${url.hostname}:${server.address().port}`;
      for (const [key, item] of tickets) if (item.expires <= now()) tickets.delete(key);
      if (tickets.size >= 128) throw Error('Too many pending shell launches.');
      const path = `/launch/${randomBytes(32).toString('hex')}`;
      tickets.set(path, { workspaceOrigin: url.origin, shellOrigin, expires: now() + lifetimeMs });
      return `${shellOrigin}${path}`;
    },
    async close() { if (closed) return; closed = true; tickets.clear(); reloadSessions.clear(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  });
}
