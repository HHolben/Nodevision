// Nodevision/ApplicationSystem/server/middleware/svgDocumentPolicy.test.mjs
// This module verifies the SVG response policy on a mounted static server without opening network sockets.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import { applySvgDocumentPolicy } from './svgDocumentPolicy.mjs';

function invoke(app, method, url, headers = {}) {
  return new Promise((resolve, reject) => {
    let output = '';
    const socket = new Duplex({ read() {}, write(chunk, encoding, done) { output += chunk.toString(); done(); } });
    const req = new IncomingMessage(socket);
    req.method = method; req.url = url; req.headers = { host: 'localhost', ...headers };
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => resolve({ status: res.statusCode, headers: res.getHeaders(), output }));
    res.on('error', reject);
    app.handle(req, res); req.push(null);
  });
}

test('served SVG has a no-script sandbox without changing HTML or resource bytes', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'nodevision-svg-policy-'));
  try {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>';
    await writeFile(path.join(root, 'active.SVG'), svg);
    await writeFile(path.join(root, 'document.html'), '<p>ordinary HTML</p>');
    const app = express();
    app.use((req, res, next) => { if (req.headers['x-test-auth'] !== 'yes') return res.sendStatus(401); next(); });
    app.use((req, res, next) => { res.setHeader('Content-Security-Policy', "default-src 'self'"); next(); });
    app.use('/Notebook', express.static(root, { setHeaders: applySvgDocumentPolicy }));
    assert.equal((await invoke(app, 'GET', '/Notebook/active.SVG')).status, 401);
    for (const method of ['GET', 'HEAD']) {
      const result = await invoke(app, method, '/Notebook/active.SVG', { 'x-test-auth': 'yes' });
      assert.equal(result.status, 200);
      assert.deepEqual(result.headers['content-security-policy'], ["default-src 'self'", 'sandbox allow-same-origin']);
      assert.equal(result.headers['x-content-type-options'], 'nosniff');
      if (method === 'GET') assert.ok(result.output.includes(svg));
    }
    const html = await invoke(app, 'GET', '/Notebook/document.html', { 'x-test-auth': 'yes' });
    assert.equal(html.headers['content-security-policy'], "default-src 'self'");
  } finally { await rm(root, { recursive: true, force: true }); }
});
