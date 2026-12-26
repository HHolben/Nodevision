import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsbIdentificationSessions, parseInstrumentIdentification } from './UsbIdentificationSessions.mjs';

const a = 'a'.repeat(48), b = 'b'.repeat(48), encoder = new TextEncoder();
const item = (deviceNumber, model = 'DPO2004B') => ({ driver: 'usbtmc', vendor: '0699', product: '039b', manufacturer: 'Tektronix', model, deviceNumber });
function fixture({ reply = ':TEKTRONIX,DPO2004B,C123456,CF:91.1CT FV:v1.16\n', open, timeoutMs = 100, endpoints = new Map([[a, item(1)], [b, item(2, 'Other')]]) } = {}) {
  let companion, opens = 0, writes = [], closes = 0, allow;
  const discovery = { async resolve(id) { if (!endpoints.has(id)) throw Error('endpoint disappeared'); return endpoints.get(id); } };
  const sessions = createUsbIdentificationSessions({ discovery, timeoutMs,
    startOrigin: async args => { companion = args.companion; return { launchUrl: 'synthetic', close: async () => {} }; },
    makeOpener: ({ authorize, deploymentAccepted }) => async (...args) => { opens++; allow = () => authorize() && deploymentAccepted(); if (!allow()) throw Error('denied'); if (open) return open(...args);
      return { async write(bytes) { assert.equal(allow(), true); writes.push(new TextDecoder().decode(bytes)); }, async read() { return encoder.encode(reply); }, async close() { closes++; } }; } });
  return { sessions, discovery, endpoints, get companion() { return companion; }, get opens() { return opens; }, get writes() { return writes; }, get closes() { return closes; }, get allow() { return allow; } };
}
async function create(f, id = a) { return f.sessions.create('owner', `usbtmc-${id}`, `usbtmc-discovery:${id}`); }

test('DPO2004B and other responses preserve actual information and do not assume compatibility', () => {
  const read = value => parseInstrumentIdentification(encoder.encode(value));
  const tek = read(':TEKTRONIX,DPO2004B,C123456,CF:91.1CT FV:v1.16\n');
  assert.equal(tek.manufacturer, 'TEKTRONIX'); assert.equal(tek.model, 'DPO2004B'); assert.equal(tek.serialNumber, 'C123456'); assert.equal(tek.firmware, 'CF:91.1CT FV:v1.16'); assert.match(tek.adapterCompatibility, /matches/);
  assert.match(read('TEKTRONIX,DPO2024,C123,CF:2\r\n').adapterCompatibility, /No compatible/);
  assert.match(read('TEKTRONIX,AFG3102,C123,SCPI:99.0 FV:2.0\n').adapterCompatibility, /AFG3102 identified/);
  for (const model of ['AFG3102B', 'AFG3102C', 'AFG3101']) assert.match(read(`TEKTRONIX,${model},C123,FV:2.0\n`).adapterCompatibility, /No compatible/);
  assert.equal(read('RIGOL,DS1054Z,123,1.0\n').manufacturer, 'RIGOL');
  for (const value of ['', 'TEKTRONIX,DPO2004B,serial\n', 'TEKTRONIX,DPO2004B,,firmware\n', 'TEKTRONIX,DPO2004B,serial,firmware,extra\n', 'hello\x00\n']) assert.throws(() => read(value), /Malformed/);
});

