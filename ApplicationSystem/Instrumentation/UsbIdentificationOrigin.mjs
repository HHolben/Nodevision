// A fresh, single-use browser origin for a user-authorized identification only.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function startUsbIdentificationOrigin({ companion, lifetimeMs = 120000, purpose = 'identification' } = {}) {
  if (typeof companion !== 'function') throw TypeError('Identification companion is required.');
  if (!['identification', 'waveform', 'afg-inspection', 'afg-simulation', 'afg-output', 'arduino-flash', 'arduino-serial'].includes(purpose)) throw TypeError('Unsupported instrument review purpose.');
  const assets = new Map();
  for (const [name, type] of [['index.html', 'text/html; charset=utf-8'], ['app.js', 'text/javascript; charset=utf-8'], ['style.css', 'text/css; charset=utf-8']]) assets.set(name, { type, body: await readFile(new URL(`./usb-${purpose}/${name}`, import.meta.url)) });
  const hostName = `nodevision-instrument-${randomBytes(16).toString('hex')}.localhost`, launch = `/launch/${randomBytes(32).toString('hex')}`, base = `/session/${randomBytes(32).toString('hex')}/`, deadline = Date.now() + lifetimeMs;
  let launched = false, opened = false;
  const server = http.createServer((req, res) => {
    const host = `${hostName}:${server.address().port}`, origin = `http://${host}`, site = req.headers['sec-fetch-site'], mode = req.headers['sec-fetch-mode'], dest = req.headers['sec-fetch-dest'];
    for (const [name, value] of Object.entries({ 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'", 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', 'Origin-Agent-Cluster': '?1', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'microphone=(), camera=(), geolocation=(), display-capture=()' })) res.setHeader(name, value);
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return res.writeHead(403).end();
    const navigation = req.method === 'GET' && (!mode || mode === 'navigate') && (!dest || dest === 'document');
    if (req.url === launch) {
      if (!navigation) return res.writeHead(403).end();
      if (launched || Date.now() >= deadline) return res.writeHead(410).end();
      launched = true; res.setHeader('Location', base); return res.writeHead(303).end();
    }
    if (!launched) return res.writeHead(403).end();
    if (req.url === base) { if (!navigation) return res.writeHead(403).end(); if (opened) return res.writeHead(410).end(); opened = true; }
    else if (site && site !== 'same-origin') return res.writeHead(403).end();
    if (req.url === `${base}api`) {
      if (!opened || req.method !== 'POST' || req.headers.origin !== origin || site !== 'same-origin' || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return res.writeHead(403).end();
      let size = 0, body = ''; req.setEncoding('utf8');
      req.on('data', chunk => { size += Buffer.byteLength(chunk); if (size > (purpose === 'arduino-serial' ? 4096 : 1024)) req.destroy(); else body += chunk; });
      req.on('end', async () => { try { const request = JSON.parse(body); const result = await companion(request); if (!res.destroyed) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result)); } catch (error) { if (!res.destroyed) {if(purpose==='arduino-serial')res.writeHead(409,{'Content-Type':'application/json'}).end(JSON.stringify({error:error?.publicSerialMessage || 'The serial operation failed. Retry or return to Nodevision.',code:error?.publicSerialMessage ? error.code : 'SERIAL_ERROR'}));else res.writeHead(409).end();} } }); return;
    }
    const name = req.url === base ? 'index.html' : req.url?.startsWith(base) ? req.url.slice(base.length) : '', asset = assets.get(name);
    if (!['GET', 'HEAD'].includes(req.method) || !asset || name === 'index.html' && req.url !== base) return res.writeHead(404).end();
    res.setHeader('Content-Type', asset.type); res.setHeader('Content-Length', asset.body.byteLength); return res.writeHead(200).end(req.method === 'HEAD' ? undefined : asset.body);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let closed = false;
  return Object.freeze({ launchUrl: `http://${hostName}:${server.address().port}${launch}`, async close() { if (closed) return; closed = true; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } });
}
