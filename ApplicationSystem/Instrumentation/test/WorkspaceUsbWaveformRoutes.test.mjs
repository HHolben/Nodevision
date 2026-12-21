// Exercise the production route guards directly, without opening a socket or USB device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerWorkspaceUsbDiscoveryRoutes } from '../WorkspaceUsbDiscovery.mjs';
import { createSimulatedTekDpo2004b } from './SimulatedTekDpo2004b.mjs';

test('waveform workspace routes require local authenticated same-origin context and do not expose approval or release', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 4 }), routes = new Map(); let companion;
  const discovery = { resolve: sim.discovery.resolve, async refresh() { return []; }, dispose() {} };
  const app = { get(path, ...handlers) { routes.set(`GET ${path}`, handlers); }, post(path, ...handlers) { routes.set(`POST ${path}`, handlers); } };
  const registration = registerWorkspaceUsbDiscoveryRoutes(app, { discovery, waveformOptions: {
    makeOpener: sim.makeOpener,
    startOrigin: async args => { companion = args.companion; return { launchUrl: 'http://synthetic.invalid/', async close() {} }; }
  } });
  const request = async (key, { body, id, identity = {}, owner = 'owner', remoteAddress = '127.0.0.1', headers = {}, json = true } = {}) => {
    const values = { host: 'localhost:3000', 'sec-fetch-site': 'same-origin', ...headers };
    const req = { body, params: { id }, identity, cookies: { nodevision_session: owner }, socket: { remoteAddress }, protocol: 'http', is: type => json && type === 'application/json', get: name => values[name.toLowerCase()] };
    const res = { statusCode: 200, headers: {}, set(key, value) { this.headers[key] = value; return this; }, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
    const handlers = routes.get(key); assert.ok(handlers, key); let index = 0;
    await handlers[index++](req, res, function next() { return handlers[index++](req, res, next); }); return res;
  };
  const body = { id: `usbtmc-${sim.selectionId}`, instanceId: `usbtmc-discovery:${sim.selectionId}`, operation: 'inspect', documentId: 'test.wav', documentRevision: 0 };
  try {
    for (const bad of [{ identity: null }, { owner: null }, { remoteAddress: '192.0.2.1' }, { headers: { host: 'attacker.test' } }, { headers: { origin: 'https://attacker.test' } }, { headers: { 'sec-fetch-site': 'cross-site' } }]) {
      assert.equal((await request('POST /api/instrumentation/usb-waveform', { body, ...bad })).statusCode, 403);
    }
    assert.equal(sim.opened, 0);
    for (const bad of [{ ...body, operation: 'command', command: 'ACQUIRE:STATE RUN' }, { ...body, command: 'CURVE?' }, { ...body, operation: 'release' }]) {
      assert.equal((await request('POST /api/instrumentation/usb-waveform', { body: bad })).statusCode, 409);
    }
    assert.equal((await request('POST /api/instrumentation/usb-waveform', { body, json: false })).statusCode, 409);
    const created = await request('POST /api/instrumentation/usb-waveform', { body });
    assert.equal(created.statusCode, 200); assert.match(created.body.id, /^[a-f0-9]{48}$/);
    const id = created.body.id;
    assert.equal((await request('GET /api/instrumentation/usb-waveform/:id', { id, owner: 'other' })).statusCode, 404);
    assert.equal((await request('POST /api/instrumentation/usb-waveform/:id/cancel', { id, owner: 'other' })).statusCode, 404);
    assert.equal((await request('GET /api/instrumentation/usb-waveform/:id', { id })).body.state, 'awaiting-approval');
    assert.equal(routes.has('POST /api/instrumentation/usb-waveform/:id/approve'), false);
    assert.equal(routes.has('POST /api/instrumentation/usb-waveform/:id/release'), false);
    await assert.rejects(companion({ action: 'command', command: 'CURVE?' }));
    assert.equal((await request('POST /api/instrumentation/usb-waveform/:id/cancel', { id })).statusCode, 200);
    assert.equal((await request('GET /api/instrumentation/usb-waveform/:id', { id })).body.state, 'cancelled');
    assert.equal(sim.opened, 0);
  } finally { await registration.dispose(); }
});
