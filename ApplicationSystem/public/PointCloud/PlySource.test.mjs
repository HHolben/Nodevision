// Nodevision/ApplicationSystem/public/PointCloud/PlySource.test.mjs
// This test verifies authenticated PLY range budgets, source-size checks and cancellation of oversized or malformed server responses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readPlyRange } from './PlySource.mjs';

test('reads only a validated bounded range with same-origin credentials', async () => {
  const result = await readPlyRange('/Notebook/a.ply', 9, undefined, async (url, options) => {
    assert.equal(options.headers.Range, 'bytes=0-9');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.redirect, 'error');
    return new Response(new Uint8Array(10), {status: 206, headers: {'content-range': 'bytes 0-9/50'}});
  });
  assert.equal(result.bytes.length, 10);
  assert.equal(result.size, 50);
});

test('rejects full responses, changed source sizes, short and oversized bodies', async () => {
  let cancelled = false;
  const full = {status: 200, headers: new Headers(), body: {cancel: async () => { cancelled = true; }}};
  await assert.rejects(() => readPlyRange('x', 9, undefined, async () => full), /unavailable/);
  assert.equal(cancelled, true);
  await assert.rejects(() => readPlyRange('x', 9, undefined, async () => new Response(new Uint8Array(10), {status: 206, headers: {'content-range': 'bytes 0-9/51'}}), 50), /changed/);
  await assert.rejects(() => readPlyRange('x', 9, undefined, async () => new Response(new Uint8Array(9), {status: 206, headers: {'content-range': 'bytes 0-9/50'}})), /Incomplete/);
  await assert.rejects(() => readPlyRange('x', 9, undefined, async () => new Response(new Uint8Array(11), {status: 206, headers: {'content-range': 'bytes 0-9/50'}})), /exceeded/);
});
