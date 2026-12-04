// Nodevision/ApplicationSystem/routes/api/saveData.test.mjs
// This test verifies runtime data writes require authenticated same-origin JSON requests.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import createSaveDataRouter from './saveData.js';

function invoke(app, headers) {
  return new Promise((resolve, reject) => {
    const socket = new Duplex({ read() {}, write(chunk, encoding, done) { done(); } });
    const req = new IncomingMessage(socket); req.method = 'POST'; req.url = '/files/save-data';
    req.headers = { host: 'localhost:3000', 'content-length': '2', ...headers };
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => resolve(res.statusCode)); res.on('error', reject);
    app.handle(req, res); req.push('{}'); req.push(null);
  });
}

test('runtime data write denies anonymous, opaque-origin and form requests while allowing normal JSON', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-data-test-'));
  const ctx = { runtimeRoot: root, sharedDataDir: path.join(root, 'data'), userSettingsDir: path.join(root, 'settings') };
  await fs.mkdir(ctx.sharedDataDir); await fs.mkdir(ctx.userSettingsDir);
  const app = express();
  app.use((req, res, next) => { req.body = { filename: 'probe.json', content: '{"ok":true}' }; if (req.get('x-test-auth')) req.identity = { id: 'test' }; next(); });
  app.use(createSaveDataRouter(ctx));
  const same = { 'content-type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' };
  try {
    assert.equal(await invoke(app, same), 401);
    assert.equal(await invoke(app, { ...same, 'x-test-auth': 'yes', origin: 'null', 'sec-fetch-site': 'cross-site' }), 403);
    assert.equal(await invoke(app, { ...same, 'x-test-auth': 'yes', 'content-type': 'application/x-www-form-urlencoded' }), 415);
    await assert.rejects(fs.readFile(path.join(ctx.sharedDataDir, 'probe.json')), { code: 'ENOENT' });
    assert.equal(await invoke(app, { ...same, 'x-test-auth': 'yes' }), 200);
    assert.equal(await fs.readFile(path.join(ctx.sharedDataDir, 'probe.json'), 'utf8'), '{"ok":true}');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
