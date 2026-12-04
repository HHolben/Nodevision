// Nodevision/ApplicationSystem/Instrumentation/PreviewRuntimeBoundary.test.mjs
// This controlled fixture documents why same-user preview execution blocks physical activation.

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createPreviewRuntimeApp } from '../PreviewRuntime/previewRuntimeServer.mjs';
import createPreviewRuntimeRoutes from '../routes/api/previewRuntimeRoutes.js';
import { createPhpServerSupervisor } from '../server/phpServerSupervisor.mjs';
import { RUNTIME_DEFAULTS } from '../core/runtimeNetworkConfig.mjs';
import { launchProtectedBrowser } from './ProtectedBrowserLauncher.mjs';

const listen = server => new Promise((resolveListen, reject) => {
  server.once('error', reject); server.listen(0, '127.0.0.1', resolveListen);
});

for (const runner of ['local-dev', 'bubblewrap']) test(`${runner} managed PHP against a disposable protected-profile canary`, async () => {
  assert.equal(RUNTIME_DEFAULTS.phpEnabled, true);
  const root = await mkdtemp(join(tmpdir(), 'nodevision-php-boundary-'));
  let launch, supervisor;
  try {
    launch = await launchProtectedBrowser({ browserArguments: ['--headless', '--disable-gpu'] });
    const canary = randomBytes(16).toString('hex'), canaryPath = join(launch.profile, 'test-canary');
    await writeFile(canaryPath, canary, { mode: 0o600 });
    await writeFile(join(root, 'canary.php'), `<?php $result = @file_get_contents(${JSON.stringify(canaryPath)}); echo $result === false ? 'DENIED' : $result; ?>`);
    const reservation = http.createServer(); await listen(reservation);
    const port = reservation.address().port; await close(reservation);
    supervisor = createPhpServerSupervisor({ notebookDir: root }, { port, runner, logger: {} });
    const started = await supervisor.start(); assert.equal(started.ok, true, JSON.stringify(started));
    let response;
    for (let i = 0; i < 30 && !response; i++) {
      try { response = await fetch(`${started.url}/canary.php`); } catch { await new Promise(resolve => setTimeout(resolve, 50)); }
    }
    assert.ok(response); assert.equal(response.status, 200);
    assert.equal(await response.text(), runner === 'local-dev' ? canary : 'DENIED');
  } finally {
    if (supervisor) await supervisor.stop(); if (launch) await launch.close();
    await rm(root, { recursive: true, force: true });
  }
});
const close = server => new Promise(resolveClose => server.close(resolveClose));

for (const runner of ['local-dev', 'bubblewrap']) test(`${runner} preview route and runner against a disposable protected-profile canary`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nodevision-preview-boundary-'));
  const oldToken = process.env.NODEVISION_PREVIEW_RUNTIME_TOKEN;
  const oldPort = process.env.NODEVISION_PREVIEW_RUNTIME_PORT;
  const oldWorkspace = process.env.NODEVISION_PREVIEW_WORKSPACE_ROOT;
  const oldRunner = process.env.NODEVISION_PREVIEW_RUNNER;
  let launch, runtime, workspace;
  try {
    process.env.NODEVISION_PREVIEW_RUNTIME_TOKEN = randomBytes(24).toString('hex');
    process.env.NODEVISION_PREVIEW_RUNNER = runner;
    process.env.NODEVISION_PREVIEW_WORKSPACE_ROOT = join(root, 'jobs');
    const notebookDir = join(root, 'Notebook'), configDir = join(root, 'config');
    await mkdir(notebookDir); await mkdir(configDir);
    launch = await launchProtectedBrowser({ browserArguments: ['--headless', '--disable-gpu'] });
    const canary = randomBytes(16).toString('hex'), canaryPath = join(launch.profile, 'test-canary');
    await writeFile(canaryPath, canary, { mode: 0o600 });
    await writeFile(join(notebookDir, 'canary.py'), `from pathlib import Path\nprint(Path(${JSON.stringify(canaryPath)}).read_text())\n`);
    const preview = createPreviewRuntimeApp(root);
    runtime = http.createServer((req, res) => { Promise.resolve(preview.handler(req, res)).catch(() => res.writeHead(500).end()); });
    await listen(runtime); process.env.NODEVISION_PREVIEW_RUNTIME_PORT = String(runtime.address().port);
    const app = express(); app.use(express.json());
    app.use((req, res, next) => { req.identity = { role: 'admin' }; next(); });
    app.use('/api', createPreviewRuntimeRoutes({ runtimeRoot: root, notebookDir, configDir, applicationSystemRoot: resolve('ApplicationSystem') }));
    workspace = http.createServer(app); await listen(workspace);
    const response = await fetch(`http://127.0.0.1:${workspace.address().port}/api/preview/run`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filePath: 'canary.py', language: 'python' })
    });
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    assert.equal(result.runner, runner);
    if (runner === 'local-dev') {
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.stdout.trim(), canary, 'the host runner crossed the disposable profile boundary');
    } else {
      assert.equal(result.ok, false, 'the confined job must not read the canary');
      assert.doesNotMatch(result.stdout, new RegExp(canary));
      assert.match(result.stderr, /FileNotFoundError/, 'the job ran inside its confined filesystem');
    }
  } finally {
    if (workspace) await close(workspace); if (runtime) await close(runtime); if (launch) await launch.close();
    for (const [name, value] of [['NODEVISION_PREVIEW_RUNTIME_TOKEN', oldToken], ['NODEVISION_PREVIEW_RUNTIME_PORT', oldPort], ['NODEVISION_PREVIEW_WORKSPACE_ROOT', oldWorkspace], ['NODEVISION_PREVIEW_RUNNER', oldRunner]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    await rm(root, { recursive: true, force: true });
  }
});
