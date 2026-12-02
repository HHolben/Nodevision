// Nodevision/ApplicationSystem/public/Resources/ReadBoundedResource.test.mjs
// Verify bounded full-resource reads reject declared and streamed size violations.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readBoundedResource } from './ReadBoundedResource.mjs';

test('complete resource reads enforce their own format-specific budget', async () => {
  assert.deepEqual([...new Uint8Array(await readBoundedResource(new Response(new Uint8Array([1,2,3])),3))],[1,2,3]);
  await assert.rejects(readBoundedResource(new Response(new Uint8Array([1,2,3,4])),3),/size/);
  await assert.rejects(readBoundedResource(new Response('a',{headers:{'content-length':'100'}}),3),/size/);
});
