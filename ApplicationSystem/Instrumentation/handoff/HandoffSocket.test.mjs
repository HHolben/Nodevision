// Nodevision/ApplicationSystem/Instrumentation/handoff/HandoffSocket.test.mjs
// These tests use disposable Unix sockets and actual Linux peer credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, createServer } from 'node:net';
import { createHandoffQueue } from './HandoffQueue.mjs';
import { connectHandoff, handoffAddress, listenHandoff } from './HandoffSocket.mjs';

test('ordinary same-UID process is rejected as a protected companion', async () => {
  const uid = process.getuid(), queue = createHandoffQueue(), host = await listenHandoff({ queue, ordinaryUid: uid, protectedUid: uid + 1 });
  const socket = createConnection({ path: handoffAddress(uid) }); socket.on('error', () => {});
  try { await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Unauthorized socket was not closed.')), 3000); socket.once('close', () => { clearTimeout(timer); resolve(); }); }); assert.equal(queue.available(), false); }
  finally { socket.destroy(); await host.close(); }
});

test('protected client rejects an ordinary handoff server owned by the wrong UID', async () => {
  const expected = process.getuid() + 1, server = createServer(socket => { socket.on('error', () => {}); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(handoffAddress(expected), resolve); });
  try { await assert.rejects(connectHandoff({ ordinaryUid: expected, gate: { async assertCurrent() {} } }), /not the configured ordinary identity/); }
  finally { await new Promise(resolve => server.close(resolve)); }
});
