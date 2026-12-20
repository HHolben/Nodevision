import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startUsbIdentificationOrigin } from './UsbIdentificationOrigin.mjs';

function request(url, { path = url.pathname, method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => { const req = http.request({ hostname: '127.0.0.1', port: url.port, path, method, headers: { Host: url.host, ...headers } }, res => { let data = ''; res.setEncoding('utf8'); res.on('data', chunk => { data += chunk; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, data })); }); req.on('error', reject); req.end(body); });
}
test('isolated origin rejects cross-origin approval, framing, hostile hosts, and replay', async () => {
  let approved = 0;
  const origin = await startUsbIdentificationOrigin({ companion: async body => { if (body.action === 'approve') approved++; return { ok: true }; } });
  try {
    const url = new URL(origin.launchUrl), launch = url.pathname;
    assert.equal((await request(url, { headers: { Host: 'localhost:3000' } })).status, 403);
    assert.equal((await request(url, { headers: { Origin: 'http://localhost:3000' } })).status, 403);
    assert.equal((await request(url, { headers: { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' } })).status, 403);
    assert.equal((await request(url, { headers: { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' } })).status, 403);
    const launched = await request(url, { headers: { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' } }); assert.equal(launched.status, 303);
    assert.equal((await request(url, { path: launch })).status, 410);
    const base = launched.headers.location, opened = await request(url, { path: base, headers: { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' } });
    assert.equal(opened.status, 200); assert.equal(opened.headers['x-frame-options'], 'DENY'); assert.match(opened.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal((await request(url, { path: base })).status, 410);
    const api = `${base}api`, body = JSON.stringify({ action: 'approve' });
    for (const headers of [
      { Origin: 'http://localhost:3000', 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
      { Origin: `http://${url.host}`, 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
      { Origin: `http://${url.host}`, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'text/plain' },
      { 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }
    ]) assert.equal((await request(url, { path: api, method: 'POST', headers, body })).status, 403);
    assert.equal(approved, 0);
    assert.equal((await request(url, { path: api, method: 'POST', headers: { Origin: `http://${url.host}`, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body })).status, 200);
    assert.equal(approved, 1);
  } finally { await origin.close(); }
});
