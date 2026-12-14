// Nodevision/ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.test.mjs
// These tests exercise the fixed origin's launch and resource restrictions without opening audio.

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startBrowserMicrophoneOrigin } from './BrowserMicrophoneOrigin.mjs';

function request(url, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url), host = target.host;
    target.hostname = '127.0.0.1';
    const req = http.request(target, { method, headers: { host, ...headers } }, res => {
      const chunks = []; res.on('data', value => chunks.push(value));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.end();
  });
}
const navigation = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-site': 'cross-site' };

test('only a one-use top-level launch serves fixed assets with restricted microphone policy', async () => {
  const server = await startBrowserMicrophoneOrigin();
  try {
    const launch = new URL(server.launchUrl);
    assert.equal((await request(launch, { headers: { ...navigation, 'sec-fetch-dest': 'iframe' } })).status, 403);
    assert.equal((await request(launch, { headers: { ...navigation, origin: 'http://attacker.invalid' } })).status, 403);
    assert.equal((await request(launch, { headers: { ...navigation, host: 'attacker.invalid' } })).status, 403);
    const response = await request(launch, { headers: navigation });
    assert.equal(response.status, 303); assert.match(response.headers.location, /^\/session\/[a-f0-9]{64}\/$/);
    assert.equal((await request(launch, { headers: navigation })).status, 410);
    const base = new URL(response.headers.location, launch);
    assert.equal((await request(base, { headers: { ...navigation, 'sec-fetch-dest': 'iframe' } })).status, 403);
    const page = await request(base, { headers: navigation });
    assert.equal(page.status, 200); assert.match(page.body, /recording in the WAV editor is not available yet/i);
    assert.match(page.headers['permissions-policy'], /microphone=\(self\)/);
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(page.headers['cross-origin-opener-policy'], 'same-origin');
    assert.equal(page.headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(page.headers['x-frame-options'], 'DENY');
    assert.equal(page.headers['access-control-allow-origin'], undefined);
    assert.equal((await request(base, { headers: navigation })).status, 410);
    const script = new URL('app.js', base);
    assert.equal((await request(script, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
    assert.equal((await request(script, { headers: { 'sec-fetch-site': 'same-origin' } })).status, 200);
    assert.equal((await request(new URL('authored.mjs', base), { headers: { 'sec-fetch-site': 'same-origin' } })).status, 404);
    assert.equal((await request(script, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' } })).status, 404);
  } finally { await server.close(); }
});

test('launch capabilities expire without becoming usable', async () => {
  let now = 10; const server = await startBrowserMicrophoneOrigin({ clock: () => now, launchLifetimeMs: 20 });
  try { now = 30; assert.equal((await request(server.launchUrl, { headers: navigation })).status, 410); }
  finally { await server.close(); }
});
