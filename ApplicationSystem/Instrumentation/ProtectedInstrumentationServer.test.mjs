// Nodevision/ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.test.mjs
// These tests verify the experimental origin serves only fixed assets and rejects foreign browser requests.

import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:http';
import { startProtectedInstrumentationServer } from './ProtectedInstrumentationServer.mjs';

function requestWithHost(url, host) {
  return new Promise((resolve, reject) => { const request = get(url, { headers: { host } }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }); request.on('error', reject); });
}
function navigate(url) {
  return new Promise((resolve, reject) => { const request = get(url, { headers: { 'sec-fetch-mode': 'navigate' } }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }); request.on('error', reject); });
}
function requestWithHeaders(url, headers) {
  return new Promise((resolve, reject) => { const request = get(url, { headers }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }); request.on('error', reject); });
}

test('protected loopback server denies foreign origins, unexpected routes, host aliases and mutations', async () => {
  const server = await startProtectedInstrumentationServer();
  try {
    assert.equal((await fetch(server.url)).status, 403);
    const host = new URL(server.url).host;
    assert.equal(await requestWithHost(server.launchUrl, host), 303);
    assert.equal(await requestWithHost(server.launchUrl, host), 410);
    const response = await fetch(server.url);
    assert.equal(response.status, 200); assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(response.headers.get('permissions-policy'), /microphone=\(\)/); assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin'); assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal((await fetch(server.url, { headers: { origin: 'http://attacker.example' } })).status, 403);
    assert.equal((await fetch(server.url, { headers: { 'sec-fetch-site': 'same-site' } })).status, 403);
    assert.equal(await requestWithHost(server.url, 'attacker.invalid'), 403);
    assert.equal((await fetch(server.url, { method: 'POST' })).status, 404);
    assert.equal((await fetch(new URL('api/samples', server.url))).status, 404);
    assert.equal((await fetch(new URL('generated-probe.js', server.url))).status, 404);
    assert.equal((await fetch(new URL('app.js', server.url))).status, 200);
    assert.equal(await navigate(server.url), 200); assert.equal(await navigate(server.url), 410);
  } finally { await server.close(); }
  await assert.rejects(fetch(server.url));
});

test('unused launch credentials expire after thirty seconds', async () => {
  let now = 1000; const server = await startProtectedInstrumentationServer({ clock: () => now });
  try { now += 30000; assert.equal(await requestWithHost(server.launchUrl, new URL(server.launchUrl).host), 410); assert.equal((await fetch(server.url)).status, 403); }
  finally { await server.close(); }
});

test('private file bootstrap allows only the one-time cross-site document chain', async () => {
  const server = await startProtectedInstrumentationServer({ privateBootstrap: true });
  const navigation = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
  try {
    assert.equal(await requestWithHeaders(server.url, navigation), 403);
    assert.equal(await requestWithHeaders(server.launchUrl, { ...navigation, origin: 'http://attacker.invalid' }), 403);
    assert.equal(await requestWithHeaders(server.launchUrl, { ...navigation, 'sec-fetch-dest': 'iframe' }), 403);
    assert.equal(await requestWithHeaders(server.launchUrl, navigation), 303);
    assert.equal(await requestWithHeaders(new URL('app.js', server.url), navigation), 403);
    assert.equal(await requestWithHeaders(server.url, navigation), 200);
    assert.equal(await requestWithHeaders(server.url, navigation), 403);
    assert.equal(await requestWithHeaders(server.launchUrl, navigation), 403);
    assert.equal(await requestWithHeaders(new URL('recordings', server.url), navigation), 403);
  } finally { await server.close(); }
  const ordinary = await startProtectedInstrumentationServer();
  try { assert.equal(await requestWithHeaders(ordinary.launchUrl, navigation), 403); }
  finally { await ordinary.close(); }
});
