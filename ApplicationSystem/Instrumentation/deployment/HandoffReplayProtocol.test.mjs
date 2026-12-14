// Nodevision/ApplicationSystem/Instrumentation/deployment/HandoffReplayProtocol.test.mjs
// Exercise replay-probe framing against disposable Unix socket fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { join } from 'node:path';
import { verifyHandoffReplay } from './HandoffReplayProtocol.mjs';

for (const rejectReplay of [true, false]) test(`replay probe ${rejectReplay ? 'accepts closure' : 'rejects a second response'}`, async () => {
  const directory = await mkdtemp('/tmp/nv-p2-replay-'), path = join(directory, 'socket'), requests = [];
  let accepted;
  const server = createServer(socket => {
    accepted = socket; let pending = Buffer.alloc(0);
    socket.on('data', chunk => {
      pending = Buffer.concat([pending, chunk]);
      if (pending.length < 4 || pending.length < pending.readUInt32BE(0) + 4) return;
      const size = pending.readUInt32BE(0), request = JSON.parse(pending.subarray(4, size + 4)); pending = pending.subarray(size + 4); requests.push(request);
      if (requests.length === 2 && rejectReplay) return socket.destroy();
      const body = Buffer.from(JSON.stringify({ sequence: request.sequence, result: { ready: true } })), frame = Buffer.alloc(body.length + 4);
      frame.writeUInt32BE(body.length); body.copy(frame, 4); socket.write(frame.subarray(0, 3)); setImmediate(() => socket.write(frame.subarray(3)));
    });
    socket.on('error', () => {});
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(path, resolve); });
  const client = createConnection({ path }); client.pause(); client.on('error', () => {});
  try {
    await new Promise((resolve, reject) => { client.once('connect', resolve); client.once('error', reject); });
    if (rejectReplay) await verifyHandoffReplay(client);
    else await assert.rejects(verifyHandoffReplay(client), /produced a response/);
    assert.deepEqual(requests, [{ sequence: 1, operation: 'ping', args: {} }, { sequence: 1, operation: 'ping', args: {} }]);
  } finally { client.destroy(); accepted?.destroy(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); }
});
