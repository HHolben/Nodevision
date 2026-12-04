// Nodevision/ApplicationSystem/HostExecution/ConfinedPhpRuntime.test.mjs
// These tests exercise managed PHP rendering and Linux namespace isolation with disposable canaries.

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPhpServerSupervisor } from '../server/phpServerSupervisor.mjs';
import { createPhpProxyOptions } from '../server/phpProxy.mjs';

const listen = server => new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const close = server => new Promise(resolve => server.close(resolve));

test('confined managed PHP renders while host profile, environment, processes and loopback stay outside', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nodevision-php-test-'));
  const outside = await mkdtemp(join(tmpdir(), 'nodevision-php-canary-'));
  const hostListener = net.createServer(socket => socket.end('host-only'));
  let supervisor, proxy;
  const old = process.env.NODEVISION_PHP_TEST_CANARY;
  try {
    await listen(hostListener);
    const canary = join(outside, 'secret'), launcherState = join(outside, 'launcher-state');
    await writeFile(canary, 'private-canary'); await writeFile(launcherState, 'private-launcher-state');
    process.env.NODEVISION_PHP_TEST_CANARY = 'private-environment';
    const source = `<?php $s=@fsockopen('127.0.0.1', ${hostListener.address().port}, $e, $m, 0.2); if($s) fclose($s); exec("setsid /bin/sh -c 'sleep 1; echo escaped > /notebook/escaped' >/dev/null 2>&1 & echo $!", $out); $child=(int)end($out); header('Content-Type: application/json'); echo json_encode(['render'=>'ok','file'=>@file_get_contents(${JSON.stringify(canary)}),'launcher'=>@file_get_contents(${JSON.stringify(launcherState)}),'env'=>getenv('NODEVISION_PHP_TEST_CANARY'),'hostNetwork'=>(bool)$s,'pids'=>glob('/proc/[0-9]*'),'childAlive'=>$child>1 && is_dir('/proc/'.$child)]); ?>`;
    await writeFile(join(root, 'test.php'), source);
    await writeFile(join(root, 'hello.php'), "<?php echo '<p>Confined PHP preview</p>'; ?>");
    const reservation = net.createServer(); await listen(reservation); const port = reservation.address().port; await close(reservation);
    supervisor = createPhpServerSupervisor({ notebookDir: root }, { port, runner: 'bubblewrap', logger: {} });
    const started = await supervisor.start(); assert.equal(started.ok, true); assert.equal(started.runner, 'bubblewrap');
    const app = express(); app.use('/php', createProxyMiddleware(createPhpProxyOptions({ phpProxyTarget: started.url })));
    proxy = http.createServer(app); await listen(proxy);
    const html = await fetch(`http://127.0.0.1:${proxy.address().port}/php/hello.php`);
    assert.match(await html.text(), /Confined PHP preview/); assert.match(html.headers.get('content-security-policy'), /sandbox/);
    let response;
    for (let i = 0; i < 30 && !response; i++) {
      try { response = await fetch(`http://127.0.0.1:${proxy.address().port}/php/test.php`); } catch { await new Promise(resolve => setTimeout(resolve, 50)); }
    }
    assert.ok(response, 'the private PHP listener became available');
    const result = await response.json();
    assert.equal(result.render, 'ok'); assert.equal(result.file, false); assert.equal(result.launcher, false); assert.equal(result.env, false); assert.equal(result.hostNetwork, false); assert.equal(result.childAlive, true);
    assert.ok(result.pids.length < 10, 'only namespace processes are visible');
    await supervisor.stop(); supervisor = null;
    await assert.rejects(fetch(`${started.url}/test.php`));
    await new Promise(resolve => setTimeout(resolve, 1200));
    await assert.rejects(access(join(root, 'escaped')), { code: 'ENOENT' });
  } finally {
    if (supervisor) await supervisor.stop(); if (proxy) await close(proxy); await close(hostListener);
    if (old === undefined) delete process.env.NODEVISION_PHP_TEST_CANARY; else process.env.NODEVISION_PHP_TEST_CANARY = old;
    await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true });
  }
});

test('unknown PHP isolation mode fails closed', () => {
  assert.throws(() => createPhpServerSupervisor({ notebookDir: '/tmp' }, { runner: 'unknown' }), /Unknown PHP runner/);
});

test('managed runtime refuses startup when confined PHP cannot bind', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nodevision-php-fail-'));
  const occupied = net.createServer();
  try {
    await listen(occupied);
    const { createRuntime } = await import('../core/runtime.js');
    const runtime = createRuntime({ runtimeRoot: root, phpEnabled: true, phpRunner: 'bubblewrap', phpPort: occupied.address().port, phpPortFallbackMaxAttempts: 1 });
    await assert.rejects(runtime.start(), /Confined PHP failed to start/);
    await runtime.stop();
  } finally { await close(occupied); await rm(root, { recursive: true, force: true }); }
});

test('abrupt PHP supervisor death kills its namespace and stops its host relay', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nodevision-php-parent-'));
  let parent, info;
  try {
    await writeFile(join(root, 'fork.php'), `<?php exec("setsid /bin/sh -c 'sleep 2; echo escaped > /notebook/escaped' >/dev/null 2>&1 & echo $!", $out); $pid=(int)end($out); echo $pid > 1 && is_dir('/proc/'.$pid) ? 'started' : 'failed'; ?>`);
    parent = fork(fileURLToPath(new URL('./test/PhpParentFixture.mjs', import.meta.url)), [root], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    info = await new Promise((resolve, reject) => { parent.once('message', resolve); parent.once('error', reject); parent.once('exit', () => reject(Error('PHP fixture exited before startup'))); });
    assert.equal(await (await fetch(`http://127.0.0.1:${info.port}/fork.php`)).text(), 'started');
    parent.kill('SIGKILL'); await new Promise(resolve => parent.once('exit', resolve)); parent = null;
    let gone = false;
    for (let i = 0; i < 100 && !gone; i++) {
      try { process.kill(info.pid, 0); } catch (error) { if (error.code === 'ESRCH') gone = true; }
      if (!gone) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(gone, true, 'the namespace supervisor exited after its parent died');
    await assert.rejects(fetch(`http://127.0.0.1:${info.port}/fork.php`));
    await new Promise(resolve => setTimeout(resolve, 2100));
    await assert.rejects(access(join(root, 'escaped')), { code: 'ENOENT' });
  } finally {
    parent?.kill('SIGKILL');
    if (info?.bridgeDir) await rm(info.bridgeDir, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
