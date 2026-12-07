// Nodevision/ApplicationSystem/Instrumentation/FakeUsbTmcBroker.test.mjs
// Test the opt-in simulation bridge with real local sockets and no physical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { get, request } from 'node:http';
import { startProtectedInstrumentationServer } from './ProtectedInstrumentationServer.mjs';

async function launch(options) {
  const server = await startProtectedInstrumentationServer(options);
  await new Promise((resolve, reject) => get(server.launchUrl, response => { response.resume(); response.on('end', resolve); }).on('error', reject));
  return server;
}

test('opt-in bridge enforces same-origin, one fake session and a bounded query set', async () => {
  const server = await launch({ fakeUsbTmcOsWorker: true });
  try {
    const root = new URL('fake-usbtmc/', server.url), headers = { 'sec-fetch-site': 'same-origin', origin: new URL(server.url).origin, 'content-type': 'application/json' };
    const open = settings => fetch(new URL('open', root), { method: 'POST', headers, body: JSON.stringify(settings) });
    const settings = { channel: 'CH1', sampleRate: 10000, frames: 1000 };
    assert.equal((await fetch(new URL('open', root), { method: 'POST', headers: { ...headers, origin: 'http://attacker.invalid' }, body: JSON.stringify(settings) })).status, 403);
    assert.equal((await open({ ...settings, frames: 999999 })).status, 400);
    const created = await open(settings); assert.equal(created.status, 200); const { token } = await created.json(); assert.match(token, /^[a-f0-9]{48}$/);
    assert.equal((await open(settings)).status, 400);
    const query = command => fetch(new URL(`${token}/query`, root), { method: 'POST', headers, body: JSON.stringify({ command }) });
    const identity = await query('*IDN?'); assert.equal(identity.status, 200); assert.match(await identity.text(), /FAKE-SIMULATION/);
    assert.equal((await query('ACQUIRE:STATE 1')).status, 400);
    assert.equal((await query('*IDN?')).status, 404);
    assert.equal((await fetch(new URL(token, root), { method: 'DELETE', headers })).status, 204);
    const again = await open(settings); assert.equal(again.status, 200); const second = (await again.json()).token;
    assert.equal((await fetch(new URL(second, root), { method: 'DELETE', headers })).status, 204);
  } finally { await server.close(); }
});

test('simulation bridge is unavailable by default', async () => {
  const server = await launch({});
  try { assert.equal((await fetch(new URL('fake-usbtmc/open', server.url))).status, 404); }
  finally { await server.close(); }
});

test('server shutdown closes an abandoned worker and releases the fake endpoint', async () => {
  async function open(server) {
    const url = new URL('fake-usbtmc/open', server.url), response = await fetch(url, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: url.origin, 'content-type': 'application/json' }, body: JSON.stringify({ channel: 'CH1', sampleRate: 10000, frames: 1000 }) });
    assert.equal(response.status, 200);
  }
  const first = await launch({ fakeUsbTmcOsWorker: true });
  try { await open(first); } finally { await first.close(); }
  const second = await launch({ fakeUsbTmcOsWorker: true });
  try { await open(second); } finally { await second.close(); }
});

test('server shutdown cancels an incomplete simulated open request', async () => {
  const server = await launch({ fakeUsbTmcOsWorker: true }), url = new URL('fake-usbtmc/open', server.url);
  const client = request(url, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: url.origin, 'content-type': 'application/json' } });
  client.on('error', () => {}); client.write('{"channel":');
  await new Promise(resolve => setTimeout(resolve, 20));
  await server.close(); client.destroy();
});

test('an incomplete simulated open expires and does not hold the fake endpoint', async () => {
  const server = await launch({ fakeUsbTmcOsWorker: true }), url = new URL('fake-usbtmc/open', server.url);
  try {
    const client = request(url, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: url.origin, 'content-type': 'application/json' } });
    const closed = new Promise(resolve => { client.on('error', resolve); client.on('response', response => { response.resume(); resolve(); }); });
    client.write('{"channel":'); await closed;
    const response = await fetch(url, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', origin: url.origin, 'content-type': 'application/json' }, body: JSON.stringify({ channel: 'CH1', sampleRate: 10000, frames: 1000 }) });
    assert.equal(response.status, 200);
  } finally { await server.close(); }
});

test('aborting a stalled socket query closes the worker and allows reuse', async () => {
  const server = await launch({ fakeUsbTmcOsWorker: true });
  try {
    const root = new URL('fake-usbtmc/', server.url), headers = { 'sec-fetch-site': 'same-origin', origin: root.origin, 'content-type': 'application/json' };
    const create = stallFirstQuery => fetch(new URL('open', root), { method: 'POST', headers, body: JSON.stringify({ channel: 'CH1', sampleRate: 10000, frames: 1000, stallFirstQuery }) });
    const initial = await create(true); assert.equal(initial.status, 200); const { token } = await initial.json();
    const abort = new AbortController(), query = fetch(new URL(`${token}/query`, root), { method: 'POST', headers, body: JSON.stringify({ command: '*IDN?' }), signal: abort.signal });
    query.catch(() => {}); let stalled = false;
    for (let i = 0; i < 100 && !stalled; i++) { const state = await fetch(new URL(`${token}/state`, root), { method: 'POST', headers }); stalled = state.ok && (await state.json()).stalled; if (!stalled) await new Promise(resolve => setTimeout(resolve, 10)); }
    assert.equal(stalled, true); abort.abort(); await assert.rejects(query, { name: 'AbortError' });
    assert.equal((await fetch(new URL(token, root), { method: 'DELETE', headers })).status, 204);
    assert.equal((await create(false)).status, 200);
  } finally { await server.close(); }
});
