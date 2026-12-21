import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';
import { registerWorkspaceUsbDiscoveryRoutes } from './WorkspaceUsbDiscovery.mjs';

const endpoint = (name, vendor = '0699', access = 'unknown') => ({ name, node: `/dev/${name}`, nodeDevice: 1, nodeInode: Number(name.slice(6)) + 2, deviceNumber: Number(name.slice(6)) + 3, devicePath: '/sys/devices/private', vendor, product: '039b', serial: 'private-serial', manufacturer: 'Tektronix', model: 'Scope', driver: 'usbtmc', access });
function setup(discovery, platform = 'linux') {
  let handler;
  const registration = registerWorkspaceUsbDiscoveryRoutes({ get(path, guard, callback) { if (path === '/api/instrumentation/usb-discovery') handler = async (req, res) => guard(req, res, () => callback(req, res)); }, post() {} }, { discovery, platform });
  const request = async ({ headers = {}, remoteAddress = '127.0.0.1', identity = {}, cookie = 'test' } = {}) => {
    const values = { host: 'localhost:3000', 'sec-fetch-site': 'same-origin', ...headers };
    const req = { identity, cookies: { nodevision_session: cookie }, socket: { remoteAddress }, protocol: 'http', get: name => values[name.toLowerCase()] };
    const response = { statusCode: 200, headers: {}, set(name, value) { this.headers[name] = value; return this; }, status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } };
    await handler(req, response); return response;
  };
  return { request, dispose: () => registration.dispose() };
}

test('local USB inventory refresh handles connect, disconnect, reconnection and permissions without opening devices', async () => {
  let devices = [], unbound = 0;
  const backend = createLinuxUsbTmcDiscovery({ list: async () => [...devices.map(item => item.name), 'ttyUSB0'], inspect: async name => devices.find(item => item.name === name), diagnose: async () => ({ unbound }) });
  const app = setup(backend);
  try {
    let response = await app.request(); assert.equal(response.statusCode, 200); assert.deepEqual(response.body.devices, []); assert.equal(response.headers['Cache-Control'], 'no-store');
    devices = [endpoint('usbtmc0', '0699', 'permission-denied'), endpoint('usbtmc1', '1234', 'accessible')];
    response = await app.request(); assert.equal(response.body.devices.length, 2);
    assert.match(response.body.devices[0].name, /Tektronix Scope/); assert.match(response.body.devices[0].diagnostic, /permissions do not allow/);
    assert.match(response.body.devices[1].diagnostic, /permissions allow/);
    assert.equal(response.body.devices[0].adapterImplemented, false); assert.equal(response.body.devices[0].authorization, 'unknown'); assert.deepEqual(response.body.devices[0].channels, []);
    assert.doesNotMatch(JSON.stringify(response.body), /private-serial|\/dev\/|\/sys\//);
    const oldId = response.body.devices[0].id;
    devices = []; unbound = 1; response = await app.request(); assert.deepEqual(response.body.devices, []); assert.match(response.body.status, /not bound to a driver/);
    unbound = 0; devices = [endpoint('usbtmc0')]; response = await app.request(); assert.equal(response.body.devices.length, 1); assert.notEqual(response.body.devices[0].id, oldId);
  } finally { app.dispose(); }
});

test('inventory rejects remote, unauthenticated and cross-origin requests without scanning', async () => {
  let scans = 0;
  const backend = createLinuxUsbTmcDiscovery({ list: async () => { scans++; return []; }, inspect: async () => null, diagnose: async () => ({ unbound: 0 }) });
  const app = setup(backend);
  try {
    for (const request of [{ identity: null }, { cookie: null }, { remoteAddress: '192.0.2.1' }, { headers: { host: 'attacker.test' } }, { headers: { origin: 'https://attacker.test' } }, { headers: { 'sec-fetch-site': 'cross-site' } }]) assert.equal((await app.request(request)).statusCode, 403);
    assert.equal(scans, 0);
    assert.equal((await app.request()).statusCode, 200); assert.equal(scans, 1);
  } finally { app.dispose(); }
});

test('discovery failure and unsupported platforms produce an actionable status', async () => {
  const backend = createLinuxUsbTmcDiscovery({ list: async () => { throw Error('/private/path'); }, inspect: async () => null });
  const linux = setup(backend), other = setup(null, 'win32');
  try { const failed = await linux.request(); assert.equal(failed.statusCode, 503); assert.doesNotMatch(JSON.stringify(failed.body), /private/); assert.equal((await other.request()).statusCode, 503); }
  finally { linux.dispose(); other.dispose(); }
});

test('identification routes bind selected device and workspace owner and never expose approval', async () => {
  const routes = new Map(); let companion, opens = 0;
  const backend = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => ({ ...endpoint('usbtmc0'), interfaceNumber: '00' }), diagnose: async () => ({ unbound: 0 }) });
  const registration = registerWorkspaceUsbDiscoveryRoutes({
    get(path, ...handlers) { routes.set(`GET ${path}`, handlers); }, post(path, ...handlers) { routes.set(`POST ${path}`, handlers); }
  }, { discovery: backend, identificationOptions: {
    startOrigin: async args => { companion = args.companion; return { launchUrl: 'http://synthetic', async close() {} }; },
    makeOpener: () => async () => { opens++; throw Error('This test never approves.'); }
  } });
  const request = async (key, { body, owner = 'owner', id } = {}) => {
    const req = { body, params: { id }, identity: {}, cookies: { nodevision_session: owner }, socket: { remoteAddress: '127.0.0.1' }, protocol: 'http', is: value => value === 'application/json', get: name => ({ host: 'localhost:3000', 'sec-fetch-site': 'same-origin' })[name.toLowerCase()] };
    const res = { statusCode: 200, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
    const handlers = routes.get(key); assert.ok(handlers, `No route ${key}`); let index = 0;
    const next = () => handlers[index++](req, res, next); await next(); return res;
  };
  try {
    const inventory = await request('GET /api/instrumentation/usb-discovery'), selected = inventory.body.devices[0];
    const bad = await request('POST /api/instrumentation/usb-identification', { body: { id: selected.id, instanceId: selected.instanceId, command: '*IDN?' } }); assert.equal(bad.statusCode, 409); assert.equal(opens, 0);
    const created = await request('POST /api/instrumentation/usb-identification', { body: { id: selected.id, instanceId: selected.instanceId } }); assert.equal(created.statusCode, 200); assert.match(created.body.id, /^[a-f0-9]{48}$/); assert.equal(opens, 0);
    const id = created.body.id;
    assert.equal((await request('GET /api/instrumentation/usb-identification/:id', { id, owner: 'other' })).statusCode, 404);
    assert.equal((await request('POST /api/instrumentation/usb-identification/:id/cancel', { id, owner: 'other' })).statusCode, 404);
    assert.equal((await request('GET /api/instrumentation/usb-identification/:id', { id })).body.state, 'awaiting-approval');
    assert.equal(routes.has('POST /api/instrumentation/usb-identification/:id/approve'), false);
    assert.ok(companion); await request('POST /api/instrumentation/usb-identification/:id/cancel', { id });
    assert.equal((await request('GET /api/instrumentation/usb-identification/:id', { id })).body.state, 'cancelled'); assert.equal(opens, 0);
  } finally { await registration.dispose(); }
});

