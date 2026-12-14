// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalSocketIntegrityQualification.mjs
// Exercise protected-client socket checks and recovery in the guarded synthetic guest.
import { execFile } from 'node:child_process';
import { chmod, lstat, symlink, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';
import { startLinuxProtectedNativeServer } from '../native/LinuxProtectedNativeServer.mjs';
import { createLinuxProtectedNativeClient } from '../native/LinuxProtectedNativeClient.mjs';

if (process.argv.length > 3 || (process.argv.length === 3 && !['--wrong-owner', '--wrong-directory-owner'].includes(process.argv[2]))) throw Error('Invalid guest qualification probe arguments.');
const wrongOwner = process.argv[2] === '--wrong-owner';
const wrongDirectoryOwner = process.argv[2] === '--wrong-directory-owner';
// Keep the production gate's no-arguments contract after validating our mode.
process.argv.splice(2);
if (wrongDirectoryOwner) {
  const directory = join(`/run/user/${process.getuid()}`, 'nodevision-instrumentation');
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || info.uid === process.getuid() || info.uid < 1 || (info.mode & 0o077)) throw Error('The expected wrong-owner directory is unavailable.');
  let rejected = false;
  try { await verifyPhysicalDeployment(); }
  catch (error) {
    if (!/Private directory is not owned and confined/i.test(error.message)) throw error;
    rejected = true;
  }
  if (!rejected) throw Error('The deployment gate accepted a wrong-owner runtime directory.');
  await new Promise((resolve, reject) => process.stdout.write(`${JSON.stringify({ campaign: 'protected-directory-wrong-owner', passed: true, protectedUid: process.getuid(), ownerUid: info.uid })}\n`, error => error ? reject(error) : resolve()));
  process.exit(0);
}
const gate = await verifyPhysicalDeployment();
if (!gate.qualificationAudio) throw Error('The signed, guest-only clocked audio configuration is required.');
const path = join(gate.environment.XDG_RUNTIME_DIR, 'nodevision-instrumentation', 'native-acquisition.sock');
const execute = promisify(execFile);

async function rejected(client, label) {
  if (await client.available()) throw Error(`${label} was incorrectly reported available.`);
  try { const connection = await client.connect(); connection.close(); }
  catch (error) {
    if (!/socket is unavailable or improperly owned/i.test(error.message)) throw error;
    return;
  }
  throw Error(`${label} was incorrectly accepted.`);
}
async function rejectedDirectory(client) {
  if (await client.available()) throw Error('An improperly confined runtime directory was reported available.');
  try { const connection = await client.connect(); connection.close(); }
  catch (error) {
    if (!/Private directory is not owned and confined/i.test(error.message)) throw error;
    return;
  }
  throw Error('An improperly confined runtime directory was accepted.');
}
async function inventory() {
  const client = createLinuxProtectedNativeClient({ gate });
  try { const connection = await client.connect(); try { if (!Array.isArray(await connection.inventory())) throw Error('Invalid native inventory.'); } finally { connection.close(); } }
  finally { client.close(); }
}
async function removeOwnedEntry(info, kind) {
  const current = await lstat(path, { bigint: true }).catch(() => null);
  if (current && current.dev === info.dev && current.ino === info.ino && current[kind]()) await unlink(path);
}

if (wrongOwner) {
  const info = await lstat(path);
  if (!info.isSocket() || info.isSymbolicLink() || info.uid === process.getuid() || info.uid < 1 || (info.mode & 0o077)) throw Error('The expected wrong-owner socket is unavailable.');
  const client = createLinuxProtectedNativeClient({ gate });
  try { await rejected(client, 'Wrong-owner socket'); } finally { client.close(); }
  await new Promise((resolve, reject) => process.stdout.write(`${JSON.stringify({ campaign: 'protected-socket-wrong-owner', passed: true, protectedUid: process.getuid(), ownerUid: info.uid })}\n`, error => error ? reject(error) : resolve()));
  process.exit(0);
}
try { await lstat(path); throw Error('Stop the protected launcher and inspect the existing socket before this probe.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

const testServer = createServer(socket => socket.destroy());
await new Promise((resolve, reject) => { testServer.once('error', reject); testServer.listen(path, resolve); });
try {
  await chmod(path, 0o600);
  const directory = join(gate.environment.XDG_RUNTIME_DIR, 'nodevision-instrumentation');
  const before = await lstat(directory, { bigint: true });
  if (!before.isDirectory() || before.uid !== BigInt(process.getuid()) || (before.mode & 0o077n)) throw Error('The protected runtime directory is not private.');
  try {
    await chmod(directory, Number(before.mode & 0o777n) | 0o050);
    const client = createLinuxProtectedNativeClient({ gate });
    try { await rejectedDirectory(client); } finally { client.close(); }
  } finally {
    const current = await lstat(directory, { bigint: true });
    if (!current.isDirectory() || current.dev !== before.dev || current.ino !== before.ino || current.uid !== before.uid) throw Error('Runtime directory changed; inspect and restore its permissions manually.');
    await chmod(directory, Number(before.mode & 0o777n));
  }
  await chmod(path, 0o660);
  const client = createLinuxProtectedNativeClient({ gate });
  try { await rejected(client, 'Incorrect socket permissions'); } finally { client.close(); }
} finally { await new Promise(resolve => testServer.close(resolve)); }
await writeFile(path, 'not a socket', { flag: 'wx', mode: 0o600 });
const file = await lstat(path, { bigint: true });
try {
  const client = createLinuxProtectedNativeClient({ gate });
  try { await rejected(client, 'Regular file in place of the socket'); } finally { client.close(); }
} finally { await removeOwnedEntry(file, 'isFile'); }
await symlink('/dev/null', path);
const link = await lstat(path, { bigint: true });
try {
  const client = createLinuxProtectedNativeClient({ gate });
  try { await rejected(client, 'Substituted socket symlink'); } finally { client.close(); }
} finally {
  await removeOwnedEntry(link, 'isSymbolicLink');
}
// The short-lived real OS process leaves a Unix socket inode with no listener.
await execute('/usr/bin/python3', ['-I', '-c', 'import os,socket,sys; s=socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); os.chmod(sys.argv[1],0o600); os._exit(0)', path], { timeout: 5000 });
const stale = await lstat(path, { bigint: true });
try {
  if (!stale.isSocket() || stale.uid !== BigInt(process.getuid())) throw Error('Invalid stale socket fixture.');
  const client = createLinuxProtectedNativeClient({ gate });
  try {
    try { const connection = await client.connect(); connection.close(); throw Error('A stale socket was accepted.'); }
    catch (error) { if (error.code !== 'ECONNREFUSED') throw error; }
  } finally { client.close(); }
} finally { await removeOwnedEntry(stale, 'isSocket'); }
let server;
try {
  server = await startLinuxProtectedNativeServer({ gate }); await inventory(); await server.close(); server = undefined;
  server = await startLinuxProtectedNativeServer({ gate }); await inventory();
} finally { await server?.close(); }
process.stdout.write(`${JSON.stringify({ campaign: 'protected-socket-integrity', passed: true, protectedUid: process.getuid(),
  checks: ['runtime directory permissions rejected and restored', 'incorrect permissions rejected', 'regular file rejected', 'symlink substitution rejected', 'stale socket rejected', 'production native connection', 'production server stop and restart'],
  scope: 'real protected UID and production gate; ownership substitution and cross-UID attacks are separate' })}\n`);
