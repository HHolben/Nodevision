// Nodevision/ApplicationSystem/server/middleware/notebookMutationGuard.test.mjs
// This test checks that legacy Notebook mutations require authenticated same-origin JSON.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import { installNotebookMutationGuards, notebookMutationPaths } from './notebookMutationGuard.mjs';

function invoke(app, url, headers) {
  return new Promise((resolve, reject) => {
    const socket = new Duplex({ read() {}, write(chunk, encoding, done) { done(); } });
    const req = new IncomingMessage(socket); req.method = 'POST'; req.url = url;
    req.headers = { host: 'localhost:3000', 'content-length': '2', ...headers };
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => resolve(res.statusCode)); res.on('error', reject);
    app.handle(req, res); req.push('{}'); req.push(null);
  });
}

test('every guarded Notebook mutation rejects anonymous, opaque-origin and form requests', async () => {
  const app = express();
  app.use((req, res, next) => { if (req.get('x-test-auth')) req.identity = { id: 'test' }; next(); });
  installNotebookMutationGuards(app, {}, async () => false); app.post(notebookMutationPaths, (req, res) => res.sendStatus(204));
  const same = { 'content-type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' };
  for (const url of notebookMutationPaths) {
    assert.equal(await invoke(app, url, same), 401, url);
    assert.equal(await invoke(app, url, { ...same, 'x-test-auth': 'yes', origin: 'null', 'sec-fetch-site': 'cross-site' }), 403, url);
    assert.equal(await invoke(app, url, { ...same, 'x-test-auth': 'yes', 'content-type': 'application/x-www-form-urlencoded' }), 415, url);
    assert.equal(await invoke(app, url, { ...same, 'x-test-auth': 'yes' }), 204, url);
  }
});

test('multipart upload guards reject anonymous and opaque-origin requests before parsing', async () => {
  const app = express();
  app.use((req, res, next) => { if (req.get('x-test-auth')) req.identity = { id: 'test' }; next(); });
  installNotebookMutationGuards(app, {}, async () => false); app.post(['/api/file/upload-binary', '/api/upload-image'], (req, res) => res.sendStatus(204));
  const multipart = { 'content-type': 'multipart/form-data; boundary=probe' };
  for (const url of ['/api/file/upload-binary', '/api/upload-image']) {
    assert.equal(await invoke(app, url, multipart), 401, url);
    assert.equal(await invoke(app, url, { ...multipart, 'x-test-auth': 'yes', origin: 'null', 'sec-fetch-site': 'cross-site' }), 403, url);
  }
});

test('LAN write denial stops both Notebook mutations and uploads', async () => {
  const app = express();
  app.use((req, res, next) => { req.identity = { id: 'test' }; next(); });
  installNotebookMutationGuards(app, {}, async (req, res) => { res.sendStatus(403); return true; });
  app.post([...notebookMutationPaths, '/api/upload-image'], (req, res) => res.sendStatus(204));
  const same = { 'content-type': 'application/json', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' };
  for (const url of ['/api/delete', '/api/create-directory', '/api/move', '/api/upload-image']) assert.equal(await invoke(app, url, same), 403, url);
});