test('only isolated approval performs exactly one fixed query, identity is session-owned', async () => {
  const f = fixture(); try {
    const session = await create(f, b); assert.equal(f.opens, 0); assert.equal(f.sessions.status(session.id, 'owner').state, 'awaiting-approval');
    assert.throws(() => f.sessions.status(session.id, 'intruder'));
    assert.equal((await f.companion({ action: 'describe' })).name, 'Tektronix Other'); assert.equal(f.opens, 0);
    assert.deepEqual(await f.companion({ action: 'approve' }), { ok: true });
    assert.equal(f.opens, 1); assert.deepEqual(f.writes, ['*IDN?\n']); assert.equal(f.closes, 1);
    const state = f.sessions.status(session.id, 'owner'); assert.equal(state.state, 'completed'); assert.equal(state.result.model, 'DPO2004B');
    const binding = await f.sessions.binding(session.id, 'owner', `usbtmc-${b}`, `usbtmc-discovery:${b}`);
    assert.equal(binding.endpoint, f.endpoints.get(b)); assert.equal(binding.identity.model, 'DPO2004B');
    await assert.rejects(f.sessions.binding(session.id, 'owner', `usbtmc-${a}`, `usbtmc-discovery:${a}`), /stale|match/);
    await assert.rejects(f.sessions.binding(session.id, 'intruder', `usbtmc-${b}`, `usbtmc-discovery:${b}`));
    await assert.rejects(f.companion({ action: 'approve' })); await f.companion({ action: 'cancel' }); f.sessions.cancel(session.id, 'owner'); assert.equal(f.sessions.status(session.id, 'owner').result.model, 'DPO2004B');
  } finally { await f.sessions.dispose(); }
});

test('protected AFG inspection queries both channels only after approval and refuses another model', async () => {
  let companion, last, opens = 0, closes = 0, model = 'AFG3102'; const writes = [];
  const endpoint = item(1, 'AFG3102');
  const replies = { 'STAT?':'0', 'FUNC?':'SIN', 'FREQ?':'1000', 'VOLT?':'1', 'UNIT?':'VPP', 'OFFS?':'0', 'IMP?':'50' };
  const sessions = createUsbIdentificationSessions({ operation:'afg-inspection', discovery:{ resolve:async () => endpoint }, startOrigin:async ({ companion:callback, purpose }) => { assert.equal(purpose, 'afg-inspection'); companion = callback; return { launchUrl:'synthetic', close:async () => {} }; }, makeOpener:() => async () => {
    opens++; return { async write(bytes) { last = new TextDecoder().decode(bytes).trim(); writes.push(last); }, async read() { return encoder.encode((last === '*IDN?' ? `TEKTRONIX,${model},SERIAL,FV:2.0` : replies[Object.keys(replies).find(key => last.endsWith(key))]) + '\n'); }, async close() { closes++; } };
  } });
  try {
    const session = await sessions.create('owner', `usbtmc-${a}`, `usbtmc-discovery:${a}`);
    assert.equal(opens, 0); assert.equal((await companion({ action:'approve' })).ok, true);
    const result = sessions.status(session.id, 'owner').result;
    assert.equal(result.identity.model, 'AFG3102'); assert.equal(result.channels.length, 2);
    assert.ok(writes.every(command => command.endsWith('?'))); assert.equal(writes.length, 15); assert.equal(closes, 1);
    model = 'AFG3102C'; writes.length = 0;
    const wrong = await sessions.create('owner', `usbtmc-${a}`, `usbtmc-discovery:${a}`);
    assert.equal((await companion({ action:'approve' })).ok, false); assert.deepEqual(writes, ['*IDN?']);
    assert.match(sessions.status(wrong.id, 'owner').error, /did not identify/); assert.equal(closes, 2);
  } finally { await sessions.dispose(); }
});

test('denial, stale selection, and disconnect never leak a result', async () => {
  const f = fixture(); try {
    const denied = await create(f); await f.companion({ action: 'cancel' }); assert.equal(f.opens, 0); assert.equal(f.sessions.status(denied.id, 'owner').state, 'cancelled');
    const disconnected = await create(f); f.endpoints.delete(a); const result = await f.companion({ action: 'approve' }); assert.equal(result.ok, false); assert.match(result.error, /disconnect/i); assert.equal(f.opens, 0); assert.equal(f.sessions.status(disconnected.id, 'owner').state, 'failed');
    await assert.rejects(create(f));
  } finally { await f.sessions.dispose(); }
});

