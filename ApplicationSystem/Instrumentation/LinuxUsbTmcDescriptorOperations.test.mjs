// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.test.mjs
// Check physical-gate and close-on-exec handling using injected handles, never an actual device node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, open, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLinuxUsbTmcDescriptorOperations, createLinuxUsbTmcEndpointOpener } from './LinuxUsbTmcDescriptorOperations.mjs';

test('physical descriptor operations require kernel timeout verification by default', () => {
  let options;
  const createBackend = value => { options = value; return {}; };
  createLinuxUsbTmcDescriptorOperations({ createBackend }).createBackend({ fd: 12 });
  assert.equal(options.requireUsbTmc, true);
  createLinuxUsbTmcDescriptorOperations({ createBackend, simulatedDescriptor: true }).createBackend({ fd: 12 });
  assert.equal(options.requireUsbTmc, false);
});

test('native descriptor operations require deployment approval and confirm close-on-exec', async () => {
  let allowed = false, calls = 0, closed = 0, info = 'flags:\t02000002\n';
  const ops = createLinuxUsbTmcDescriptorOperations({ deploymentAccepted: () => allowed, openFile: async () => { calls++; return { fd: 12, async close() { closed++; }, async stat() { return { marker: true }; } }; }, readInfo: async () => info, createBackend: () => ({}) });
  await assert.rejects(ops.openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true }), /not accepted/); assert.equal(calls, 0);
  allowed = true; await assert.rejects(ops.openDescriptor('/tmp/not-device', { noFollow: true, closeOnExec: true }), /Invalid/); assert.equal(calls, 0);
  info = 'flags:\t00000002\n'; await assert.rejects(ops.openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true }), /Close-on-exec/); assert.equal(closed, 1);
  info = 'flags:\t02000002\n'; const file = await ops.openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true }); assert.equal((await ops.statDescriptor(file)).marker, true); await file.close(); assert.equal(closed, 2);
});

test('real disposable descriptors have close-on-exec and reject a final symlink', async () => {
  const root = await mkdtemp('/tmp/nv-tmc-open-'), file = join(root, 'plain'), link = join(root, 'link');
  try {
    await writeFile(file, 'fixture'); await symlink(file, link);
    let target = link;
    const ops = createLinuxUsbTmcDescriptorOperations({ deploymentAccepted: () => true, openFile: (_path, flags) => open(target, flags) });
    await assert.rejects(ops.openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true }), { code: 'ELOOP' });
    target = file; const handle = await ops.openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true });
    try { assert.equal((await ops.statDescriptor(handle)).isCharacterDevice(), false); }
    finally { await handle.close(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('unconfirmed descriptor cleanup retains the trusted opener reservation', async () => {
  const endpoint = { node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 90001 };
  let opened = 0;
  const openEndpoint = createLinuxUsbTmcEndpointOpener({ discovery: { resolve: async () => endpoint }, endpointId: 'opaque', authorize: () => true,
    deploymentAccepted: () => true, openFile: async () => { opened++; return { fd: 12, close: async () => { throw Error('injected close failure'); } }; },
    readInfo: async () => 'flags:\t00000002\n', createBackend: () => { throw Error('must not create backend'); } });
  await assert.rejects(openEndpoint(endpoint), error => error.cleanupFailed === true && /cleanup is unconfirmed/.test(error.message));
  await assert.rejects(openEndpoint(endpoint), /owned session/);
  assert.equal(opened, 1);
});
