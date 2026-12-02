// Nodevision/ApplicationSystem/server/routes/htmlImageLoadLimit.test.mjs
// Verify queued image work is bounded and cancelled resources cannot acquire a slot.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createResourceLoadLimit } from '../resources/ResourceLoadLimit.mjs';

test('resource delivery work is bounded, queued and cancellable', async () => {
  const limiter = createResourceLoadLimit(1, 1), first = await limiter.acquire();
  const controller = new AbortController(), pending = limiter.acquire(controller.signal);
  await assert.rejects(limiter.acquire(), /Too many/);
  controller.abort(); await assert.rejects(pending, /cancelled/);
  const waiting = limiter.acquire(); first(); first();
  const second = await waiting; second();
  const third = await limiter.acquire(); third();
});