test('malformed reply and denied OS access are reported and resources are closed', async () => {
  const malformed = fixture({ reply: 'not-an-id\n' }); try { const s = await create(malformed); assert.equal((await malformed.companion({ action: 'approve' })).ok, false); assert.match(malformed.sessions.status(s.id, 'owner').error, /invalid/i); assert.equal(malformed.closes, 1); } finally { await malformed.sessions.dispose(); }
  const denied = fixture({ open: async () => { throw Object.assign(Error('denied'), { code: 'EACCES' }); } }); try { const s = await create(denied); await denied.companion({ action: 'approve' }); assert.match(denied.sessions.status(s.id, 'owner').error, /Permission denied/); } finally { await denied.sessions.dispose(); }
});

test('a disappeared device is distinguished from an unavailable Python worker', async () => {
  for (const [path, expected] of [['/dev/usbtmc0', /disconnected/i], ['/usr/bin/python3', /Python 3/i]]) {
    const f = fixture({ open: async () => { throw Object.assign(Error('not found'), { code: 'ENOENT', path }); } });
    try { const s = await create(f); await f.companion({ action: 'approve' }); assert.match(f.sessions.status(s.id, 'owner').error, expected); }
    finally { await f.sessions.dispose(); }
  }
});

test('timeout bounds a non-cooperative late open, closes it and never sends a query', async () => {
  let release, written = 0, closed = 0;
  const f = fixture({ timeoutMs: 20, open: () => new Promise(resolve => { release = () => resolve({ async write() { written++; }, async read() { return encoder.encode('x'); }, async close() { closed++; } }); }) });
  try {
    const s = await create(f); const start = Date.now(); const answer = await f.companion({ action: 'approve' });
    assert.ok(Date.now() - start < 500); assert.equal(answer.ok, false); assert.match(f.sessions.status(s.id, 'owner').error, /timed out.*cleanup/i);
    assert.equal(f.allow(), false); release(); await new Promise(resolve => setImmediate(resolve)); assert.equal(written, 0); assert.equal(closed, 1);
  } finally { await f.sessions.dispose(); }
});

test('user cancellation aborts active communication and rejects future access to the session', async () => {
  let release, closed = 0;
  const f = fixture({ timeoutMs: 200, open: () => new Promise(resolve => { release = () => resolve({ async write() { throw Error('unexpected'); }, async read() { throw Error('unexpected'); }, async close() { closed++; } }); }) });
  try { const s = await create(f); const pending = f.companion({ action: 'approve' }); await new Promise(resolve => setImmediate(resolve)); f.sessions.cancel(s.id, 'owner'); assert.equal((await pending).ok, false); assert.equal(f.allow(), false); release(); await new Promise(resolve => setImmediate(resolve)); assert.equal(closed, 1); assert.equal(f.sessions.status(s.id, 'owner').state, 'cancelled'); }
  finally { await f.sessions.dispose(); }
});

test('noncooperative read times out and late cleanup failure keeps device unavailable', async () => {
  let releaseRead, closes = 0;
  const f = fixture({ timeoutMs: 20, open: async () => ({ async write() {}, read: () => new Promise(resolve => { releaseRead = resolve; }), async close() { closes++; throw Error('cleanup failed'); } }) });
  try {
    const first = await create(f); assert.equal((await f.companion({ action: 'approve' })).ok, false); assert.match(f.sessions.status(first.id, 'owner').error, /timed out/);
    releaseRead(encoder.encode('TEKTRONIX,DPO2004B,123,1\n')); await new Promise(resolve => setImmediate(resolve)); assert.equal(closes, 1);
    assert.match(f.sessions.status(first.id, 'owner').error, /cleanup could not be confirmed/);
    const second = await create(f); assert.equal((await f.companion({ action: 'approve' })).ok, false); assert.match(f.sessions.status(second.id, 'owner').error, /cleanup is not confirmed/);
  } finally { await f.sessions.dispose(); }
});
