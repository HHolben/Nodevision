// Nodevision/ApplicationSystem/HostExecution/ConfinedPhpRuntime.mjs
// This module supervises an isolated PHP server and exposes only its HTTP stream to the trusted host proxy.

import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authoredBubblewrapArgs } from './BubblewrapPolicy.mjs';

export async function startConfinedPhp({ docRoot, host, port, phpCommand, logger = console }) {
  if (!/^(?:php|\/usr\/bin\/php|\/bin\/php)$/.test(phpCommand)) throw Error('Confined PHP requires the system PHP executable.');
  const bridgeDir = await mkdtemp(join(tmpdir(), 'nodevision-php-bridge-'));
  const socketPath = join(bridgeDir, 'php.sock');
  let child, relay, cleanupPromise;
  const connections = new Set();
  function cleanup() {
    if (cleanupPromise) return cleanupPromise;
    cleanupPromise = (async () => {
    for (const socket of connections) socket.destroy();
    if (relay?.listening) await new Promise(resolve => relay.close(resolve));
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const closed = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM'); const timer = setTimeout(() => child.kill('SIGKILL'), 2000); timer.unref();
      let deadline;
      try { await Promise.race([closed, new Promise((resolve, reject) => { deadline = setTimeout(() => reject(Error('Confined PHP termination was not confirmed.')), 7000); })]); }
      finally { clearTimeout(timer); clearTimeout(deadline); }
    }
    await rm(bridgeDir, { recursive: true, force: true });
    })();
    return cleanupPromise;
  }
  try {
    const helper = fileURLToPath(new URL('./ConfinedPhpBridge.mjs', import.meta.url));
    const extra = ['--ro-bind-try', '/etc/php', '/etc/php', '--bind', bridgeDir, '/bridge', '--dir', '/app', '--ro-bind', helper, '/app/php-bridge.mjs'];
    child = spawn('bwrap', [...authoredBubblewrapArgs({ workPath: docRoot, workMount: '/notebook', extra }), '--', '/usr/bin/node', '/app/php-bridge.mjs', '/usr/bin/php'],
      { env: { PATH: '/usr/bin:/bin' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    child.stderr.on('data', data => logger.warn?.(`[confined php] ${String(data).trimEnd()}`));
    await new Promise((resolve, reject) => {
      let output = '';
      const fail = error => { clearTimeout(timer); reject(error); };
      const timer = setTimeout(() => fail(Error('Confined PHP startup timed out.')), 5000);
      child.once('error', fail); child.once('exit', () => fail(Error('Confined PHP exited during startup.')));
      child.stdout.on('data', data => { output += String(data); if (output.includes('READY\n')) { clearTimeout(timer); resolve(); } });
    });
    relay = net.createServer(client => {
      connections.add(client); client.once('close', () => connections.delete(client));
      const upstream = net.connect(socketPath);
      client.on('error', () => upstream.destroy()); upstream.on('error', () => client.destroy());
      client.pipe(upstream).pipe(client);
    });
    await new Promise((resolve, reject) => { relay.once('error', reject); relay.listen(port, host, resolve); });
    if (child.exitCode !== null || child.signalCode !== null) throw Error('Confined PHP exited during startup.');
    child.once('exit', () => { cleanup().catch(error => logger.warn?.(`[confined php cleanup] ${error.message}`)); });
    return { child, close: cleanup, port: relay.address().port, bridgeDir };
  } catch (error) { await cleanup(); throw error; }
}
