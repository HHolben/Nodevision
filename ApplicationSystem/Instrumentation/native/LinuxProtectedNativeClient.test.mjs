// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeClient.test.mjs
// These tests use disposable local sockets and synthetic host authority.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createLinuxProtectedNativeClient } from './LinuxProtectedNativeClient.mjs';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { attachNativeAcquisitionChannel } from './NativeAcquisitionChannel.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';

test('protected client checks a kernel peer, reconnects explicitly, and rejects changed gate and socket mode', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'nv-protected-client-')), directory = join(runtime, 'nodevision-instrumentation'), path = join(directory, 'native-acquisition.sock');
  await mkdir(directory, { mode: 0o700 });
  const provider = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [provider], authenticate: async () => ({}), authorize: async () => true, review: async () => false });
  const sockets = new Set();
  const server = createServer(socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); void attachNativeAcquisitionChannel(socket, service, {}).catch(() => socket.destroy()); });
  let current = true; const gate = { environment: { XDG_RUNTIME_DIR: runtime }, async assertCurrent() { if (!current) throw Error('Changed gate'); } };
  const client = createLinuxProtectedNativeClient({ gate });
  try {
    assert.equal(await client.available(), false);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(path, resolve); }); await chmod(path, 0o600);
    assert.equal(await client.available(), true);
    const first = await client.connect(); assert.equal((await first.inventory()).length, 1); await assert.rejects(client.connect(), /already connected/);
    first.close(); await new Promise(resolve => setTimeout(resolve, 20));
    const second = await client.connect(); assert.equal((await second.inventory()).length, 1); second.close(); await new Promise(resolve => setTimeout(resolve, 20));
    await chmod(path, 0o666); assert.equal(await client.available(), false); await assert.rejects(client.connect(), /improperly owned/);
    await chmod(path, 0o600); current = false; assert.equal(await client.available(), false); await assert.rejects(client.connect(), /Changed gate/);
  } finally { client.close(); for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); await service.shutdown(); provider.dispose(); await rm(runtime, { recursive: true, force: true }); }
});
