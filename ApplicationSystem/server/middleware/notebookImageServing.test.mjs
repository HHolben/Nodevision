// Nodevision/ApplicationSystem/server/middleware/notebookImageServing.test.mjs
// Verify the production Notebook static middleware and its authorization without opening a socket.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import { requireAuthentication } from './authIdentity.mjs';
import { applySvgDocumentPolicy } from './svgDocumentPolicy.mjs';
import { requireLanViewPermission } from '../../routes/api/lanCooperationRoutes.js';

function invoke(app, url, identity) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const socket = new Duplex({ read() {}, write(chunk, encoding, done) { chunks.push(Buffer.from(chunk)); done(); } });
    const req = new IncomingMessage(socket);
    req.method = 'GET'; req.url = url; req.headers = { host: 'localhost' }; req.identity = identity;
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => resolve({ status: res.statusCode, headers: res.getHeaders(), bytes: Buffer.concat(chunks) }));
    res.on('error', reject); app.handle(req, res); req.push(null);
  });
}

test('Notebook images retain MIME types and pass authentication and LAN authorization', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'nv-image-serving-'));
  const ctx = { notebookDir: path.join(root, 'Notebook'), userSettingsDir: path.join(root, 'settings') };
  try {
    await mkdir(path.join(ctx.notebookDir, 'notes', 'deep'), { recursive: true });
    await mkdir(ctx.userSettingsDir);
    await writeFile(path.join(ctx.userSettingsDir, 'LANCooperation.json'), JSON.stringify({ enabled: true }));
    await writeFile(path.join(root, 'outside.png'), 'private');
    const formats = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
    for (const ext of Object.keys(formats)) await writeFile(path.join(ctx.notebookDir, 'notes', 'deep', `é image.${ext}`), `fixture-${ext}`);
    const app = express();
    app.use('/Notebook', requireAuthentication, requireLanViewPermission(ctx), express.static(ctx.notebookDir, { setHeaders: applySvgDocumentPolicy }));
    app.use((_req, res) => res.sendStatus(404));
    assert.equal((await invoke(app, '/Notebook/notes/deep/%C3%A9%20image.png')).status, 302);
    assert.equal((await invoke(app, '/Notebook/notes/deep/%C3%A9%20image.png', { role: 'user' })).status, 403);
    for (const [ext, mime] of Object.entries(formats)) {
      const response = await invoke(app, `/Notebook/notes/deep/%C3%A9%20image.${ext}`, { role: 'admin' });
      assert.equal(response.status, 200);
      assert.match(response.headers['content-type'], new RegExp(`^${mime.replace('+', '\\+')}`));
      assert.ok(response.bytes.includes(Buffer.from(`fixture-${ext}`)));
      if (ext === 'svg') assert.equal(response.headers['content-security-policy'], 'sandbox allow-same-origin');
    }
    assert.notEqual((await invoke(app, '/Notebook/%2e%2e/outside.png', { role: 'admin' })).status, 200);
  } finally { await rm(root, { recursive: true, force: true }); }
});