test('successful identification does not enroll an instrument or authorize acquisition', async () => {
  const routes = new Map(), writes = []; let companion, closes = 0;
  const backend = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => ({ ...endpoint('usbtmc0'), interfaceNumber: '00' }), diagnose: async () => ({ unbound: 0 }) });
  const registration = registerWorkspaceUsbDiscoveryRoutes({
    get(path, ...handlers) { routes.set(`GET ${path}`, handlers); }, post(path, ...handlers) { routes.set(`POST ${path}`, handlers); }
  }, { discovery: backend, identificationOptions: {
    startOrigin: async args => { companion = args.companion; return { launchUrl: 'http://synthetic', async close() {} }; },
    makeOpener: ({ authorize, deploymentAccepted }) => async () => ({
      async write(bytes) { assert.equal(authorize() && deploymentAccepted(), true); writes.push(new TextDecoder().decode(bytes)); },
      async read() { return new TextEncoder().encode('TEKTRONIX,DPO2004B,C123456,CF:91.1CT FV:v1.16\n'); },
      async close() { closes++; }
    })
  } });
  const request = async (key, { body, id } = {}) => {
    const req = { body, params: { id }, identity: {}, cookies: { nodevision_session: 'owner' }, socket: { remoteAddress: '127.0.0.1' }, protocol: 'http', is: value => value === 'application/json', get: name => ({ host: 'localhost:3000', 'sec-fetch-site': 'same-origin' })[name.toLowerCase()] };
    const res = { statusCode: 200, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
    const handlers = routes.get(key); assert.ok(handlers, `No route ${key}`); let index = 0;
    await handlers[index++](req, res, function next() { return handlers[index++](req, res, next); }); return res;
  };
  try {
    const selected = (await request('GET /api/instrumentation/usb-discovery')).body.devices[0];
    const proposal = await request('POST /api/instrumentation/usb-identification', { body: { id: selected.id, instanceId: selected.instanceId } });
    assert.equal(proposal.statusCode, 200); assert.deepEqual(await companion({ action: 'approve' }), { ok: true });
    const completed = await request('GET /api/instrumentation/usb-identification/:id', { id: proposal.body.id });
    assert.equal(completed.body.state, 'completed'); assert.equal(completed.body.result.model, 'DPO2004B');
    assert.deepEqual(writes, ['*IDN?\n']); assert.equal(closes, 1);
    const after = (await request('GET /api/instrumentation/usb-discovery')).body.devices[0];
    // Discovery tokens are deliberately regenerated on every refresh; they are
    // observations, not persistent enrollment or authorization identifiers.
    assert.notEqual(after.id, selected.id); assert.notEqual(after.instanceId, selected.instanceId);
    assert.equal(after.availability, 'needs-enrollment'); assert.equal(after.authorization, 'unknown');
    assert.equal(after.adapterImplemented, false); assert.deepEqual(after.channels, []);
    assert.equal(routes.has('POST /api/instrumentation/usb-identification/:id/approve'), false);
  } finally { await registration.dispose(); }
});
