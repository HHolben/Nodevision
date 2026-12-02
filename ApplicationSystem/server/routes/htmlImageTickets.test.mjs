// Nodevision/ApplicationSystem/server/routes/htmlImageTickets.test.mjs
// Test image capability issuance, authorization, response policy and revocation without a listening socket.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import { registerHtmlImageTicketRoutes } from './htmlImageTickets.mjs';

function invoke(app, method, url, { headers = {}, body = null, identity = { role: 'admin' }, session = 'valid' } = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [], payload = body === null ? null : Buffer.from(JSON.stringify(body));
    const socket = new Duplex({ read() {}, write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); } });
    socket.remoteAddress = '192.0.2.10';
    const req = new IncomingMessage(socket);
    req.method = method; req.url = url; req.identity = identity; req.body = body; req.cookies = session ? { nodevision_session: session } : {};
    req.headers = { host: 'localhost', 'user-agent': 'image-test', ...headers };
    if (payload) Object.assign(req.headers, { 'content-type': 'application/json', 'content-length': String(payload.length) });
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => { const raw = Buffer.concat(chunks), split = raw.indexOf('\r\n\r\n'); resolve({ status: res.statusCode, headers: res.getHeaders(), body: raw.subarray(split + 4) }); });
    res.on('error', reject); app.handle(req, res); req.push(null);
  });
}

test('image tickets are scoped, reauthorized, type checked and revocable', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'nv-image-tickets-'));
  const ctx = { notebookDir: path.join(root, 'Notebook'), userSettingsDir: path.join(root, 'settings') };
  try {
    await mkdir(path.join(ctx.notebookDir, 'notes'), { recursive: true }); await mkdir(ctx.userSettingsDir);
    const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    await writeFile(path.join(ctx.notebookDir, 'notes', 'é image.png'), png);
    await writeFile(path.join(ctx.notebookDir, 'notes', 'fake.png'), '<script>');
    await writeFile(path.join(ctx.notebookDir, 'notes', 'active.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>run()</script></svg>');
    await writeFile(path.join(ctx.notebookDir, 'notes', 'doctype.svg'), '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg"/>');
    await writeFile(path.join(ctx.notebookDir, 'notes', 'entity.svg'), '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>');
    await writeFile(path.join(root, 'outside.png'), png);
    await symlink(path.join(root, 'outside.png'), path.join(ctx.notebookDir, 'notes', 'escape.png'));
    const app = express();
    let valid = true, holdRemote = false, remoteSignal;
    registerHtmlImageTicketRoutes(app, ctx, { authenticateRequest: async req => valid && req.cookies.nodevision_session === 'valid' ? { role: 'admin' } : null },
      { readRemoteImage: async (_url, { signal }) => {
        if (!holdRemote) return { bytes: png, mime: 'image/png' };
        remoteSignal = signal;
        return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }));
      } });
    const paths = ['notes/é image.png', '../outside.png', 'notes/escape.png', 'notes/fake.png', 'notes/active.svg', 'https://images.example.test/example.png', 'notes/doctype.svg', 'notes/entity.svg'];
    assert.equal((await invoke(app, 'POST', '/api/html-image-tickets', { body: { paths }, identity: null })).status, 401);
    const issued = await invoke(app, 'POST', '/api/html-image-tickets', { body: { paths } });
    assert.equal(issued.status, 200);
    const { group, urls } = JSON.parse(issued.body);
    assert.equal(urls[1], null); assert.equal(urls[2], null);
    const imageHeaders = { 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' };
    assert.equal((await invoke(app, 'GET', urls[0], { headers: { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' } })).status, 404);
    assert.equal((await invoke(app, 'GET', urls[0])).status, 200, 'HTTP LAN browsers may omit fetch metadata headers');
    assert.equal((await invoke(app, 'GET', urls[0], { headers: { ...imageHeaders, 'user-agent': 'different' } })).status, 404);
    const image = await invoke(app, 'GET', urls[0], { headers: imageHeaders });
    assert.equal(image.status, 200); assert.equal(image.headers['content-type'], 'image/png');
    assert.ok(image.body.includes(png));
    assert.equal((await invoke(app, 'GET', urls[3], { headers: imageHeaders })).status, 404);
    const svg = await invoke(app, 'GET', urls[4], { headers: imageHeaders });
    assert.equal(svg.status, 200); assert.match(svg.headers['content-security-policy'], /sandbox/);
    const remote = await invoke(app, 'GET', urls[5], { headers: imageHeaders });
    assert.equal(remote.status, 200); assert.equal(remote.headers['content-type'], 'image/png');
    assert.equal((await invoke(app, 'GET', urls[6], { headers: imageHeaders })).status, 200);
    assert.equal((await invoke(app, 'GET', urls[7], { headers: imageHeaders })).status, 404);
    valid = false; assert.equal((await invoke(app, 'GET', urls[0], { headers: imageHeaders })).status, 404); valid = true;
    assert.equal((await invoke(app, 'POST', `/api/html-image-tickets/${group}/renew`, { session: 'other' })).status, 404);
    assert.equal((await invoke(app, 'POST', `/api/html-image-tickets/${group}/renew`)).status, 204);
    assert.equal((await invoke(app, 'DELETE', `/api/html-image-tickets/${group}`, { session: 'other' })).status, 204);
    assert.equal((await invoke(app, 'GET', urls[0], { headers: imageHeaders })).status, 200);
    holdRemote = true;
    const pending = invoke(app, 'GET', urls[5], { headers: imageHeaders });
    for (let attempt = 0; attempt < 100 && !remoteSignal; attempt++) await new Promise(resolve => setImmediate(resolve));
    assert.ok(remoteSignal, 'the remote request began before revocation');
    assert.equal((await invoke(app, 'DELETE', `/api/html-image-tickets/${group}`)).status, 204);
    assert.equal(remoteSignal.aborted, true);
    assert.equal((await pending).status, 404);
    assert.equal((await invoke(app, 'GET', urls[0], { headers: imageHeaders })).status, 404);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('LAN view denial prevents issuing image capabilities', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'nv-image-lan-'));
  const ctx = { notebookDir: path.join(root, 'Notebook'), userSettingsDir: path.join(root, 'settings') };
  try {
    await mkdir(ctx.notebookDir); await mkdir(ctx.userSettingsDir);
    await writeFile(path.join(ctx.userSettingsDir, 'LANCooperation.json'), '{"enabled":true}');
    const app = express(); registerHtmlImageTicketRoutes(app, ctx, { authenticateRequest: async () => ({ role: 'user' }) });
    const response = await invoke(app, 'POST', '/api/html-image-tickets', { identity: { role: 'user' }, body: { paths: ['image.png'] } });
    assert.equal(response.status, 403);
  } finally { await rm(root, { recursive: true, force: true }); }
});
