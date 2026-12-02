// Nodevision/ApplicationSystem/server/routes/htmlRemoteImage.mjs
// Fetch public web images without forwarding credentials or allowing private-network redirects.

import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export function publicImageAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0) || (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (family !== 6) return false;
  const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1).toLowerCase();
  const parts = normalized.split(':'), first = Number.parseInt(parts[0], 16), second = parts[1] ? Number.parseInt(parts[1], 16) : 0;
  return first >= 0x2000 && first < 0x3fff && first !== 0x2002 &&
    !(first === 0x2001 && (second < 0x200 || second === 0xdb8));
}

export function publicImageUrl(value) {
  try {
    const url = new URL(value), hostname = url.hostname.toLowerCase();
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash ||
        !hostname.includes('.') || net.isIP(hostname.replace(/^\[|\]$/g, '')) ||
        /(?:^|\.)(?:localhost|local|internal)$/.test(hostname) ||
        (url.port && !((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')))) return null;
    return url;
  } catch { return null; }
}

export async function readPublicImage(value, { lookup = dns.lookup, request = null, maxBytes = 8 * 1024 * 1024, redirects = 3,
  forbiddenHosts = [], blockedAddresses = [], signal = null, deadline = Date.now() + 15000 } = {}) {
  const url = publicImageUrl(value);
  if (!url || forbiddenHosts.includes(url.hostname.toLowerCase())) throw new Error('External image URL is not permitted.');
  if (signal?.aborted) throw new Error('External image request was cancelled.');
  if (deadline <= Date.now()) throw new Error('External image timed out.');
  let dnsTimer;
  let abortDns;
  let addresses;
  try {
    addresses = await Promise.race([lookup(url.hostname, { all: true, verbatim: true }),
      new Promise((_resolve, reject) => {
        dnsTimer = setTimeout(() => reject(new Error('External image DNS timed out.')), Math.min(10000, deadline - Date.now()));
        abortDns = () => reject(new Error('External image request was cancelled.'));
        signal?.addEventListener('abort', abortDns, { once: true });
      })]);
  } finally { clearTimeout(dnsTimer); signal?.removeEventListener('abort', abortDns); }
  if (signal?.aborted) throw new Error('External image request was cancelled.');
  if (!addresses.length || addresses.some(entry => !publicImageAddress(entry.address) || blockedAddresses.includes(entry.address))) throw new Error('External image address is not public.');
  const chosen = addresses[0];
  const connect = request || (url.protocol === 'https:' ? https.request : http.request);
  return new Promise((resolve, reject) => {
    let settled = false, timer, req;
    const abort = () => req?.destroy(new Error('External image request was cancelled.'));
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    const fail = error => { if (!settled) { settled = true; cleanup(); reject(error); } };
    req = connect(url, { method: 'GET', headers: { Accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml', 'Accept-Encoding': 'identity' },
      lookup(_hostname, options, callback) {
        if (options?.all) callback(null, [{ address: chosen.address, family: chosen.family }]);
        else callback(null, chosen.address, chosen.family);
      } }, response => {
      const status = response.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        response.destroy();
        if (!redirects || !response.headers.location) return fail(new Error('External image redirect is not permitted.'));
        let target;
        try { const next = new URL(response.headers.location, url); next.hash = ''; target = next.href; } catch { return fail(new Error('Invalid external image redirect.')); }
        readPublicImage(target, { lookup, request, maxBytes, redirects: redirects - 1, forbiddenHosts, blockedAddresses, signal, deadline }).then(value => { if (!settled) { settled = true; cleanup(); resolve(value); } }, fail);
        return;
      }
      const mime = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (status !== 200 || !['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'].includes(mime) ||
          Number(response.headers['content-length'] || 0) > maxBytes || (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')) {
        response.destroy(); return fail(new Error('External response is not a supported image.'));
      }
      const chunks = []; let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { response.destroy(); fail(new Error('External image is too large.')); }
        else chunks.push(chunk);
      });
      response.on('end', () => { if (!settled) { settled = true; cleanup(); resolve({ bytes: Buffer.concat(chunks), mime }); } });
      response.on('aborted', () => fail(new Error('External image response was interrupted.')));
      response.on('error', fail);
    });
    timer = setTimeout(() => req.destroy(new Error('External image timed out.')), Math.max(0, deadline - Date.now()));
    signal?.addEventListener('abort', abort, { once: true });
    req.setTimeout(10000, () => req.destroy(new Error('External image timed out.')));
    req.on('error', fail); req.end();
  });
}
