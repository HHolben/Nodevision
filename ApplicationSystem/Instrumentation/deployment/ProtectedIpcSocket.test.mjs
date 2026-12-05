// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcSocket.test.mjs
// Real local sockets and SO_PEERCRED; same-UID checks are not cross-identity acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, lstat, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function frame(value) { const data = Buffer.from(JSON.stringify(value)), header = Buffer.alloc(4); header.writeUInt32BE(data.length); return Buffer.concat([header, data]); }
function reader(socket) {
  let data = Buffer.alloc(0), pending = [];
  socket.on('data', chunk => { data = Buffer.concat([data, chunk]); while (pending.length && data.length >= 4 && data.length >= data.readUInt32BE() + 4) { const size = data.readUInt32BE(); pending.shift()(JSON.parse(data.subarray(4, 4 + size))); data = data.subarray(4 + size); } });
  return () => new Promise(resolve => { pending.push(resolve); socket.emit('data', Buffer.alloc(0)); });
}
async function start(runtime) {
  const child = spawn('/usr/bin/python3', [fileURLToPath(new URL('./ProtectedIpcSocket.py', import.meta.url)), runtime]);
  await new Promise((resolve, reject) => { let errors = ''; child.stderr.on('data', b => { errors += b; }); child.stdout.once('data', resolve); child.once('exit', code => reject(Error(`host exit ${code}: ${errors}`))); });
  return child;
}

test('real Unix socket authenticates peer credentials, bounds frames, rejects replay and cleans up', async () => {
  const runtime = await mkdtemp('/tmp/nv-ipc-'), child = await start(runtime), path = join(runtime, 'instrumentation-status.sock');
  try {
    assert.equal((await lstat(path)).mode & 0o777, 0o600);
    const probe = await promisify(execFile)('/usr/bin/python3', ['-I', fileURLToPath(new URL('./ProbeStatus.py', import.meta.url)), path]);
    assert.match(probe.stdout, /status=ok/);
    const socket = createConnection(path), next = reader(socket), hello = await next();
    const request = { version: 1, sessionId: hello.sessionId, id: 'a'.repeat(32), sequence: 1, operation: 'status', args: {} };
    const encoded = frame(request); socket.write(encoded.subarray(0, 2)); socket.write(encoded.subarray(2));
    assert.equal((await next()).outcome, 'ok');
    socket.write(frame({ ...request, id: 'b'.repeat(32), sequence: 2, operation: 'capabilities' }));
    assert.deepEqual((await next()).capabilities, ['status', 'capabilities']);
    socket.write(frame({ ...request, id: 'c'.repeat(32), sequence: 3, operation: 'inventory' }));
    assert.equal((await next()).outcome, 'denied');
    const closed = new Promise(resolve => socket.once('close', resolve)); socket.write(frame({ ...request, sequence: 4 })); await closed;
    const other = createConnection(path), nextOther = reader(other); await nextOther();
    const otherClosed = new Promise(resolve => other.once('close', resolve)), invalid = Buffer.alloc(4); invalid.writeUInt32BE(4097); other.write(invalid); await otherClosed;
  } finally {
    child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve));
    await assert.rejects(lstat(path), { code: 'ENOENT' }); await rm(runtime, { recursive: true, force: true });
  }
});

test('clean service shutdown permits restart on the same private socket path', async () => {
  const runtime = await mkdtemp('/tmp/nv-ipc-restart-'), path = join(runtime, 'instrumentation-status.sock'); let child;
  try {
    child = await start(runtime); child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve)); child = null;
    await assert.rejects(lstat(path), { code: 'ENOENT' });
    child = await start(runtime); const probe = await promisify(execFile)('/usr/bin/python3', ['-I', fileURLToPath(new URL('./ProbeStatus.py', import.meta.url)), path]);
    assert.match(probe.stdout, /status=ok/);
  } finally { if (child) { child.kill('SIGTERM'); await new Promise(resolve => child.once('exit', resolve)); } await rm(runtime, { recursive: true, force: true }); }
});

test('refuses to replace an existing socket path', async () => {
  const runtime = await mkdtemp('/tmp/nv-ipc-'), path = join(runtime, 'instrumentation-status.sock');
  try { await writeFile(path, 'keep'); await assert.rejects(start(runtime), /host exit/); assert.equal((await lstat(path)).isFile(), true); }
  finally { await rm(runtime, { recursive: true, force: true }); }
});
