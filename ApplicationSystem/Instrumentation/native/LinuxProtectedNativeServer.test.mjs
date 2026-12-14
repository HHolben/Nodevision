// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeServer.test.mjs
// Tests private socket lifecycle with a harmless child instead of the gated host.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { startLinuxProtectedNativeServer } from './LinuxProtectedNativeServer.mjs';

test('protected desktop socket passes its descriptor to a child and is cleaned up', async () => {
  const runtime = await mkdtemp(join(tmpdir(), 'nv-native-server-')), directory = join(runtime, 'nodevision-instrumentation'), path = join(directory, 'native-acquisition.sock');
  await mkdir(directory, { mode: 0o700 });
  const gate = { environment: { XDG_RUNTIME_DIR: runtime, PATH: '/usr/bin:/bin' }, async assertCurrent() {} };
  const launch = (_command, _args, options) => spawn('/usr/bin/node', ['-e', "const s=new (require('node:net').Socket)({fd:0,readable:true,writable:true});s.on('data',()=>s.end('ok'))"], options);
  let server, socket;
  try {
    await writeFile(path, 'stale'); await assert.rejects(startLinuxProtectedNativeServer({ gate, launch }), /already exists/); await rm(path);
    server = await startLinuxProtectedNativeServer({ gate, launch }); const info = await lstat(path); assert.equal(info.mode & 0o777, 0o600); assert.equal(info.uid, process.getuid());
    socket = createConnection(path); const output = await new Promise((resolve, reject) => { let data = ''; socket.on('connect', () => socket.write('ping')); socket.on('data', chunk => { data += chunk; }); socket.on('end', () => resolve(data)); socket.on('error', reject); });
    assert.equal(output, 'ok');
  } finally { socket?.destroy(); await server?.close(); await rm(runtime, { recursive: true, force: true }); }
});
