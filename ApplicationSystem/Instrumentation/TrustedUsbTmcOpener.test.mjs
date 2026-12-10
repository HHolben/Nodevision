// Nodevision/ApplicationSystem/Instrumentation/TrustedUsbTmcOpener.test.mjs
// Exercise descriptor checks and cancellation with injected operations; no physical node is opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrustedUsbTmcOpener } from './TrustedUsbTmcOpener.mjs';

function fixture() {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 };
  let allowed = true, current = endpoint, opened = 0, closed = 0, backendClosed = 0, status = { isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 };
  const discovery = { resolve: async id => { if (id !== 'opaque' || !current) throw Error('stale'); return current; } };
  const open = createTrustedUsbTmcOpener({ discovery, endpointId: 'opaque', authorize: () => allowed,
    openDescriptor: async (path, options) => { assert.equal(path, endpoint.node); assert.equal(options.noFollow, true); opened++; return { fd: 12, close: async () => { closed++; } }; },
    statDescriptor: async () => status, createBackend: async ({ fd }) => { assert.equal(fd, 12); return { read() {}, write() {}, async close() { backendClosed++; } }; } });
  return { endpoint, open, set allowed(value) { allowed = value; }, set current(value) { current = value; }, set status(value) { status = value; }, counts: () => ({ opened, closed, backendClosed }) };
}

test('authorization and descriptor identity are required before an owned backend is returned', async () => {
  const f = fixture(); f.allowed = false; await assert.rejects(f.open(f.endpoint), /authorization/); assert.equal(f.counts().opened, 0);
  f.allowed = true; f.status = { isCharacterDevice: () => false, dev: 1, ino: 2, rdev: 3 };
  await assert.rejects(f.open(f.endpoint), /differs/); assert.equal(f.counts().closed, 1);
  f.status = { isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 };
  const session = await f.open(f.endpoint); await assert.rejects(f.open(f.endpoint), /owned session/);
  await session.close(); await session.close(); assert.equal(f.counts().backendClosed, 1);
  f.current = { ...f.endpoint }; await assert.rejects(f.open(f.endpoint), /endpoint or driver/);
});

test('cancellation during open closes the descriptor before failing', async () => {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 }, abort = new AbortController();
  let release, closed = 0, opening;
  const started = new Promise(resolve => { opening = resolve; });
  const open = createTrustedUsbTmcOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: () => true,
    openDescriptor: async () => { opening(); await new Promise(resolve => { release = resolve; }); return { fd: 12, close: async () => { closed++; } }; },
    statDescriptor: async () => { throw Error('Must not inspect cancelled descriptor.'); }, createBackend: async () => { throw Error('Must not create backend.'); } });
  const pending = open(endpoint, { signal: abort.signal }); await started; abort.abort(); release();
  await assert.rejects(pending, /authorization/); assert.equal(closed, 1);
});

test('independent openers in one process share endpoint ownership until cleanup', async () => {
  const first = fixture(), second = fixture(), active = await first.open(first.endpoint);
  await assert.rejects(second.open(second.endpoint), /owned session/);
  assert.equal(second.counts().opened, 0);
  await active.close();
  const next = await second.open(second.endpoint); await next.close();
  assert.equal(second.counts().backendClosed, 1);
});

test('authorization must be an explicit synchronous approval', async () => {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 };
  let opened = false;
  const open = createTrustedUsbTmcOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: async () => false,
    openDescriptor: async () => { opened = true; }, statDescriptor: async () => {}, createBackend: async () => {} });
  await assert.rejects(open(endpoint), /authorization/); assert.equal(opened, false);
});

test('cancellation while waiting for worker ownership closes both handles', async () => {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 };
  const abort = new AbortController(); let descriptorClosed = 0, backendClosed = 0, started;
  const opening = new Promise(resolve => { started = resolve; });
  const open = createTrustedUsbTmcOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: () => true,
    openDescriptor: async () => ({ fd: 12, close: async () => { descriptorClosed++; } }),
    statDescriptor: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 }),
    createBackend: async () => { started(); return { read() {}, write() {}, close: async () => { backendClosed++; }, ready: new Promise(() => {}) }; } });
  const pending = open(endpoint, { signal: abort.signal }); await opening; await new Promise(resolve => setImmediate(resolve)); abort.abort();
  await assert.rejects(pending, /authorization/); assert.equal(descriptorClosed, 1); assert.equal(backendClosed, 1);
});

test('the descriptor is retained until worker ownership is confirmed', async () => {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 };
  let ready, descriptorClosed = 0, backendClosed = 0;
  const ownership = new Promise(resolve => { ready = resolve; });
  const open = createTrustedUsbTmcOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: () => true,
    openDescriptor: async () => ({ fd: 12, close: async () => { descriptorClosed++; } }),
    statDescriptor: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 }),
    createBackend: async () => ({ read() {}, write() {}, close: async () => { backendClosed++; }, ready: ownership }) });
  const pending = open(endpoint); await new Promise(resolve => setImmediate(resolve)); assert.equal(descriptorClosed, 0);
  ready(); const session = await pending; assert.equal(descriptorClosed, 1); await session.close(); assert.equal(backendClosed, 1);
});

test('malformed descriptor or backend without a close function retains its reservation', async () => {
  for (const [deviceNumber, malformedBackend] of [[90002, false], [90003, true]]) {
    const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber };
    const open = createTrustedUsbTmcOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: () => true,
      openDescriptor: async () => malformedBackend ? { fd: 12, close: async () => {} } : { fd: 12 },
      statDescriptor: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: deviceNumber }),
      createBackend: async () => ({ read() {}, write() {} }) });
    await assert.rejects(open(endpoint), error => error.cleanupFailed === true);
    await assert.rejects(open(endpoint), /owned session/);
  }
});

test('backend startup with unconfirmed cleanup retains ownership after parent descriptor closes', async () => {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 90004 };
  let descriptorClosed = 0;
  const open = createTrustedUsbTmcOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: () => true,
    openDescriptor: async () => ({ fd: 12, close: async () => { descriptorClosed++; } }),
    statDescriptor: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: endpoint.deviceNumber }),
    createBackend: async () => { throw Object.assign(new Error('worker cleanup unknown'), { cleanupFailed: true }); } });
  await assert.rejects(open(endpoint), error => error.cleanupFailed === true);
  assert.equal(descriptorClosed, 1); await assert.rejects(open(endpoint), /owned session/);
});
