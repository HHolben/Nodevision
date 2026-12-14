// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeConnection.mjs
// This module serves one kernel-authenticated protected Linux socket connection.
import { execFileSync } from 'node:child_process';
import { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { verifyPhysicalDeployment } from '../deployment/PhysicalDeploymentGate.mjs';
import { createLinuxProtectedNativeHost } from './LinuxProtectedNativeHost.mjs';

// systemd supplies a connected Unix socket on fd 0. The helper reads kernel
// credentials from that socket; no request field or environment variable can
// select the principal. Only the separately protected identity is admitted.
if (process.platform !== 'linux' || process.argv.length !== 2 || process.getuid?.() < 1) throw Error('Protected Linux socket activation is required.');
const gate = await verifyPhysicalDeployment();
const helper = fileURLToPath(new URL('./LinuxSocketPeer.py', import.meta.url));
const raw = execFileSync('/usr/bin/python3', ['-I', helper], { stdio: [0, 'pipe', 'ignore'], env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000, maxBuffer: 1024 });
let credentials; try { credentials = JSON.parse(raw.toString('utf8')); } catch { throw Error('Kernel peer credentials are unavailable.'); }
if (!credentials || Object.keys(credentials).sort().join(',') !== 'gid,pid,uid' || !Number.isSafeInteger(credentials.pid) || credentials.pid < 1 || credentials.uid !== process.getuid() || !Number.isSafeInteger(credentials.gid) || credentials.gid < 0) throw Error('The socket peer is not the protected identity.');
const peer = Object.freeze(credentials);
const host = await createLinuxProtectedNativeHost({ gate, authenticatePeer: candidate => candidate === peer ? peer : null,
  authorizePeer: ({ principal }) => principal === peer, authorizeReleaseNow: ({ principal }) => principal === peer });
const stream = new Socket({ fd: 0, readable: true, writable: true });
const done = new Promise(resolve => { stream.once('close', resolve); stream.once('error', () => {}); });
const stop = () => stream.destroy();
process.once('SIGINT', stop); process.once('SIGTERM', stop);
try { await host.attach(stream, peer); await done; }
finally { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); stream.destroy(); await host.close(); }
