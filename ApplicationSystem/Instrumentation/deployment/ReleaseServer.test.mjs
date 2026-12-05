// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseServer.test.mjs
// This opens only a disposable loopback server; the installed path denies physical microphone access.

import test from 'node:test';
import assert from 'node:assert/strict';
import { lstat, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import http from 'node:http';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';

function get(url) {
  return new Promise((resolve, reject) => http.get(url, response => {
    const chunks = []; response.on('data', chunk => chunks.push(chunk)); response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject));
}

test('prebuilt release serves the actual protected application without build-time dependencies', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'nv-release-server-')), root = join(temp, 'release');
  let server;
  try {
    await buildInstrumentationRelease(root);
    const path = join(root, 'ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs');
    const module = await import(pathToFileURL(path));
    server = await module.startProtectedInstrumentationServer({ prebuilt: true });
    const launch = await get(server.launchUrl); assert.equal(launch.status, 303);
    const page = await get(server.url); assert.equal(page.status, 200); assert.match(page.headers['permissions-policy'], /microphone=\(\)/);
    const script = await get(new URL('app.js', server.url)); assert.equal(script.status, 200); assert.ok(script.body.length > 10000);
    await assert.rejects(module.startProtectedInstrumentationServer({ prebuilt: true, generatedMediaProbe: true }), /unavailable/);
  } finally { await server?.close(); await rm(temp, { recursive: true, force: true }); }
});


test('prebuilt release launches and cleans up a disposable headless browser', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'nv-release-browser-')), root = join(temp, 'release');
  let launch;
  try {
    await buildInstrumentationRelease(root);
    const path = join(root, 'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs');
    const module = await import(pathToFileURL(path));
    launch = await module.launchProtectedBrowser({ prebuilt: true, profileRoot: temp, browser: '/usr/bin/chromium', browserArguments: ['--headless=new', '--no-sandbox', '--disable-gpu'] });
    assert.ok(launch.pid > 0); assert.equal(launch.profile.startsWith(`${temp}/nodevision-instrumentation-`), true);
    await launch.close(); await assert.rejects(lstat(launch.profile), error => error.code === 'ENOENT');
  } finally { if (launch) await launch.close().catch(() => {}); await rm(temp, { recursive: true, force: true }); }
});
