// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.test.mjs
// A disposable Unix socket supplies an OS descriptor; no USB device is opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, createConnection } from 'node:net';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createLinuxUsbTmcFdBackend } from './LinuxUsbTmcFdBackend.mjs';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { createApplicationDeviceService } from '../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';
import { createTekUsbTmcService } from './TekUsbTmcSession.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';
import { createLinuxUsbTmcEndpointOpener } from './LinuxUsbTmcDescriptorOperations.mjs';
import { createSimulatedTekAfg3102Transport } from './SimulatedTekAfg3102Transport.mjs';
import { createTekAfg3102OutputAdapter } from './TekAfg3102OutputAdapter.mjs';
import { encodeAfg3102Waveform } from '../public/Instrumentation/TekAfg3102Waveform.mjs';

async function fixture(options = {}) {
  const dir = await mkdtemp('/tmp/nv-usbtmc-fd-'), server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(join(dir, 'endpoint.sock'), resolve); });
  const incoming = new Promise(resolve => server.once('connection', resolve)), peer = createConnection(join(dir, 'endpoint.sock'));
  const socket = await incoming; socket.pause();
  let child;
  const backend = createLinuxUsbTmcFdBackend({ ...options, fd: socket._handle.fd, spawnWorker: (...args) => { child = spawn(...args); return child; } }); socket.destroy();
  return { backend, child, peer, async dispose() { peer.destroy(); await backend.close(); await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); } };
}

test('only an explicitly enabled worker accepts bounded transfer setup commands', async () => {
  const ordinary = await fixture(), setup = await fixture({ allowTransferSetup: true });
  try {
    const encode = command => new TextEncoder().encode(`${command}\n`), seen = [];
    setup.peer.on('data', chunk => seen.push(chunk.toString()));
    for (const command of ['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000', 'DATA:STOP 99999']) {
      await assert.rejects(ordinary.backend.write(encode(command)), /Unauthorized/);
      await setup.backend.write(encode(command));
    }
    for (const command of ['*RST', 'ACQUIRE:STATE 1', 'DATA:SOURCE CH2', 'DATA:STOP 100001', 'OUTPUT 1']) await assert.rejects(setup.backend.write(encode(command)), /Unauthorized/);
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(seen.join(''), 'DATA:SOURCE CH1\nDATA:ENCDG RIBINARY\nDATA:START 1\nDATA:STOP 100000\nDATA:STOP 99999\n');
  } finally { await ordinary.dispose(); await setup.dispose(); }
});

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

test('AFG inspection whitelist reaches the worker but cannot set or enable outputs', async () => {
  const f = await fixture();
  try {
    const seen = []; f.peer.on('data', data => { seen.push(data.toString()); f.peer.write('0\n'); });
    const transport = createInstrumentTransport(createFramedInstrumentExchange(f.backend));
    for (const command of ['OUTP1:STAT?', 'OUTP2:IMP?', 'SOUR1:FUNC?', 'SOUR2:FREQ?', 'SOUR1:VOLT?', 'SOUR2:VOLT:UNIT?', 'SOUR2:VOLT:OFFS?']) assert.equal(new TextDecoder().decode(await transport.request(command)), '0\n');
    for (const command of ['OUTP1:STAT ON', 'SOUR2:FREQ 1000', 'TRACE:DATA EMEMORY,#14']) await assert.rejects(f.backend.write(new TextEncoder().encode(`${command}\n`)), /Unauthorized/);
    assert.equal(seen.length, 7); await transport.dispose();
  } finally { await f.dispose(); }
});

