// Nodevision/ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.test.mjs
// These tests use headless Chromium to verify separate disposable profiles and server cleanup across launches.

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, chmod, mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { fork, spawn } from 'node:child_process';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchProtectedBrowser } from './ProtectedBrowserLauncher.mjs';

async function inspectBrowser(launch) {
  let target;
  for (let i = 0; i < 200 && !target; i++) {
    try {
      const port = Number((await readFile(join(launch.profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page' && item.url === launch.url);
    } catch { /* Browser and its debugging endpoint may still be starting. */ }
    if (!target) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(target, 'the owned browser loaded the protected origin');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let value;
    for (let i = 1; i <= 100 && !value?.title; i++) {
      value = await new Promise((resolve, reject) => {
        socket.onmessage = event => { const data = JSON.parse(event.data); if (data.id === i) data.error && !/execution context/i.test(data.error.message) ? reject(Error(data.error.message)) : resolve(data.result?.result?.value); };
        socket.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async()=>({title:document.title,controller:!!navigator.serviceWorker.controller,registrations:(await navigator.serviceWorker.getRegistrations()).length,caches:(await caches.keys()).length}))()` } }));
      });
      if (!value?.title) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(value.title, 'Nodevision Instrumentation'); assert.equal(value.controller, false);
    assert.equal(value.registrations, 0); assert.equal(value.caches, 0);
  } finally { socket.close(); }
}

test('each protected browser gets a private disposable profile and shutdown closes the origin', async () => {
  const first = await launchProtectedBrowser({ browserArguments: ['--headless', '--disable-gpu', '--remote-debugging-port=0'] });
  try {
    assert.equal((await stat(first.profile)).mode & 0o777, 0o700);
    await inspectBrowser(first);
    assert.equal((await fetch(first.url)).status, 200);
    await writeFile(join(first.profile, 'prior-state-marker'), 'old origin state');
  } finally { await first.close(); }
  await assert.rejects(access(first.profile), 'first profile removed'); await assert.rejects(fetch(first.url), 'first origin closed');
  const second = await launchProtectedBrowser({ browserArguments: ['--headless', '--disable-gpu', '--remote-debugging-port=0'] });
  try {
    assert.notEqual(second.profile, first.profile);
    await assert.rejects(access(join(second.profile, 'prior-state-marker')));
    await inspectBrowser(second);
    assert.match((await fetch(second.url)).headers.get('permissions-policy'), /microphone=\(\)/);
  } finally { await second.close(); }
  await assert.rejects(access(second.profile), 'second profile removed'); await assert.rejects(fetch(second.url), 'second origin closed');
});

test('private bootstrap reaches the protected origin without enabling microphone policy', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nv-private-bootstrap-')); let launch;
  try {
    launch = await launchProtectedBrowser({ profileRoot: root, privateBootstrap: true, browserArguments: ['--headless', '--disable-gpu', '--remote-debugging-port=0'] });
    assert.equal((await stat(join(launch.profile, 'nodevision-launch.html'))).mode & 0o777, 0o600);
    await inspectBrowser(launch);
    assert.match((await fetch(launch.url)).headers.get('permissions-policy'), /microphone=\(\)/);
  } finally { await launch?.close(); await rm(root, { recursive: true, force: true }); }
});

test('a service worker left on the same loopback origin in another profile cannot intercept the new launch', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'nodevision-stale-profile-'));
  const fixture = http.createServer((req, res) => {
    if (req.url === '/sw.js') { res.setHeader('content-type', 'text/javascript'); return res.end("self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(new URL(e.request.url).pathname==='/probe')e.respondWith(new Response('stale worker intercepted'));});"); }
    res.setHeader('content-type', 'text/html'); res.end('<title>Prior origin</title>');
  });
  await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve));
  const port = fixture.address().port, url = `http://127.0.0.1:${port}/`;
  const browser = spawn('chromium', ['--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, '--remote-debugging-port=0', url], { stdio: 'ignore' });
  const exited = new Promise(resolve => browser.once('exit', resolve));
  try {
    let target;
    for (let i = 0; i < 200 && !target; i++) {
      try { const debugPort = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); target = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find(item => item.type === 'page' && item.url === url); } catch { /* Wait for Chromium. */ }
      if (!target) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.ok(target); const socket = new WebSocket(target.webSocketDebuggerUrl);
    try {
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      let loaded = false;
      for (let id = 2; id < 202 && !loaded; id++) {
        loaded = await new Promise((resolve, reject) => {
          socket.onmessage = event => { const data = JSON.parse(event.data); if (data.id === id) data.error && !/execution context/i.test(data.error.message) ? reject(Error(data.error.message)) : resolve(data.result?.result?.value); };
          socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { returnByValue: true, expression: `location.href === ${JSON.stringify(url)} && !!navigator.serviceWorker` } }));
        });
        if (!loaded) await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.equal(loaded, true, 'the prior origin finished loading');
      const result = await new Promise((resolve, reject) => {
        socket.onmessage = event => { const data = JSON.parse(event.data); if (data.id === 1) data.error ? reject(Error(data.error.message)) : resolve(data.result); };
        socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;for(let i=0;i<100&&!navigator.serviceWorker.controller;i++)await new Promise(r=>setTimeout(r,20));return (await fetch('/probe')).text()})()` } }));
      });
      assert.equal(result.result.value, 'stale worker intercepted', JSON.stringify(result.exceptionDetails || result.result));
    } finally { socket.close(); }
  } finally { browser.kill('SIGTERM'); await exited; await new Promise(resolve => fixture.close(resolve)); }
  let fresh;
  try {
    fresh = await launchProtectedBrowser({ serverPort: port, browserArguments: ['--headless', '--disable-gpu', '--remote-debugging-port=0'] });
    await inspectBrowser(fresh);
  } finally { await fresh?.close(); await rm(profile, { recursive: true, force: true }); }
});

test('launcher death stops the owned browser and removes its temporary profile', async () => {
  const parent = fork(fileURLToPath(new URL('./test/LauncherParentFixture.mjs', import.meta.url)), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  let info;
  try {
    info = await new Promise((resolve, reject) => { parent.once('message', resolve); parent.once('error', reject); parent.once('exit', () => reject(Error('Fixture launcher exited before startup'))); });
    await inspectBrowser(info);
  } finally { parent.kill('SIGKILL'); }
  let removed = false, stopped = false;
  for (let i = 0; i < 200 && !(removed && stopped); i++) {
    try { await access(info.profile); } catch { removed = true; }
    try { process.kill(info.pid, 0); } catch (error) { if (error.code === 'ESRCH') stopped = true; }
    if (!(removed && stopped)) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(removed, true, 'the watchdog removed the profile'); assert.equal(stopped, true, 'Chromium exited after launcher death');
  await assert.rejects(fetch(info.url));
});

test('private profile root is validated and preserves its parent across normal and abrupt shutdown', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nv-profile-root-')), alias = `${root}-link`;
  let launch, parent, info;
  try {
    await assert.rejects(launchProtectedBrowser({ profileRoot: 'relative' }), /absolute private profile root/);
    await chmod(root, 0o755);
    await assert.rejects(launchProtectedBrowser({ profileRoot: root }), /private, owned directory/);
    await chmod(root, 0o700); await symlink(root, alias);
    await assert.rejects(launchProtectedBrowser({ profileRoot: alias }), /private, owned directory/);
    launch = await launchProtectedBrowser({ profileRoot: root, browserArguments: ['--headless', '--disable-gpu', '--remote-debugging-port=0'] });
    assert.equal(join(root, basename(launch.profile)), launch.profile);
    await inspectBrowser(launch); await launch.close(); await assert.rejects(access(launch.profile)); await access(root); launch = null;
    parent = fork(fileURLToPath(new URL('./test/LauncherParentFixture.mjs', import.meta.url)), [root], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    info = await new Promise((resolve, reject) => { parent.once('message', resolve); parent.once('error', reject); parent.once('exit', () => reject(Error('Fixture launcher exited before startup'))); });
    assert.equal(join(root, basename(info.profile)), info.profile);
    await inspectBrowser(info); parent.kill('SIGKILL'); parent = null;
    let stopped = false;
    for (let i = 0; i < 200; i++) { let removed = false; try { await access(info.profile); } catch { removed = true; } try { process.kill(info.pid, 0); } catch (error) { if (error.code === 'ESRCH') stopped = true; } if (removed && stopped) break; await new Promise(resolve => setTimeout(resolve, 50)); }
    assert.equal(stopped, true); await assert.rejects(access(info.profile)); await access(root); await assert.rejects(fetch(info.url));
  } finally { parent?.kill('SIGKILL'); await launch?.close().catch(() => {}); await rm(alias, { force: true }); await rm(root, { recursive: true, force: true }); }
});

test('replacement of a private profile root prevents cleanup from deleting the replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nv-profile-swap-')), moved = `${root}-old`;
  let launch;
  try {
    launch = await launchProtectedBrowser({ profileRoot: root, browserArguments: ['--headless', '--disable-gpu'] });
    await rename(root, moved); await mkdir(root, { mode: 0o700 }); await writeFile(join(root, 'keep'), 'sentinel');
    await assert.rejects(launch.close(), /Private profile root changed/);
    assert.equal(await readFile(join(root, 'keep'), 'utf8'), 'sentinel');
    await access(join(moved, basename(launch.profile)));
  } finally { await launch?.close().catch(() => {}); await rm(root, { recursive: true, force: true }); await rm(moved, { recursive: true, force: true }); }
});
