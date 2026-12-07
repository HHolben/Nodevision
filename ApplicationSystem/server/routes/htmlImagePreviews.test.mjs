// Nodevision/ApplicationSystem/server/routes/htmlImagePreviews.test.mjs
// Test that prepared viewer documents remain authenticated, path-bound and sandboxed.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, mkdir, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import { registerHtmlImagePreviews } from './htmlImagePreviews.mjs';
import { requireAuthentication } from '../middleware/authIdentity.mjs';
import { requireLanViewPermission } from '../../routes/api/lanCooperationRoutes.js';

function invoke(app, method, url, { identity = { role: 'admin' }, session = 'session', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [], socket = new Duplex({ read() {}, write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); } });
    socket.remoteAddress = '192.0.2.11';
    const req = new IncomingMessage(socket); req.method = method; req.url = url; req.identity = identity; req.body = body;
    req.cookies = session ? { nodevision_session: session } : {}; req.headers = { host: 'localhost', 'user-agent': 'preview-test' };
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => { const raw = Buffer.concat(chunks), split = raw.indexOf('\r\n\r\n'); resolve({ status: res.statusCode, headers: res.getHeaders(), body: raw.subarray(split + 4) }); });
    res.on('error', reject); app.handle(req, res); req.push(null);
  });
}

test('preview content is bound to its path and session and cannot escape the sandbox', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'nv-html-preview-'));
  const ctx = { notebookDir: path.join(root, 'Notebook'), userSettingsDir: path.join(root, 'settings') };
  try {
    await mkdir(ctx.userSettingsDir); await mkdir(ctx.notebookDir);
    await writeFile(path.join(ctx.notebookDir, 'allowed.txt'), 'allowed');
    await writeFile(path.join(root, 'outside.txt'), 'outside');
    await symlink(path.join(root, 'outside.txt'), path.join(ctx.notebookDir, 'escape.txt'));
    const app = express(), preview = registerHtmlImagePreviews(app, ctx);
    app.use('/Notebook', requireAuthentication, requireLanViewPermission(ctx), preview, (_req, res) => res.sendStatus(404));
    const body = { path: 'notes/é page.html', html: '<script>authored()</script><img src="/api/html-image-content/token">' };
    assert.equal((await invoke(app, 'POST', '/api/notebook-navigation/authorize', { body: { path: 'allowed.txt' } })).status, 204);
    assert.equal((await invoke(app, 'POST', '/api/notebook-navigation/authorize', { identity: null, body: { path: 'allowed.txt' } })).status, 401);
    for (const unsafe of ['../outside.txt', '/etc/passwd', 'escape.txt', 'missing.txt', 'folder/../allowed.txt']) {
      assert.equal((await invoke(app, 'POST', '/api/notebook-navigation/authorize', { body: { path: unsafe } })).status, 404, unsafe);
    }
    assert.equal((await invoke(app, 'POST', '/api/html-image-previews', { body, identity: null })).status, 401);
    assert.equal((await invoke(app, 'POST', '/api/html-image-previews', { body: { ...body, path: '../outside.html' } })).status, 400);
    const issued = await invoke(app, 'POST', '/api/html-image-previews', { body });
    const { id } = JSON.parse(issued.body);
    const url = `/Notebook/notes/%C3%A9%20page.html?__nv_html_preview=${id}`;
    assert.equal((await invoke(app, 'GET', url, { identity: null, session: null })).status, 302);
    assert.equal((await invoke(app, 'GET', url, { session: 'other' })).status, 404);
    assert.equal((await invoke(app, 'GET', `/Notebook/other.html?__nv_html_preview=${id}`)).status, 404);
    const response = await invoke(app, 'GET', url);
    assert.equal(response.status, 200); assert.equal(response.headers['content-security-policy'], 'sandbox allow-scripts');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.ok(response.body.includes(Buffer.from(body.html)));
    assert.equal((await invoke(app, 'POST', `/api/html-image-previews/${id}/renew`, { session: 'other' })).status, 404);
    assert.equal((await invoke(app, 'POST', `/api/html-image-previews/${id}/renew`)).status, 204);
    assert.equal((await invoke(app, 'DELETE', `/api/html-image-previews/${id}`, { session: 'other' })).status, 204);
    assert.equal((await invoke(app, 'GET', url)).status, 200);
    assert.equal((await invoke(app, 'DELETE', `/api/html-image-previews/${id}`)).status, 204);
    assert.equal((await invoke(app, 'GET', url)).status, 404);
    const passive = await invoke(app, 'POST', '/api/html-image-previews', { body: { ...body, passive: true } });
    const passiveId = JSON.parse(passive.body).id;
    const passiveResponse = await invoke(app, 'GET', `/Notebook/notes/%C3%A9%20page.html?__nv_html_preview=${passiveId}`);
    assert.match(passiveResponse.headers['content-security-policy'], /^sandbox allow-same-origin; default-src 'none'/);
    assert.match(passiveResponse.headers['content-security-policy'], /\/api\/html-image-content\//);
    assert.doesNotMatch(passiveResponse.headers['content-security-policy'], /allow-scripts/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