test('typed AFG adapter uses the restricted Python worker and simulated byte-stream instrument', async () => {
  const f = await fixture({ allowAfgOutput:true }), sim = createSimulatedTekAfg3102Transport(), instrument = sim.open();
  const prefix=Buffer.from('TRACE:DATA EMEMORY,'); let incoming=Buffer.alloc(0), processing=Promise.resolve();
  const consume = () => {
    for (;;) {
      if (!incoming.length) return;
      const partial = Math.min(incoming.length,prefix.length);
      if (incoming.subarray(0,partial).equals(prefix.subarray(0,partial))) {
        if (incoming.length < prefix.length+2) return;
        const digits=incoming[prefix.length+1]-48, head=prefix.length+2+digits;
        if (incoming.length<head) return;
        const total=head+Number(incoming.subarray(prefix.length+2,head).toString())+1;
        if (incoming.length<total) return;
        const message=incoming.subarray(0,total); incoming=incoming.subarray(total);
        processing=processing.then(()=>instrument.write(message));
      } else {
        const end=incoming.indexOf(10); if(end<0)return;
        const message=incoming.subarray(0,end+1); incoming=incoming.subarray(end+1);
        processing=processing.then(async()=>{await instrument.write(message);if(message.includes(63)){const parts=[];for(;;){const part=await instrument.read({maxBytes:65536});if(!part.length)break;parts.push(part);}f.peer.write(Buffer.concat(parts));}});
      }
    }
  };
  f.peer.on('data',chunk=>{incoming=Buffer.concat([incoming,chunk]);consume();});
  const adapter=createTekAfg3102OutputAdapter({ channel:f.backend, identity:{manufacturer:'TEKTRONIX',model:'AFG3102',serialNumber:'SIMULATED',firmware:'SCPI:99.0 FV:2.0'}, authorize:()=>true });
  try {
    const proposal=adapter.prepare({ channel:'CH1', block:encodeAfg3102Waveform(new Float64Array([-1,0,1,.5])), load:'50', amplitude:2, offset:0, frequency:1000 });
    await assert.rejects(f.backend.write(new TextEncoder().encode('*RST\n')),/Unauthorized/);
    await adapter.upload(proposal); await adapter.configure(proposal); await adapter.enable(proposal);
    assert.equal(sim.snapshot().channels[0].enabled,true); await adapter.disable('CH1'); assert.equal(sim.snapshot().channels[0].enabled,false);
    const large=adapter.prepare({channel:'CH2',block:encodeAfg3102Waveform(Float64Array.from({length:131072},(_,i)=>Math.sin(i/50))),load:'50',amplitude:2,offset:0,frequency:1000});
    await adapter.upload(large);assert.equal(sim.snapshot().waveform.length,262144);
    assert.ok(sim.commands.includes('TRACE:DATA EMEMORY,<binary>'));
  } finally { await adapter.close(); await instrument.close(); await f.dispose(); }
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

test('a worker that cannot start rejects requests and confirms process cleanup', async () => {
  let child;
  const backend = createLinuxUsbTmcFdBackend({ fd: 12, spawnWorker: () => { child = spawn('/nonexistent-nodevision-usbtmc-worker'); return child; } });
  await new Promise(resolve => child.once('close', resolve));
  await assert.rejects(backend.read({ maxBytes: 8 }), /unavailable/);
  await backend.close();
});

test('cancelling before worker readiness terminates the worker', async () => {
  const backend = createLinuxUsbTmcFdBackend({ fd: 12, spawnWorker: () => spawn('/usr/bin/python3', ['-c', 'import time; time.sleep(30)']) });
  const abort = new AbortController(), reading = backend.read({ maxBytes: 8, signal: abort.signal });
  abort.abort(); await assert.rejects(reading, /cancelled/); await backend.close();
});

test('worker readiness has a bounded startup timeout', async () => {
  const backend = createLinuxUsbTmcFdBackend({ fd: 12, startupTimeoutMs: 30, spawnWorker: () => spawn('/usr/bin/python3', ['-c', 'import time; time.sleep(30)']) });
  await assert.rejects(backend.ready, /startup timed out/); await backend.close();
});

test('physical worker mode refuses a disposable non-USBTMC descriptor', async () => {
  const dir = await mkdtemp('/tmp/nv-usbtmc-timeout-'), path = join(dir, 'fixture'); let file, worker;
  try {
    await writeFile(path, 'disposable'); file = await open(path, 'r+');
    worker = createLinuxUsbTmcFdBackend({ fd: file.fd, requireUsbTmc: true });
    await assert.rejects(worker.ready, /worker exited/); await worker.close();
  } finally { await Promise.allSettled([worker?.close(), file?.close()]); await rm(dir, { recursive: true, force: true }); }
});

test('separate workers contend for an advisory OS lock until the owner exits', async () => {
  const dir = await mkdtemp('/tmp/nv-usbtmc-lock-'), path = join(dir, 'fixture');
  let firstFile, secondFile, thirdFile, first, second, third;
  try {
    await writeFile(path, 'disposable'); firstFile = await open(path, 'r+'); secondFile = await open(path, 'r+');
    first = createLinuxUsbTmcFdBackend({ fd: firstFile.fd }); await first.ready;
    second = createLinuxUsbTmcFdBackend({ fd: secondFile.fd }); await assert.rejects(second.ready, /already owned/); await second.close();
    await firstFile.close(); firstFile = undefined; await first.close();
    thirdFile = await open(path, 'r+'); third = createLinuxUsbTmcFdBackend({ fd: thirdFile.fd }); await third.ready;
  } finally {
    await Promise.allSettled([first?.close(), second?.close(), third?.close(), firstFile?.close(), secondFile?.close(), thirdFile?.close()]);
    await rm(dir, { recursive: true, force: true });
  }
});

test('a crashed worker releases its advisory lock after the parent descriptor closes', async () => {
  const dir = await mkdtemp('/tmp/nv-usbtmc-crash-'), path = join(dir, 'fixture');
  let file, replacementFile, worker, replacement, child;
  try {
    await writeFile(path, 'disposable'); file = await open(path, 'r+');
    worker = createLinuxUsbTmcFdBackend({ fd: file.fd, spawnWorker: (...args) => { child = spawn(...args); return child; } }); await worker.ready;
    await file.close(); file = undefined; child.kill('SIGKILL'); await worker.close();
    replacementFile = await open(path, 'r+'); replacement = createLinuxUsbTmcFdBackend({ fd: replacementFile.fd }); await replacement.ready;
  } finally {
    await Promise.allSettled([worker?.close(), replacement?.close(), file?.close(), replacementFile?.close()]);
    await rm(dir, { recursive: true, force: true });
  }
});

test('DMS authorization drives the real Tek reader and idle worker death closes its session', async () => {
  const f = await fixture(), app = createApplicationDeviceService({}), admin = app.trusted.permissionAdmin; let current = f, replacement;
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
    const openEndpoint = createLinuxUsbTmcEndpointOpener({ discovery, endpointId: choice.id, authorize: () => true, deploymentAccepted: () => true,
      openFile: async () => ({ fd: 12, close: async () => {}, stat: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 }) }), readInfo: async () => 'flags:\t02000002\n', createBackend: async () => current.backend });
    const service = createTekUsbTmcService({ registry: app.consumer, permissionAdmin: admin, discovery, openEndpoint, resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await service.bind({ runtimeId, channelId, endpointId: choice.id }), session = await service.open({ binding, principal });
    const result = await readTekDpo2004bWaveform(session, { channel: 'CH1' }); assert.deepEqual([...result.waveform.volts], [1.5, 2, 1, -62.5]);
    f.child.kill('SIGKILL'); await f.backend.terminated;
    const deadline = Date.now() + 2000;
    while (session.cleanupStatus !== 'closed' && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(session.state, 'closed'); assert.equal(session.cleanupStatus, 'closed');
    replacement = await fixture(); current = replacement;
    replacement.peer.on('data', () => replacement.peer.write('TEKTRONIX,DPO2004B,FAKE,1\n'));
    const next = await service.open({ binding, principal });
    assert.equal(new TextDecoder().decode(await next.request('*IDN?')), 'TEKTRONIX,DPO2004B,FAKE,1\n');
    await next.dispose(); await service.dispose();
  } finally { discovery.dispose(); app.dispose(); await f.dispose(); await replacement?.dispose(); }
});
