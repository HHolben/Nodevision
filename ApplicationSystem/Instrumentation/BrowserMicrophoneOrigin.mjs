// Nodevision/ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.mjs
// This module hosts a fixed, single-use browser microphone authority on a separate loopback origin.

import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const files = new Map([
  ['index.html', ['text/html; charset=utf-8', new URL('./browser-microphone/index.html', import.meta.url)]],
  ['app.css', ['text/css; charset=utf-8', new URL('./browser-microphone/app.css', import.meta.url)]],
  ['MicrophonePcmWorklet.js', ['text/javascript; charset=utf-8', new URL('../public/DeviceManagement/MicrophonePcmWorklet.js', import.meta.url)]]
]);
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src CONNECT; img-src 'none'; media-src 'none'; worker-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";

export async function startBrowserMicrophoneOrigin({ clock = Date.now, launchLifetimeMs = 30000, companion, frameAncestor } = {}) {
  if (typeof clock !== 'function' || !Number.isSafeInteger(launchLifetimeMs) || launchLifetimeMs < 1 || launchLifetimeMs > 300000) throw TypeError('Invalid microphone origin lifetime.');
  if (companion !== undefined && typeof companion !== 'function') throw TypeError('Invalid microphone companion.');
  if (frameAncestor !== undefined && (typeof frameAncestor !== 'string' || !/^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(frameAncestor))) throw TypeError('Invalid trusted shell origin.');
  const assets = new Map();
  for (const [name, [type, url]] of files) assets.set(name, { type, body: await readFile(url) });
  if (companion) { const page = assets.get('index.html'); page.body = Buffer.from(page.body.toString('utf8').replace('</head>', '<meta name="nodevision-browser-handoff" content="enabled"></head>')); }
  if (frameAncestor) { const page = assets.get('index.html'); page.body = Buffer.from(page.body.toString('utf8').replace('</head>', `<meta name="nodevision-browser-embedded" content="${frameAncestor}"></head>`)); }
  const { build } = await import('esbuild');
  const bundled = await build({ entryPoints: [fileURLToPath(new URL('./browser-microphone/app.mjs', import.meta.url))], bundle: true,
    write: false, platform: 'browser', format: 'esm', target: 'chrome110', sourcemap: false, logLevel: 'silent' });
  assets.set('app.js', { type: 'text/javascript; charset=utf-8', body: bundled.outputFiles[0].contents });
  // A fresh hostname prevents a persisted browser permission from being inherited
  // if the OS later reuses this port for an ordinary workspace server.
  const hostname = `nodevision-microphone-${randomBytes(16).toString('hex')}.localhost`;
  const launch = `/launch/${randomBytes(32).toString('hex')}`;
  const base = `/session/${randomBytes(32).toString('hex')}/`;
  const deadline = clock() + launchLifetimeMs;
  let launched = false, opened = false;
  const server = http.createServer((req, res) => {
    const policy = csp.replace('CONNECT', companion ? "'self'" : "'none'").replace("frame-ancestors 'none'", frameAncestor ? `frame-ancestors ${frameAncestor}` : "frame-ancestors 'none'");
    const headers = { 'Content-Security-Policy': policy, 'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Origin-Agent-Cluster': '?1', ...(!frameAncestor ? { 'X-Frame-Options': 'DENY' } : {}),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), display-capture=()' };
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    const address = server.address(), host = `${hostname}:${address.port}`;
    const site = req.headers['sec-fetch-site'], mode = req.headers['sec-fetch-mode'], dest = req.headers['sec-fetch-dest'];
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) return res.writeHead(403).end();
    const navigation = req.method === 'GET' && (!mode || mode === 'navigate') && (!dest || dest === (frameAncestor ? 'iframe' : 'document'));
    if (req.url === launch) {
      if (!navigation) return res.writeHead(403).end();
      if (launched || clock() >= deadline) return res.writeHead(410).end();
      launched = true; res.setHeader('Location', base); return res.writeHead(303).end();
    }
    if (!launched) return res.writeHead(403).end();
    if (req.url === base) {
      if (!navigation) return res.writeHead(403).end();
      if (opened) return res.writeHead(410).end();
      opened = true;
    } else if (site && site !== 'same-origin') return res.writeHead(403).end();
    if (companion && req.url === `${base}api`) {
      if (!opened || req.method !== 'POST' || req.headers.origin !== `http://${host}` || site !== 'same-origin' || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return res.writeHead(403).end();
      let size = 0, body = ''; req.setEncoding('utf8');
      req.on('data', chunk => { size += Buffer.byteLength(chunk); if (size > 1024 * 1024) req.destroy(); else body += chunk; });
      req.on('end', async () => {
        try { const result = await companion(JSON.parse(body)); if (!res.destroyed) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result ?? { ok: true })); }
        catch { if (!res.destroyed) res.writeHead(409, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Microphone request is unavailable.' })); }
      });
      return;
    }
    const name = req.url === base ? 'index.html' : req.url?.startsWith(base) ? req.url.slice(base.length) : '';
    const asset = assets.get(name);
    if (!['GET', 'HEAD'].includes(req.method) || !asset || name === 'index.html' && req.url !== base) return res.writeHead(404).end();
    res.setHeader('Content-Type', asset.type); res.setHeader('Content-Length', asset.body.byteLength);
    return res.writeHead(200).end(req.method === 'HEAD' ? undefined : asset.body);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return Object.freeze({ launchUrl: `http://${hostname}:${server.address().port}${launch}`,
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } });
}
