// Nodevision/ApplicationSystem/server/routes/publishedMidiRoutes.test.mjs
// This test checks that publication runtime responses require authentication and include the application's license without changing content-addressed identity verification.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { registerPublishedMidiRoutes } from './publishedMidiRoutes.mjs';

test('published runtime carries the application license and has stable hashable content', async () => {
  let handler;
  registerPublishedMidiRoutes({ get: (_path, callback) => { handler = callback; } }, { publicDir: fileURLToPath(new URL('../../public/', import.meta.url)) });
  const response = () => ({ headers:{}, setHeader(name,value){this.headers[name]=value;}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; }, type() { return this; }, send(body) { this.body = body; return this; } });
  const denied = response(); await handler({}, denied);
  assert.equal(denied.code, 401);
  const first = response(); await handler({ identity: {} }, first);
  assert.notEqual(first.code, 500, first.body?.error);
  const license = await readFile(new URL('../../LICENSE.md', import.meta.url), 'utf8');
  const vexflowLicense = await readFile(new URL('../../public/lib/vexflow/LICENSE', import.meta.url), 'utf8');
  assert.ok(first.body.startsWith(`/*\n${license}`));
  assert.ok(first.body.includes(vexflowLicense));
  assert.ok(first.body.includes('Nodevision:notation:1:rest:'));
  assert.ok(first.body.includes('Nodevision:notation:1:silence:'));
  assert.equal(first.headers['X-Nodevision-Published-Midi-SHA256'],createHash('sha256').update(first.body).digest('hex'));
  const second = response(); await handler({ identity: {} }, second);
  assert.equal(createHash('sha256').update(first.body).digest('hex'), createHash('sha256').update(second.body).digest('hex'));
});
