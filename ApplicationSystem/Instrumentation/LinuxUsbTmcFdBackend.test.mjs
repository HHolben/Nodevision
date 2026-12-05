// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.test.mjs
// A disposable Unix socket supplies an OS descriptor; no USB device is opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, createConnection } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createLinuxUsbTmcFdBackend } from './LinuxUsbTmcFdBackend.mjs';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { createApplicationDeviceService } from '../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';
import { createTekUsbTmcService } from './TekUsbTmcSession.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';
import { createTrustedUsbTmcOpener } from './TrustedUsbTmcOpener.mjs';

async function fixture() {
  const dir = await mkdtemp('/tmp/nv-usbtmc-fd-'), server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(join(dir, 'endpoint.sock'), resolve); });
  const incoming = new Promise(resolve => server.once('connection', resolve)), peer = createConnection(join(dir, 'endpoint.sock'));
  const socket = await incoming; socket.pause();
  const backend = createLinuxUsbTmcFdBackend({ fd: socket._handle.fd }); socket.destroy();
  return { backend, peer, async dispose() { peer.destroy(); await backend.close(); await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); } };
}

test('OS descriptor worker supports partial reads and query-only framed exchange', async () => {
  const f = await fixture();
  try {
    const seen = [], decoder = new TextDecoder();
    f.peer.on('data', data => { const query = data.toString(); seen.push(query); f.peer.write('TEKTRONIX,'); setTimeout(() => f.peer.write('DPO2004B,FAKE,1\n'), 5); });
    await assert.rejects(f.backend.write(new TextEncoder().encode('ACQUIRE:STATE 1\n')), /Unauthorized/);
    const transport = createInstrumentTransport(createFramedInstrumentExchange(f.backend));
    assert.equal(decoder.decode(await transport.request('*IDN?', { limit: 128 })), 'TEKTRONIX,DPO2004B,FAKE,1\n');
    assert.deepEqual(seen, ['*IDN?\n']); await transport.dispose();
  } finally { await f.dispose(); }
});

test('blocked OS descriptor read is cancelled by terminating its worker', async () => {
  const f = await fixture();
  try {
    const controller = new AbortController(), reading = f.backend.read({ maxBytes: 16, signal: controller.signal });
    setTimeout(() => controller.abort(), 30); await assert.rejects(reading, /cancelled/); await f.backend.close();
  } finally { await f.dispose(); }
});

test('peer disconnect returns an empty bounded read', async () => {
  const f = await fixture();
  try { f.peer.end(); assert.equal((await f.backend.read({ maxBytes: 20 })).length, 0); }
  finally { await f.dispose(); }
});

test('DMS authorization drives the real Tek reader through the OS descriptor worker', async () => {
  const f = await fixture(), app = createApplicationDeviceService({}), admin = app.trusted.permissionAdmin;
  const provider = app.trusted.registryAdmin.registerProvider({ id: 'instrument.fd-test', name: 'Disposable scope', interfaceVersion: '1.0', origins: ['physical'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: 'usbtmc', name: 'FD test', interfaceVersion: '1.0' });
  const identity = { providerId: 'instrument.fd-test', runtimeId: 'fake' }, cap = 'acquisition.sampled-signal';
  const descriptor = { schemaVersion: '1.0', identity, name: 'Fake', manufacturer: 'TEKTRONIX', model: 'DPO2004B', origin: 'physical', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels: [{ id: 'ch1', direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }] };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: [{ id: 'ch1', availability: 'available' }] };
  const registered = provider.registerDevice('usbtmc', descriptor, state), runtimeId = registered.runtimeId, channelId = registered.channels.ch1;
  const endpoint = { name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'FAKE', driver: 'usbtmc', interfaceNumber: '00' };
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => endpoint });
  const values = { '*IDN?': 'TEKTRONIX,DPO2004B,FAKE,1', 'ACQUIRE:STATE?': '0', 'ACQUIRE:NUMACQ?': '1', 'DATA:SOURCE?': 'CH1', 'WFMOUTPRE:NR_PT?': '4', 'WFMOUTPRE:BYT_NR?': '1', 'WFMOUTPRE:BN_FMT?': 'RI', 'WFMOUTPRE:BYT_OR?': 'MSB', 'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0', 'WFMOUTPRE:XINCR?': '.000001', 'WFMOUTPRE:XZERO?': '-.000002', 'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': '.5', 'WFMOUTPRE:YOFF?': '1', 'WFMOUTPRE:YZERO?': '2', 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': 'BIN' };
  f.peer.on('data', data => { const command = data.toString().trim(); f.peer.write(command === 'CURVE?' ? Buffer.from([35, 49, 52, 0, 1, 255, 128, 10]) : `${values[command]}\n`); });
  try {
    const owner = admin.createSession('FD fixture'), principal = admin.createPrincipal(owner, 'scope fixture');
    for (const [operation, accessMode] of [['command', 'execute'], ['inspection', 'read'], ['acquisition', 'read']]) {
      const id = app.consumer.permissions.request(principal, { target: 'device', runtimeId, channelId, capability: cap, operation, accessMode }, { duration: 'session' }); admin.decide(id, 'granted');
    }
    const [choice] = await discovery.refresh();
    const openEndpoint = createTrustedUsbTmcOpener({ discovery, endpointId: choice.id, authorize: () => true,
      openDescriptor: async () => ({ fd: 12, close: async () => {} }), statDescriptor: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 }), createBackend: async () => f.backend });
    const service = createTekUsbTmcService({ registry: app.consumer, permissionAdmin: admin, discovery, openEndpoint, resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await service.bind({ runtimeId, channelId, endpointId: choice.id }), session = await service.open({ binding, principal });
    const result = await readTekDpo2004bWaveform(session, { channel: 'CH1' }); assert.deepEqual([...result.waveform.volts], [1.5, 2, 1, -62.5]);
    await session.dispose(); assert.equal(session.cleanupStatus, 'closed'); await service.dispose();
  } finally { discovery.dispose(); app.dispose(); await f.dispose(); }
});
