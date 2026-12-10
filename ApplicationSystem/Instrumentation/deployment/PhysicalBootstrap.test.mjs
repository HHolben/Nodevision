// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalBootstrap.test.mjs
// A disposable browser stand-in exercises the private bootstrap with microphone access disabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';

const fixture = String.raw`#!/usr/bin/node
const fs = require('node:fs'), http = require('node:http'), { fileURLToPath } = require('node:url');
const arg = process.argv.find(value => value.startsWith('--app='));
if (!arg?.startsWith('--app=file:') || process.argv.some(value => value.includes('/launch/')) || process.env.NODE_OPTIONS) process.exit(2);
const file = fileURLToPath(arg.slice(6)), mode = fs.statSync(file).mode & 0o777;
const match = /^<!doctype html><meta http-equiv="refresh" content="0;url=(http:\/\/127\.0\.0\.1:\d+\/launch\/[a-f0-9]{64})">$/.exec(fs.readFileSync(file, 'utf8'));
if (!match || mode !== 0o600) process.exit(3);
http.get(match[1], response => {
  if (response.statusCode !== 303) process.exit(4);
  http.get(new URL(response.headers.location, match[1]), page => {
    page.resume(); page.on('end', () => http.get(match[1], replay => {
      replay.resume(); replay.on('end', () => fs.writeFileSync(process.env.NV_RESULT, JSON.stringify({ status: page.statusCode, policy: page.headers['permissions-policy'], replay: replay.statusCode })));
    }).on('error', () => process.exit(7)));
  }).on('error', () => process.exit(5));
}).on('error', () => process.exit(6));
setInterval(() => {}, 1000);
`;

test('private bootstrap hides the launch credential from arguments and cleans the profile', async () => {
  const root = await mkdtemp('/tmp/nv-physical-bootstrap-'), browser = join(root, 'browser'), result = join(root, 'result'); let launch;
  try {
    await writeFile(browser, fixture, { mode: 0o700 });
    launch = await launchProtectedBrowser({ browser, profileRoot: root, privateBootstrap: true, childEnvironment: { PATH: '/usr/bin:/bin', LANG: 'C', NV_RESULT: result } });
    let report;
    for (let i = 0; i < 200 && !report; i++) { try { report = JSON.parse(await readFile(result, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
    assert.ok(report); assert.equal(report.status, 200); assert.equal(report.replay, 410); assert.match(report.policy, /microphone=\(\)/);
    await launch.close(); launch = null; assert.deepEqual((await readdir(root)).sort(), ['browser', 'result']);
  } finally { await launch?.close().catch(() => {}); await rm(root, { recursive: true, force: true }); }
});

test('private bootstrap is removed when its launcher dies unexpectedly', async () => {
  const root = await mkdtemp('/tmp/nv-physical-death-'), browser = join(root, 'browser'), result = join(root, 'result');
  let parent, info;
  try {
    await writeFile(browser, fixture, { mode: 0o700 });
    parent = fork(new URL('./PhysicalBootstrapParentFixture.mjs', import.meta.url), [root, browser, result], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    info = await new Promise((resolve, reject) => { parent.once('message', resolve); parent.once('error', reject); parent.once('exit', () => reject(Error('Fixture launcher exited before startup'))); });
    const exited = new Promise(resolve => parent.once('exit', resolve)); parent.kill('SIGKILL'); await exited; parent = null;
    let removed = false, stopped = false;
    for (let i = 0; i < 200 && !(removed && stopped); i++) {
      try { await readFile(join(info.profile, 'nodevision-launch.html')); } catch (error) { if (error.code === 'ENOENT') removed = true; else throw error; }
      try { process.kill(info.pid, 0); } catch (error) { if (error.code === 'ESRCH') stopped = true; else throw error; }
      if (!(removed && stopped)) await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(removed, true, 'private bootstrap removed'); assert.equal(stopped, true, 'owned browser stopped');
  } finally { parent?.kill('SIGKILL'); await rm(root, { recursive: true, force: true }); }
});

test('failed private browser startup removes its bootstrap and profile', async () => {
  const root = await mkdtemp('/tmp/nv-physical-failed-');
  try {
    await assert.rejects(launchProtectedBrowser({ browser: join(root, 'missing-browser'), profileRoot: root, privateBootstrap: true }));
    assert.deepEqual(await readdir(root), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});
