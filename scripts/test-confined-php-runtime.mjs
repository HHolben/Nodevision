// Nodevision/scripts/test-confined-php-runtime.mjs
// This disposable integration test starts the real Nodevision runtime with confined PHP and checks its proxy.

import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

async function freePort() {
  const server = net.createServer();
  await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolveListen); });
  const port = server.address().port; await new Promise(resolveClose => server.close(resolveClose)); return port;
}

const root = await mkdtemp(join(tmpdir(), 'nodevision-confined-php-runtime-'));
let runtime;
try {
  process.env.NODEVISION_ROOT = root; process.env.NODEVISION_MQTT_ENABLED = '0'; process.env.NODEVISION_PHP_RUNNER = 'bubblewrap';
  const port = await freePort(); let phpPort = await freePort();
  while (phpPort === port) phpPort = await freePort();
  process.env.PORT = String(port);
  await symlink(resolve('ApplicationSystem'), join(root, 'ApplicationSystem'), 'dir');
  await mkdir(join(root, 'Notebook'));
  await writeFile(join(root, 'Notebook', 'hello.php'), "<?php echo '<p>Disposable PHP runtime</p>'; ?>");
  const { createRuntime } = await import('../ApplicationSystem/core/runtime.js');
  runtime = createRuntime({ runtimeRoot: root, host: '127.0.0.1', port, portFallback: false, phpHost: '127.0.0.1', phpPort, phpPortFallbackMaxAttempts: 1 });
  const started = await runtime.start(); assert.equal(started.php.runner, 'bubblewrap');
  const response = await fetch(`${started.url}/php/hello.php`);
  assert.equal(response.status, 200); assert.match(await response.text(), /Disposable PHP runtime/);
  assert.match(response.headers.get('content-security-policy'), /sandbox/);
  await runtime.stop(); runtime = null;
  await assert.rejects(fetch(`${started.url}/php/hello.php`));
  console.log('Confined PHP rendered through the actual managed runtime and stopped.');
} finally {
  if (runtime) await runtime.stop();
  await rm(root, { recursive: true, force: true });
}
